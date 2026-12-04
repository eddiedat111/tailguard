/**
 * The TailGuard agent loop: scan → score → decide → policy → act.
 *
 * Decision rules (deterministic, documented in README):
 *  - score > 60                          → ALERT (flag for a human)
 *  - score <= policy.maxRiskScore
 *    AND 24h price change > 0
 *    AND 24h volume >= $5,000            → ACT candidate (paper position)
 *  - otherwise                           → WATCH
 *
 * An ACT candidate is proposed to the policy engine with a Jupiter
 * quote (paper sizing). Only if policy allows does the agent wallet
 * sign a devnet Memo attestation; rejections are logged with the
 * diagnostic bits. Every outcome lands in the decision log.
 */

import { getNewPools, getTrendingPools, hasApiKey } from "./coingecko";
import { buildWatchlist } from "./signals";
import { scoreToken } from "./scoring";
import { checkAction, recordAction, rollDay } from "./policy";
import { quotePaperBuy } from "./jupiter";
import {
  decisionHash,
  sendAttestation,
  walletStatus,
} from "./solana";
import { appendDecision, loadPolicy, savePolicy } from "./store";
import { SAMPLE_POOLS } from "./sample";
import type {
  DecisionEntry,
  DecisionKind,
  Pool,
  QuoteInfo,
  RiskScore,
  TokenSignals,
} from "./types";

export const ALERT_THRESHOLD = 60;
export const MIN_ACT_VOLUME_USD = 5_000;

export interface ScoredToken {
  signals: TokenSignals;
  risk: RiskScore;
  decision: DecisionKind;
  decisionReason: string;
}

export interface ScanResult {
  source: "live" | "sample";
  scannedPools: number;
  watchlist: ScoredToken[];
  entries: DecisionEntry[];
  executed: number;
  rejected: number;
  alerts: number;
}

function decide(
  s: TokenSignals,
  risk: RiskScore,
  maxRiskScore: number,
): { decision: DecisionKind; reason: string } {
  if (risk.score > ALERT_THRESHOLD) {
    return {
      decision: "ALERT",
      reason: `risk score ${risk.score} > ${ALERT_THRESHOLD} — flagged for human review`,
    };
  }
  const momentumOk = (s.priceChange24hPct ?? 0) > 0;
  const volumeOk = s.volume24hUsd >= MIN_ACT_VOLUME_USD;
  if (risk.score <= maxRiskScore && momentumOk && volumeOk) {
    return {
      decision: "ACT",
      reason: `score ${risk.score} <= ${maxRiskScore}, 24h momentum positive, volume $${Math.round(s.volume24hUsd).toLocaleString()} >= $${MIN_ACT_VOLUME_USD.toLocaleString()}`,
    };
  }
  const why: string[] = [];
  if (risk.score > maxRiskScore) why.push(`score ${risk.score} > ${maxRiskScore}`);
  if (!momentumOk) why.push("24h momentum not positive");
  if (!volumeOk) why.push(`volume below $${MIN_ACT_VOLUME_USD.toLocaleString()}`);
  return { decision: "WATCH", reason: `monitoring only (${why.join("; ")})` };
}

/** Fetch pools for one scan. Falls back to labeled sample data without a key. */
export async function fetchScanPools(): Promise<{ pools: Pool[]; source: "live" | "sample" }> {
  if (!hasApiKey()) return { pools: SAMPLE_POOLS, source: "sample" };
  const [trending, fresh] = await Promise.all([
    getTrendingPools(1),
    getNewPools(1).catch(() => [] as Pool[]),
  ]);
  return { pools: [...trending, ...fresh], source: "live" };
}

/**
 * Run one full agent cycle. `nowMs` injectable for tests/reproducibility.
 * When `execute` is false, ACT candidates are policy-checked and logged
 * but no devnet tx is sent (dry run).
 */
export async function runCycle(opts: {
  execute?: boolean;
  nowMs?: number;
  limit?: number;
} = {}): Promise<ScanResult> {
  const execute = opts.execute ?? true;
  const nowMs = opts.nowMs ?? Date.now();
  const limit = opts.limit ?? 20;

  const { pools, source } = await fetchScanPools();
  const watchlistSignals = buildWatchlist(pools, limit, nowMs);
  const policyFile = loadPolicy();
  const config = policyFile.config;
  let state = rollDay(policyFile.state, nowMs);

  const watchlist: ScoredToken[] = [];
  const entries: DecisionEntry[] = [];
  let executed = 0;
  let rejected = 0;
  let alerts = 0;

  for (const signals of watchlistSignals) {
    const risk = scoreToken(signals);
    const { decision, reason } = decide(signals, risk, config.maxRiskScore);
    watchlist.push({ signals, risk, decision, decisionReason: reason });
    if (decision === "ALERT") alerts++;

    const entry: DecisionEntry = {
      id: `${nowMs}-${signals.mint.slice(0, 8)}`,
      ts: new Date(nowMs).toISOString(),
      mint: signals.mint,
      symbol: signals.symbol,
      poolAddress: signals.poolAddress,
      signals,
      score: risk.score,
      band: risk.band,
      factors: risk.factors,
      decision,
      decisionReason: reason,
      positionUsd: null,
      policy: null,
      quote: null,
      txSignature: null,
      txStatus: "n/a",
      sample: source === "sample",
    };

    if (decision === "ACT") {
      entry.positionUsd = config.positionUsd;
      // Paper sizing via Jupiter (mainnet, quote-only). In sample mode
      // skip the network call and label it.
      let quote: QuoteInfo;
      if (source === "sample") {
        quote = {
          status: "skipped",
          priceImpactPct: null,
          outAmountUi: null,
          routeLabel: null,
          note: "Sample mode — Jupiter quote skipped.",
        };
      } else {
        quote = await quotePaperBuy(
          signals.mint,
          signals.decimals,
          config.positionUsd,
        );
      }
      entry.quote = quote;

      const result = checkAction(
        config,
        state,
        {
          mint: signals.mint,
          symbol: signals.symbol,
          amountUsd: config.positionUsd,
          riskScore: risk.score,
          priceImpactPct: quote.priceImpactPct,
        },
        nowMs,
      );
      entry.policy = result;

      if (!result.allowed) {
        entry.txStatus = "rejected-by-policy";
        rejected++;
      } else if (!execute) {
        entry.txStatus = "dry-run";
      } else {
        const status = await walletStatus();
        if (!status.funded) {
          entry.txStatus = "unfunded";
        } else {
          const canonical = JSON.stringify({
            ts: entry.ts,
            mint: signals.mint,
            score: risk.score,
            decision,
            positionUsd: config.positionUsd,
            policyBits: result.bits,
          });
          const memo = `TailGuard ACT ${signals.symbol} score=${risk.score} $${config.positionUsd} sha256:${decisionHash(canonical)}`;
          try {
            const sig = await sendAttestation(memo);
            entry.txSignature = sig;
            entry.txStatus = "executed";
            state = recordAction(state, config.positionUsd, nowMs);
            executed++;
          } catch (err) {
            entry.txStatus = `error: ${err instanceof Error ? err.message.slice(0, 120) : "tx failed"}`;
          }
        }
      }
    }

    entries.push(entry);
    appendDecision(entry);
  }

  savePolicy({ config, state });

  return {
    source,
    scannedPools: pools.length,
    watchlist,
    entries,
    executed,
    rejected,
    alerts,
  };
}

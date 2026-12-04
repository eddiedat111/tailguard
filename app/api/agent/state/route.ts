import { NextResponse } from "next/server";
import { hasApiKey } from "@/lib/coingecko";
import { fetchScanPools, type ScoredToken } from "@/lib/agent";
import { buildWatchlist } from "@/lib/signals";
import { scoreToken } from "@/lib/scoring";
import { rollDay } from "@/lib/policy";
import { loadPolicy, readDecisions, countDecisions } from "@/lib/store";
import { walletStatus, walletKeySource } from "@/lib/solana";
import type { DecisionKind } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Dashboard state: scored watchlist (read-only scan, no actions),
 * policy config + state, agent wallet, and the decision log tail.
 * Running the agent (which may sign devnet txs) is POST /api/agent/run.
 */
export async function GET() {
  try {
    const { pools, source } = await fetchScanPools();
    const policyFile = loadPolicy();
    const state = rollDay(policyFile.state, Date.now());
    const config = policyFile.config;

    const watchlist: ScoredToken[] = buildWatchlist(pools, 20).map((signals) => {
      const risk = scoreToken(signals);
      let decision: DecisionKind = "WATCH";
      if (risk.score > 60) decision = "ALERT";
      else if (
        risk.score <= config.maxRiskScore &&
        (signals.priceChange24hPct ?? 0) > 0 &&
        signals.volume24hUsd >= 5_000
      )
        decision = "ACT";
      return { signals, risk, decision, decisionReason: "" };
    });

    const wallet = await walletStatus();

    return NextResponse.json({
      source,
      hasApiKey: hasApiKey(),
      data: {
        watchlist,
        scannedPools: pools.length,
        policy: { config, state },
        wallet: { ...wallet, keySource: await walletKeySource() },
        log: readDecisions(50),
        logTotal: countDecisions(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        source: "live",
        hasApiKey: hasApiKey(),
        data: null,
        error: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}

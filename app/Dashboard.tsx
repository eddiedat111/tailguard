"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Ban,
  Bot,
  CheckCircle2,
  Coins,
  ExternalLink,
  Gauge,
  Play,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Wallet,
  XCircle,
} from "lucide-react";
import { Attribution, ErrorBanner, SampleBanner, Stat } from "@/components/ui";
import { fmtNum, fmtPct, fmtPrice, fmtUsd, shortAddr } from "@/lib/format";
import type {
  DecisionEntry,
  PolicyConfig,
  PolicyState,
  RiskBand,
  RiskScore,
  TokenSignals,
  WalletStatus,
} from "@/lib/types";

interface ScoredToken {
  signals: TokenSignals;
  risk: RiskScore;
  decision: "WATCH" | "ALERT" | "ACT";
  decisionReason: string;
}

interface AgentState {
  watchlist: ScoredToken[];
  scannedPools: number;
  policy: { config: PolicyConfig; state: PolicyState };
  wallet: WalletStatus & { keySource?: string };
  log: DecisionEntry[];
  logTotal: number;
}

interface RunSummary {
  executed: number;
  rejected: number;
  alerts: number;
  scannedPools: number;
}

const BIT_NAMES: [number, string][] = [
  [1, "PER_ACTION_CAP"],
  [2, "DAILY_CAP"],
  [4, "COOLDOWN"],
  [8, "NOT_ALLOWLISTED"],
  [16, "DENYLISTED"],
  [32, "RISK_TOO_HIGH"],
  [64, "SLIPPAGE_TOO_HIGH"],
];

function decodeBits(bits: number): string[] {
  return BIT_NAMES.filter(([b]) => bits & b).map(([, n]) => n);
}

function bandClass(band: RiskBand): string {
  return band === "low"
    ? "score-low"
    : band === "moderate"
      ? "score-mod"
      : band === "high"
        ? "score-high"
        : "score-extreme";
}

function decisionChip(d: string) {
  if (d === "ACT") return <span className="chip chip-ok">ACT</span>;
  if (d === "ALERT") return <span className="chip chip-bad">ALERT</span>;
  return <span className="chip">WATCH</span>;
}

export default function Dashboard() {
  const [state, setState] = useState<AgentState | null>(null);
  const [source, setSource] = useState<"live" | "sample">("live");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [autoRun, setAutoRun] = useState(false);
  const [lastRun, setLastRun] = useState<RunSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const autoRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/agent/state");
      const body = await res.json();
      if (body.error) setError(body.error);
      else setError(null);
      setSource(body.source ?? "live");
      if (body.data) setState(body.data as AgentState);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load agent state");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runAgent = useCallback(async () => {
    setRunning(true);
    setNotice(null);
    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ execute: true }),
      });
      const body = await res.json();
      if (body.error) {
        setError(body.error);
      } else if (body.data) {
        setLastRun({
          executed: body.data.executed,
          rejected: body.data.rejected,
          alerts: body.data.alerts,
          scannedPools: body.data.scannedPools,
        });
        setNotice(
          `Cycle complete: ${body.data.executed} executed, ${body.data.rejected} rejected by policy, ${body.data.alerts} alerts.`,
        );
        await load();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Agent run failed");
    } finally {
      setRunning(false);
    }
  }, [load]);

  useEffect(() => {
    if (autoRun) {
      autoRef.current = setInterval(() => void runAgent(), 60_000);
    } else if (autoRef.current) {
      clearInterval(autoRef.current);
      autoRef.current = null;
    }
    return () => {
      if (autoRef.current) clearInterval(autoRef.current);
    };
  }, [autoRun, runAgent]);

  const airdrop = useCallback(async () => {
    setNotice("Requesting devnet airdrop…");
    try {
      const res = await fetch("/api/agent/airdrop", { method: "POST" });
      const body = await res.json();
      if (body.error) setNotice(body.error);
      else setNotice(`Airdrop confirmed: ${body.data.signature.slice(0, 12)}…`);
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Airdrop failed");
    }
  }, [load]);

  if (loading) return <p className="muted">Loading agent state…</p>;
  if (!state) return error ? <ErrorBanner message={error} /> : null;

  const { config, state: pstate } = state.policy;
  const cooldownLeft =
    pstate.lastActionAt !== null
      ? Math.max(0, Math.ceil((config.cooldownSeconds * 1000 - (Date.now() - pstate.lastActionAt)) / 1000))
      : 0;
  const dailyPct = Math.min(100, (pstate.spentTodayUsd / config.dailyCapUsd) * 100);

  return (
    <>
      <SampleBanner source={source} />
      {error && <ErrorBanner message={error} />}
      {notice && (
        <div className="banner banner-info">
          <Activity size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>{notice}</div>
        </div>
      )}

      {/* ---- agent controls ---- */}
      <div className="card" style={{ marginBottom: 16 }}>
        <h3>
          <Bot size={16} /> Agent controls
        </h3>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <button className="btn" onClick={() => void runAgent()} disabled={running}>
            <Play size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
            {running ? "Running cycle…" : "Run agent (1 cycle)"}
          </button>
          <button className="btn btn-ghost" onClick={() => setAutoRun((v) => !v)}>
            <RefreshCw size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
            Auto-run every 60s: {autoRun ? "ON" : "OFF"}
          </button>
          <button className="btn btn-ghost" onClick={() => void load()}>
            Refresh state
          </button>
          {lastRun && (
            <span className="small muted">
              Last cycle: {lastRun.scannedPools} pools scanned · {lastRun.executed} executed ·{" "}
              {lastRun.rejected} rejected · {lastRun.alerts} alerts
            </span>
          )}
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          One cycle = scan trending + new Solana pools → score risk → decide
          WATCH / ALERT / ACT → policy check → devnet attestation for allowed
          actions. Run it twice in a row to watch the cooldown reject the
          second action.
        </p>
      </div>

      {/* ---- wallet + policy ---- */}
      <div className="grid grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3>
            <Wallet size={16} /> Agent wallet (devnet)
          </h3>
          <div className="kv">
            <span>Address</span>
            <a href={state.wallet.solscanUrl} target="_blank" rel="noreferrer" className="mono">
              {shortAddr(state.wallet.pubkey, 6)} <ExternalLink size={12} />
            </a>
          </div>
          <div className="kv">
            <span>Balance</span>
            <strong>
              {state.wallet.balanceSol === null
                ? "RPC unavailable"
                : `${state.wallet.balanceSol.toFixed(4)} SOL`}
            </strong>
          </div>
          <div className="kv">
            <span>Key source</span>
            <span>{state.wallet.keySource ?? "—"}</span>
          </div>
          <div className="kv">
            <span>Status</span>
            {state.wallet.funded ? (
              <span className="chip chip-ok">funded — can attest</span>
            ) : (
              <span className="chip chip-warn">unfunded — actions log as &quot;unfunded&quot;</span>
            )}
          </div>
          {!state.wallet.funded && (
            <button className="btn btn-ghost" style={{ marginTop: 10 }} onClick={() => void airdrop()}>
              <Coins size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
              Request devnet airdrop (1 SOL)
            </button>
          )}
          <p className="small muted" style={{ marginBottom: 0 }}>
            Devnet only. The wallet signs Memo attestations of executed
            decisions; paper positions are sized with Jupiter quotes and
            never swapped.
          </p>
        </div>

        <div className="card">
          <h3>
            <ShieldCheck size={16} /> Policy guardrails
          </h3>
          <div className="kv">
            <span>Per-action cap</span>
            <strong>${config.perActionCapUsd}</strong>
          </div>
          <div className="kv">
            <span>Daily cap</span>
            <strong>
              ${pstate.spentTodayUsd} / ${config.dailyCapUsd} ({pstate.actionsToday} actions today)
            </strong>
          </div>
          <div className="progress">
            <div style={{ width: `${dailyPct}%` }} />
          </div>
          <div className="kv">
            <span>Cooldown</span>
            <span>
              {config.cooldownSeconds}s
              {cooldownLeft > 0 && (
                <span className="warn">
                  {" "}
                  <Timer size={12} style={{ verticalAlign: -1 }} /> {cooldownLeft}s left
                </span>
              )}
            </span>
          </div>
          <div className="kv">
            <span>Max risk score to act</span>
            <strong>{config.maxRiskScore}</strong>
          </div>
          <div className="kv">
            <span>Paper position size</span>
            <strong>${config.positionUsd}</strong>
          </div>
          <div className="kv">
            <span>Max slippage (Jupiter impact)</span>
            <strong>{config.maxSlippagePct}%</strong>
          </div>
          <div className="kv">
            <span>Allowlist</span>
            <span>{config.allowlistEnabled ? `${config.allowlist.length} mints` : "off"}</span>
          </div>
          <div className="kv">
            <span>Denylist</span>
            <span>{config.denylist.length} mints</span>
          </div>
          <p className="small muted" style={{ marginBottom: 0 }}>
            Edit via <code>POST /api/agent/policy</code>. Violations return
            diagnostic bits (PER_ACTION_CAP=1, DAILY_CAP=2, COOLDOWN=4,
            NOT_ALLOWLISTED=8, DENYLISTED=16, RISK_TOO_HIGH=32,
            SLIPPAGE_TOO_HIGH=64).
          </p>
        </div>
      </div>

      {/* ---- summary stats ---- */}
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        <Stat label="Pools scanned" value={state.scannedPools} assumes="trending + new pools (CoinGecko)" />
        <Stat label="Tokens on watchlist" value={state.watchlist.length} assumes="deduped by mint, deepest pool wins" />
        <Stat label="Decisions logged" value={state.logTotal} assumes="append-only JSONL, incl. rejections" />
      </div>

      {/* ---- watchlist ---- */}
      <h2>
        <Gauge size={18} style={{ verticalAlign: -3, marginRight: 6 }} />
        Watchlist — risk scores
      </h2>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Token</th>
                <th>Price</th>
                <th>Liquidity</th>
                <th>Vol 24h</th>
                <th>Vol/Liq</th>
                <th>Δ1h</th>
                <th>Δ24h</th>
                <th>Pool age</th>
                <th>Risk</th>
                <th>Decision</th>
                <th style={{ textAlign: "left" }}>Top risk factors</th>
              </tr>
            </thead>
            <tbody>
              {state.watchlist.map(({ signals: s, risk, decision }) => (
                <tr key={s.mint}>
                  <td>
                    <strong>{s.symbol}</strong>{" "}
                    <a
                      href={`https://solscan.io/token/${s.mint}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mono small"
                    >
                      {shortAddr(s.mint)}
                    </a>
                    <div className="small muted">{s.dexName}</div>
                  </td>
                  <td>{fmtPrice(s.priceUsd)}</td>
                  <td>{fmtUsd(s.liquidityUsd)}</td>
                  <td>{fmtUsd(s.volume24hUsd)}</td>
                  <td>{s.volLiqRatio.toFixed(2)}×</td>
                  <td className={(s.priceChange1hPct ?? 0) >= 0 ? "pos" : "neg"}>
                    {fmtPct(s.priceChange1hPct, 1)}
                  </td>
                  <td className={(s.priceChange24hPct ?? 0) >= 0 ? "pos" : "neg"}>
                    {fmtPct(s.priceChange24hPct, 1)}
                  </td>
                  <td>
                    {s.poolAgeHours === null
                      ? "—"
                      : s.poolAgeHours < 48
                        ? `${s.poolAgeHours.toFixed(1)}h`
                        : `${(s.poolAgeHours / 24).toFixed(0)}d`}
                  </td>
                  <td>
                    <span className={`score-badge ${bandClass(risk.band)}`}>
                      {risk.score} · {risk.band}
                    </span>
                  </td>
                  <td>{decisionChip(decision)}</td>
                  <td style={{ textAlign: "left", whiteSpace: "normal", minWidth: 220 }}>
                    {risk.factors.length === 0 ? (
                      <span className="small muted">no risk factors triggered</span>
                    ) : (
                      risk.factors.slice(0, 3).map((f) => (
                        <div key={f.id} className="small">
                          <span className="warn">+{f.points}</span> {f.detail}
                        </div>
                      ))
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Attribution />

      {/* ---- decision log ---- */}
      <h2>
        <ScrollText size={18} style={{ verticalAlign: -3, marginRight: 6 }} />
        Decision log
      </h2>
      {state.log.length === 0 ? (
        <p className="muted">No decisions yet — run the agent.</p>
      ) : (
        <div className="grid" style={{ gap: 10 }}>
          {state.log.map((e) => (
            <div key={e.id} className="card log-entry">
              <div className="log-head">
                <strong>{e.symbol}</strong>
                {decisionChip(e.decision)}
                <span className={`score-badge ${bandClass(e.band)}`}>
                  {e.score} · {e.band}
                </span>
                <span className="small muted">{new Date(e.ts).toLocaleString()}</span>
                {e.sample && <span className="chip chip-warn">sample data</span>}
                <span style={{ marginLeft: "auto" }}>
                  {e.decision === "ACT" &&
                    (e.policy?.allowed ? (
                      e.txSignature ? (
                        <span className="chip chip-ok">
                          <CheckCircle2 size={12} style={{ verticalAlign: -2 }} /> executed
                        </span>
                      ) : (
                        <span className="chip chip-warn">{e.txStatus}</span>
                      )
                    ) : (
                      <span className="chip chip-bad">
                        <Ban size={12} style={{ verticalAlign: -2 }} /> rejected by policy
                      </span>
                    ))}
                  {e.decision === "ALERT" && (
                    <span className="chip chip-bad">
                      <ShieldAlert size={12} style={{ verticalAlign: -2 }} /> alert
                    </span>
                  )}
                </span>
              </div>
              <div className="small muted">{e.decisionReason}</div>
              {e.factors.length > 0 && (
                <div className="small">
                  {e.factors.slice(0, 4).map((f) => (
                    <span key={f.id} className="factor-chip">
                      +{f.points} {f.detail}
                    </span>
                  ))}
                </div>
              )}
              {e.decision === "ACT" && (
                <div className="small">
                  Paper position ${e.positionUsd}
                  {e.quote && (
                    <>
                      {" · "}Jupiter quote: {e.quote.status}
                      {e.quote.priceImpactPct !== null &&
                        `, impact ${e.quote.priceImpactPct.toFixed(3)}%`}
                      {e.quote.outAmountUi !== null &&
                        `, ≈${fmtNum(e.quote.outAmountUi, 2)} tokens`}
                      {e.quote.routeLabel && ` via ${e.quote.routeLabel}`}
                    </>
                  )}
                  {e.policy && !e.policy.allowed && (
                    <div className="neg" style={{ marginTop: 4 }}>
                      <XCircle size={12} style={{ verticalAlign: -2 }} /> bits={e.policy.bits} (
                      {decodeBits(e.policy.bits).join(", ")}): {e.policy.reasons.join("; ")}
                    </div>
                  )}
                  {e.txSignature && (
                    <div style={{ marginTop: 4 }}>
                      Devnet attestation:{" "}
                      <a
                        href={`https://solscan.io/tx/${e.txSignature}?cluster=devnet`}
                        target="_blank"
                        rel="noreferrer"
                        className="mono"
                      >
                        {shortAddr(e.txSignature, 8)} <ExternalLink size={12} />
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Attribution />
    </>
  );
}

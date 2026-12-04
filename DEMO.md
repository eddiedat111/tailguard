# TailGuard — Demo Script (≤ 3 minutes)

Goal: show an agent that monitors long-tail Solana tokens, explains its
risk scores, and **cannot overspend** — policy rejections included.

## 0:00–0:25 — Hook + dashboard overview

- Open the dashboard. Point at the three panels: agent wallet (devnet,
  funded), policy guardrails (caps, cooldown, max score), watchlist.
- Say: "TailGuard is an autonomous agent for long-tail Solana tokens.
  It scans CoinGecko's trending and new pools, scores risk, and may
  only act inside a hard policy."

## 0:25–1:05 — Risk scores with reasons

- Scroll the watchlist. Pick a high-score token: show the factors
  ("volume 51.9× liquidity in 24h", "liquidity $8.2K (< $10K)").
- Pick a low-score token: "no risk factors triggered".
- Say: "Every score is deterministic and explainable — no black box.
  Data by Coingecko API, shown on every screen."

## 1:05–1:50 — Run the agent

- Click **Run agent (1 cycle)**. Narrate the result banner:
  "N executed, M rejected by policy, K alerts."
- Open the decision log: show an **executed** ACT with its devnet
  attestation link (click through to Solscan — Memo with decision hash).
- Show the Jupiter quote on the entry: "paper sizing only — no swap."

## 1:50–2:30 — The policy bites

- Click **Run agent** again immediately. The new ACT candidates are
  **rejected with bits=4 (COOLDOWN)** — show the decoded reasons.
- Say: "Same agent, same tokens — the policy said no. Per-action cap,
  daily cap, cooldown, allow/deny lists, max risk score, max slippage:
  seven checks, each with a diagnostic bit. Rejections are logged,
  never executed."
- Optional: tighten the per-action cap via the API
  (`POST /api/agent/policy {"perActionCapUsd": 50}`) and re-run to show
  PER_ACTION_CAP (bit 1).

## 2:30–3:00 — Close

- Show the ALERT entries and the mint risk panel (Solana RPC:
  mint/freeze authority).
- "TailGuard: an agent that watches the long tail — and is physically
  unable to overspend. Built on CoinGecko Onchain data, attested on
  Solana devnet."

## Fallback if devnet/RPC is slow

- The seeded decision log (`data/decisions.seed.jsonl`) already
  contains a real executed attestation + cooldown rejections — walk
  through those entries instead of a fresh run.
- Without a CoinGecko key, SAMPLE DATA mode still demonstrates the
  full decision spread (JUP → ACT, MOONCAT → ALERT).

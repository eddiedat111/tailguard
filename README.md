# TailGuard — Policy-Guarded Monitoring Agent for Long-Tail Solana Tokens

> CoinGecko Long Tail Hackathon · **AI Agents track**
> An agent that researches, monitors, decides — and can only act inside a hard policy.

TailGuard scans long-tail Solana tokens with the CoinGecko Onchain API,
scores each token's risk with a deterministic, explainable engine, and
decides **WATCH / ALERT / ACT**. When it wants to act, a policy engine
(AgentGuard-style: per-action cap, daily cap, cooldown, allow/deny
lists, max risk score, max slippage) checks the proposal and returns
diagnostic bits. Allowed actions are attested on **Solana devnet** by
the agent's own wallet (Memo tx with the decision hash); rejected
actions are logged with the exact reason. **The agent cannot overspend.**

![Dashboard](public/screenshots/dashboard.png)

## How it works

```
scan ──▶ score ──▶ decide ──▶ policy check ──▶ act (devnet attestation)
 │         │          │             │                    │
 │         │          │             └─ rejected ──▶ logged with bits
 │         │          └─ WATCH / ALERT ──▶ logged
 │         └─ 0–100 risk score + named factors
 └─ CoinGecko: trending + new Solana pools (40 pools → 20 tokens)
```

1. **Scan** — CoinGecko Onchain API: `trending_pools` + `new_pools` for
   network `solana`, deduped by base-token mint (deepest pool wins).
2. **Score** — pure-TypeScript risk engine (below). Every score lists
   its contributing factors with evidence.
3. **Decide** — `score > 60` → **ALERT**; `score ≤ maxRiskScore` +
   positive 24h momentum + 24h volume ≥ $5,000 → **ACT** candidate;
   otherwise **WATCH**.
4. **Policy check** — the ACT proposal (paper position, sized with a
   mainnet Jupiter quote) is checked against the policy. Violations
   return a bitmask; the action is **rejected and logged**, never sent.
5. **Act** — if allowed and the devnet wallet is funded, the agent
   signs a devnet Memo attestation: `TailGuard ACT <SYMBOL> score=<n>
   $<usd> sha256:<decision-hash>`. Paper positions are never swapped —
   Jupiter is used quote-only for sizing and the slippage check.

Every outcome (WATCH, ALERT, executed ACT, rejected ACT) is appended to
`data/decisions.jsonl` and shown in the dashboard's decision log.

## Risk scoring (lib/scoring.ts)

Score 0–100, higher = riskier. Bands: 0–24 low · 25–49 moderate ·
50–74 high · 75–100 extreme.

| Signal | Points | Example reason |
| --- | --- | --- |
| Liquidity < $1K / $10K / $50K / $250K | +30 / +22 / +14 / +7 | `liquidity $8.2K (< $10K)` |
| Volume/liquidity 24h > 10× / 5× / 2× / 1× | +20 / +14 / +8 / +4 | `volume 51.9× liquidity in 24h` |
| \|Price change 1h\| > 100% / 50% / 25% / 10% | +18 / +12 / +7 / +3 | `price +240% in 1h` |
| \|Price change 24h\| > 200% / 100% / 50% | +12 / +8 / +4 | `price -150% in 24h` |
| Pool age < 1h / 6h / 24h / 7d | +15 / +10 / +6 / +2 | `pool is 42m old` |
| FDV/market-cap > 5× / 2×, or no mcap | +10 / +5 / +4 | `FDV is 8.0× market cap` |
| Sells > 2× buys / sells > buys (24h) | +8 / +4 | `sells outnumber buys 3.1:1 (24h)` |
| Unique traders 24h < 10 / < 50 | +8 / +4 | `only 6 unique traders in 24h` |

## Policy engine (lib/policy.ts)

Modeled on AgentGuard's on-chain PolicyEngine. `checkAction` returns
`{ allowed, bits, reasons }`:

| Bit | Name | Meaning |
| --- | --- | --- |
| 1 | PER_ACTION_CAP | amount > per-action cap |
| 2 | DAILY_CAP | today's spend + amount > daily cap |
| 4 | COOLDOWN | last action < cooldownSeconds ago |
| 8 | NOT_ALLOWLISTED | allowlist on, mint not in it |
| 16 | DENYLISTED | mint on denylist |
| 32 | RISK_TOO_HIGH | risk score > maxRiskScore |
| 64 | SLIPPAGE_TOO_HIGH | Jupiter price impact > maxSlippagePct |

Defaults: $250/action, $1,000/day, 300s cooldown, max score 35, max
slippage 3%, $100 paper position. Editable at runtime via
`POST /api/agent/policy` (validated + clamped server-side).

## How CoinGecko API is used

- `GET /onchain/networks/solana/trending_pools` and `new_pools` — the
  scanner's two feeds (new pools are where long-tail launches appear).
- Full rolling windows per pool: `volume_usd`, `price_change_percentage`,
  `transactions` (buys/sells/unique traders) for m5…h24, plus
  `reserve_in_usd`, `fdv_usd`, `market_cap_usd`, `pool_created_at`.
- `GET /onchain/search/pools` and `tokens/{address}/pools` are wired
  for search/lookup.
- Every screen that shows this data carries **"Data by Coingecko API"**.

## How Solana is used

- **Devnet agent wallet** — signs Memo attestations of executed
  decisions (1-lamport self-transfer + Memo with the SHA-256 decision
  hash). Public key: `5NDMA6vp7bxnJcJfPprzdwQo6viB25cQEARzPE7JKUV8`.
  Example attestation: [5FbjDN4Z…](https://solscan.io/tx/5FbjDN4ZeLUS7yrGFVTjWidw63WztSuJuYkzTuQxLpxiXesT8MwiDtbB5ZYBUUn3RfQm2gQYDthyt2PL4nYePYHs?cluster=devnet).
- **Mainnet read-only RPC** — SPL mint parsing (mint/freeze authority,
  decimals, supply, Token vs Token-2022) for the risk panel.
- **Jupiter (mainnet, quote-only)** — paper-position sizing + price
  impact for the policy slippage check. No swaps are ever executed.

## Setup

```bash
npm install
cp .env.example .env        # set COINGECKO_API_KEY (Analyst/Pro or Demo)
npm run agent:keygen        # creates data/agent-keypair.json (gitignored)
npm run dev                 # http://localhost:3000
```

- Without a key the app boots in clearly-labeled **SAMPLE DATA** mode.
- Fund the devnet wallet with the dashboard's airdrop button (or
  https://faucet.solana.com). Unfunded actions log as `unfunded`.
- CLI: `npm run agent:run` (one cycle; `-- --dry` for a dry run).
- Tests: `npm test` (scoring + policy, 23 tests). Build: `npm run build`.

## Screenshots

| Dashboard | Policy guardrails |
| --- | --- |
| ![Dashboard](public/screenshots/dashboard.png) | ![Policy guardrails](public/screenshots/policy-panel.png) |
| Decision log (rejections) | Executed attestation |
| ![Decision log](public/screenshots/decision-log.png) | ![Executed attestation](public/screenshots/executed-attestation.png) |

## Demo

▶️ [Watch the demo video (2 min, MP4)](https://raw.githubusercontent.com/eddiedat111/tailguard/master/demo.mp4) — live run: scan → score → one action attested on devnet → cooldown and per-action-cap rejections.

See [DEMO.md](DEMO.md) for the ≤3-minute walkthrough script.

## Honesty notes

- Paper positions are **quotes, not trades** — labeled as such in the UI
  and log. Devnet attestations are real devnet transactions.
- Sample fixtures (no API key) are labeled SAMPLE DATA everywhere.
- The committed `data/decisions.seed.jsonl` is the log of a real live
  run (2026-12-04): 40 pools scanned, 1 action executed on devnet,
  3 rejected by the cooldown bit.

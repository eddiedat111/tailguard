# BUILD-REPORT — TailGuard (CoinGecko Long Tail, AI Agents track)

Built 2026-12-05. Project: `~/workspace/coingecko-long-tail/tailguard`.
Not pushed anywhere (local git only, per instructions).

## What was built

- **TailGuard**, a policy-guarded monitoring agent for long-tail Solana
  tokens, scaffolded from the PoolScope template (Next 16.5.0, React
  19.3.1, TypeScript, `@solana/web3.js` 3.2.1, `bs58` added for key
  parsing).
- **Scanner** (`lib/coingecko.ts`, `lib/signals.ts`): CoinGecko Onchain
  `trending_pools` + `new_pools` (network `solana`), full rolling
  windows (volume / price-change / transactions m5…h24), deduped by
  mint with deepest-pool-wins. Key only from `COINGECKO_API_KEY` env;
  no key → labeled SAMPLE DATA mode.
- **Risk scoring** (`lib/scoring.ts`, pure TS): 0–100 with 8 named,
  weighted factors (liquidity, vol/liq turnover, 1h spike, 24h move,
  pool age, FDV overhang, sell pressure, trader base). Every score
  carries its evidence strings.
- **Policy engine** (`lib/policy.ts`, pure TS): AgentGuard-style
  diagnostic bits — PER_ACTION_CAP=1, DAILY_CAP=2, COOLDOWN=4,
  NOT_ALLOWLISTED=8, DENYLISTED=16, RISK_TOO_HIGH=32,
  SLIPPAGE_TOO_HIGH=64 — with reasons, daily-window rollover, and
  validated runtime config (`POST /api/agent/policy`).
- **Agent loop** (`lib/agent.ts`): scan → score → decide
  (ALERT > 60; ACT when score ≤ maxRiskScore + positive 24h momentum +
  volume ≥ $5K; else WATCH) → Jupiter quote (mainnet, quote-only) →
  policy check → devnet Memo attestation for allowed actions.
- **Solana** (`lib/solana.ts`): devnet agent wallet
  `5NDMA6vp7bxnJcJfPprzdwQo6viB25cQEARzPE7JKUV8` (keypair in gitignored
  `data/agent-keypair.json`, mode 600); mainnet read-only SPL mint
  parsing; airdrop helper with endpoint fallback (public devnet RPC
  disabled airdrops — 410 Gone; Alchemy demo endpoint works).
- **Decision log** (`lib/store.ts`): append-only JSONL; committed seed
  `data/decisions.seed.jsonl` from the real live run below, copied in
  on first boot.
- **UI**: single dashboard — agent controls (run / auto-run 60s),
  wallet panel, policy panel with spend progress + cooldown countdown,
  scored watchlist with factor evidence, decision log with decoded
  bits and Solscan links. "Data by Coingecko API" on every data screen.
- **Docs**: README.md, DEMO.md (≤3-min script), screenshots in
  `public/screenshots/`.

## What was verified

- **Unit tests: 23/23 pass** (`npm test`): scoring tiers per factor,
  clamp at 100, band boundaries; policy bits 1/2/4/8/16/32/64,
  combined-bitmask, cooldown expiry, day rollover, sanitizer clamps.
- **Typecheck clean** (`npm run typecheck`); **production build
  passes** (`npm run build`, 9 routes).
- **Live agent run** (real Analyst key, 2026-12-04 18:50 UTC): 40
  pools scanned → 20 tokens scored. **1 ACT executed** (ZEC, score 18)
  with a real devnet attestation tx
  `5FbjDN4ZeLUS7yrGFVTjWidw63WztSuJuYkzTuQxLpxiXesT8MwiDtbB5ZYBUUn3RfQm2gQYDthyt2PL4nYePYHs`
  (slot 529479335, Memo `TailGuard ACT ZEC score=18 $100
  sha256:6dd79d37…`, verified via RPC). **3 ACTs rejected** with
  bits=4 (COOLDOWN) in the same cycle — the policy story working live.
- **Devnet funding**: airdrop tx
  `3WFjXnJxT6aZWe6D3RapksnzyECjRw3ZT7UhWFi4Fbcr1S3uNHzMVr2hEeHM2L3iW8TAgpJ9saUyTT6kp7o3myZe`
  (1 SOL via Alchemy demo endpoint after public RPC 410s).
- **Runtime smoke tests** (production server): sample mode boots with
  labeled fixtures (JUP→ACT, MOONCAT→ALERT); live mode returns real
  scored watchlist; mint route returns live mainnet RPC data (SOL: 9
  decimals, no authorities); policy POST tightens/restores; homepage
  contains "Data by Coingecko API".
- **Secret scan**: no CoinGecko key, no agent secret key in any file
  or commit (grep verified); `.env` absent; keypair file gitignored.

## Run commands

```bash
cd ~/workspace/coingecko-long-tail/tailguard
cp .env.example .env   # set COINGECKO_API_KEY (+ COINGECKO_API_BASE for Analyst)
npm run agent:keygen   # only if data/agent-keypair.json is absent
npm run dev            # http://localhost:3000
npm test               # 23 unit tests
npm run agent:run      # one CLI cycle (-- --dry for dry run)
```

## Still needs Giang / submission steps

1. **Push to GitHub** (repo must be public for Superteam Earn) — needs
   Giang's approval per Lựa chọn A. Suggested name: `tailguard`.
2. **Demo video** ≤3 min per DEMO.md (YouTube/Loom/X link).
3. **Submit on Superteam Earn** (AI Agents track listing) before
   15/12/2026 23:59 UTC — different project from PoolScope, same
   Superteam account.
4. Optional: fund a fresh devnet wallet for the live demo if the
   current one's balance runs low (0.999995 SOL at build time — plenty
   for attestations at 5,000 lamports/tx).

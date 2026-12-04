/**
 * Shared domain types for TailGuard.
 *
 * TailGuard is a policy-guarded monitoring agent for long-tail Solana
 * tokens. Market data comes from the CoinGecko Onchain API (network
 * "solana"); the agent scores risk, decides WATCH / ALERT / ACT, and any
 * ACT must pass a deterministic policy engine before the agent wallet
 * signs a devnet attestation transaction.
 */

export interface TokenInfo {
  /** Solana mint address (base58). */
  address: string;
  symbol: string;
  name: string;
  decimals: number | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
}

/** CoinGecko reports rolling windows: m5, m15, m30, h1, h6, h24. */
export interface Windowed<T> {
  m5: T;
  m15: T;
  m30: T;
  h1: T;
  h6: T;
  h24: T;
}

export interface TxnStats {
  buys: number;
  sells: number;
  buyers: number;
  sellers: number;
  uniqueTraders: number;
}

export interface Pool {
  /** Pool account address (base58). */
  address: string;
  /** e.g. "BB84 / SOL" */
  name: string;
  dexId: string;
  dexName: string;
  baseToken: TokenInfo;
  quoteToken: TokenInfo;
  /** Base token price in USD. */
  basePriceUsd: number;
  /** Quote token price in USD. */
  quotePriceUsd: number;
  /** Total reserves in USD (CoinGecko `reserve_in_usd`) — pool liquidity. */
  reserveUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  /** Volume in USD per rolling window. */
  volumeUsd: Windowed<number>;
  /** Price change % per rolling window (null when not reported). */
  priceChangePct: Windowed<number | null>;
  /** Transaction stats per rolling window (null when not reported). */
  txns: Windowed<TxnStats | null>;
  createdAt: string | null;
}

/** Where the numbers on screen came from. */
export type DataSource = "live" | "sample";

export interface ApiEnvelope<T> {
  source: DataSource;
  /** True when COINGECKO_API_KEY is configured on the server. */
  hasApiKey: boolean;
  data: T;
  error?: string;
}

// ---------------------------------------------------------------------------
// Agent domain
// ---------------------------------------------------------------------------

/** Signals extracted from a token's best (highest-liquidity) pool. */
export interface TokenSignals {
  mint: string;
  symbol: string;
  name: string;
  decimals: number | null;
  poolAddress: string;
  dexName: string;
  priceUsd: number;
  /** Pool reserves in USD — the exit liquidity. */
  liquidityUsd: number;
  volume1hUsd: number;
  volume6hUsd: number;
  volume24hUsd: number;
  /** volume24h / liquidity — how many times the pool turns over per day. */
  volLiqRatio: number;
  priceChange1hPct: number | null;
  priceChange6hPct: number | null;
  priceChange24hPct: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  /** fdv / marketCap — >1 means locked supply will unlock (overhang). */
  fdvMcapRatio: number | null;
  /** Hours since the pool was created (null when unknown). */
  poolAgeHours: number | null;
  buys24h: number | null;
  sells24h: number | null;
  uniqueTraders24h: number | null;
}

/** One named, explainable contributor to a risk score. */
export interface ScoreFactor {
  id: string;
  label: string;
  /** Points added to the risk score (0 = no risk from this factor). */
  points: number;
  /** Human-readable evidence, e.g. "liquidity $8.2K (< $10K)". */
  detail: string;
}

export type RiskBand = "low" | "moderate" | "high" | "extreme";

export interface RiskScore {
  /** 0–100, higher = riskier. */
  score: number;
  band: RiskBand;
  /** Only factors with points > 0, sorted by points desc. */
  factors: ScoreFactor[];
}

export type DecisionKind = "WATCH" | "ALERT" | "ACT";

/** Diagnostic bits returned by the policy engine (AgentGuard-style). */
export const PolicyBit = {
  PER_ACTION_CAP: 1,
  DAILY_CAP: 2,
  COOLDOWN: 4,
  NOT_ALLOWLISTED: 8,
  DENYLISTED: 16,
  RISK_TOO_HIGH: 32,
  SLIPPAGE_TOO_HIGH: 64,
} as const;

export interface PolicyConfig {
  /** Max USD the agent may commit in a single action. */
  perActionCapUsd: number;
  /** Max USD the agent may commit per UTC day. */
  dailyCapUsd: number;
  /** Minimum seconds between two executed actions. */
  cooldownSeconds: number;
  /** Agent may only ACT when risk score <= this. */
  maxRiskScore: number;
  /** Reject when Jupiter price impact exceeds this % (quote-only check). */
  maxSlippagePct: number;
  /** Paper position size the agent proposes when it decides to ACT. */
  positionUsd: number;
  /** When true, only mints in `allowlist` may be acted on. */
  allowlistEnabled: boolean;
  allowlist: string[];
  denylist: string[];
}

export interface PolicyState {
  /** UTC day key, e.g. "2026-12-05". Spend resets when the day rolls. */
  dayKey: string;
  spentTodayUsd: number;
  /** Epoch ms of the last executed action (null = none yet). */
  lastActionAt: number | null;
  actionsToday: number;
}

export interface PolicyResult {
  allowed: boolean;
  /** Bitmask of PolicyBit values that fired (0 = allowed). */
  bits: number;
  /** Human-readable reason per fired bit. */
  reasons: string[];
}

export interface QuoteInfo {
  /** "ok" | "no-route" | "error" | "skipped" */
  status: "ok" | "no-route" | "error" | "skipped";
  /** Jupiter price impact % for the paper position (mainnet, quote-only). */
  priceImpactPct: number | null;
  /** Tokens the paper position would receive (UI units, quote-only). */
  outAmountUi: number | null;
  routeLabel: string | null;
  note: string;
}

/** One immutable entry in the agent's decision log (JSONL). */
export interface DecisionEntry {
  id: string;
  /** ISO timestamp. */
  ts: string;
  mint: string;
  symbol: string;
  poolAddress: string;
  signals: TokenSignals;
  score: number;
  band: RiskBand;
  factors: ScoreFactor[];
  decision: DecisionKind;
  decisionReason: string;
  /** Paper position size proposed (ACT only). */
  positionUsd: number | null;
  policy: PolicyResult | null;
  quote: QuoteInfo | null;
  /** Devnet attestation tx signature when the action executed. */
  txSignature: string | null;
  /** "executed" | "rejected-by-policy" | "unfunded" | "error" | "n/a" */
  txStatus: string;
  /** True when market data came from sample fixtures (no API key). */
  sample: boolean;
}

export interface WalletStatus {
  pubkey: string;
  cluster: string;
  balanceSol: number | null;
  solscanUrl: string;
  funded: boolean;
}

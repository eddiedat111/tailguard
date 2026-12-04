/**
 * CoinGecko Onchain API client (server-side only).
 *
 * Auth: the API key comes ONLY from the COINGECKO_API_KEY environment
 * variable. Base URL from COINGECKO_API_BASE (default: public/demo API).
 * The auth header is auto-selected from the base URL
 * (x-cg-pro-api-key for pro-api.coingecko.com, x-cg-demo-api-key
 * otherwise) and can be overridden with COINGECKO_API_HEADER.
 *
 * When no key is configured, callers fall back to labeled sample data
 * (see lib/sample.ts) so the app still boots for judges.
 *
 * Extended vs. the PoolScope client: full rolling windows
 * (volume / price-change / transactions for m5…h24) and the new_pools
 * endpoint, which the TailGuard scanner needs.
 */

import type { Pool, TokenInfo, TxnStats, Windowed } from "./types";

const NETWORK = "solana";
const INCLUDE = "base_token,quote_token,dex";

export function hasApiKey(): boolean {
  return Boolean(process.env.COINGECKO_API_KEY);
}

function apiBase(): string {
  return (
    process.env.COINGECKO_API_BASE ?? "https://api.coingecko.com/api/v3"
  ).replace(/\/$/, "");
}

function authHeaderName(): string {
  if (process.env.COINGECKO_API_HEADER) return process.env.COINGECKO_API_HEADER;
  return apiBase().includes("pro-api")
    ? "x-cg-pro-api-key"
    : "x-cg-demo-api-key";
}

export class CoinGeckoError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function cgFetch(path: string): Promise<unknown> {
  const key = process.env.COINGECKO_API_KEY;
  const headers: Record<string, string> = { accept: "application/json" };
  if (key) headers[authHeaderName()] = key;

  const res = await fetch(`${apiBase()}${path}`, {
    headers,
    // Market data changes constantly; never cache at the fetch layer.
    cache: "no-store",
  });

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = (await res.json()) as {
        status?: { error_message?: string };
      };
      if (body?.status?.error_message) detail = body.status.error_message;
    } catch {
      /* keep statusText */
    }
    throw new CoinGeckoError(res.status, `CoinGecko API ${res.status}: ${detail}`);
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// Response parsing (JSON:API style)
// ---------------------------------------------------------------------------

interface RawToken {
  id: string;
  type: string;
  attributes: {
    address?: string;
    name?: string;
    symbol?: string;
    decimals?: number;
    image_url?: string;
    coingecko_coin_id?: string;
  };
}

interface RawPool {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

function num(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "string" ? Number(v) : (v as number);
  return Number.isFinite(n) ? n : null;
}

const WINDOW_KEYS = ["m5", "m15", "m30", "h1", "h6", "h24"] as const;

function windowedNum(raw: unknown): Windowed<number> {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    m5: num(o.m5),
    m15: num(o.m15),
    m30: num(o.m30),
    h1: num(o.h1),
    h6: num(o.h6),
    h24: num(o.h24),
  };
}

function windowedNumOrNull(raw: unknown): Windowed<number | null> {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    m5: numOrNull(o.m5),
    m15: numOrNull(o.m15),
    m30: numOrNull(o.m30),
    h1: numOrNull(o.h1),
    h6: numOrNull(o.h6),
    h24: numOrNull(o.h24),
  };
}

function parseTxnStats(raw: unknown): TxnStats | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  return {
    buys: num(o.buys),
    sells: num(o.sells),
    buyers: num(o.buyers),
    sellers: num(o.sellers),
    uniqueTraders: num(o.unique_traders),
  };
}

function windowedTxns(raw: unknown): Windowed<TxnStats | null> {
  const o = (raw ?? {}) as Record<string, unknown>;
  const out = {} as Windowed<TxnStats | null>;
  for (const k of WINDOW_KEYS) out[k] = parseTxnStats(o[k]);
  return out;
}

/** "solana_<mint>" → "<mint>" */
function mintFromId(id: string | undefined): string {
  if (!id) return "";
  return id.startsWith(`${NETWORK}_`) ? id.slice(NETWORK.length + 1) : id;
}

function parseToken(
  relId: string | undefined,
  byId: Map<string, RawToken>,
): TokenInfo {
  const raw = relId ? byId.get(relId) : undefined;
  const address = raw?.attributes.address ?? mintFromId(relId);
  return {
    address,
    symbol: raw?.attributes.symbol ?? "?",
    name: raw?.attributes.name ?? "Unknown token",
    decimals: raw?.attributes.decimals ?? null,
    imageUrl: raw?.attributes.image_url ?? null,
    coingeckoCoinId: raw?.attributes.coingecko_coin_id ?? null,
  };
}

function parsePool(raw: RawPool, byId: Map<string, RawToken>): Pool {
  const a = raw.attributes;
  const dexId = raw.relationships?.dex?.data?.id ?? "unknown";
  const poolName = String(a.name ?? "Unknown pool");
  const baseToken = parseToken(raw.relationships?.base_token?.data?.id, byId);
  const quoteToken = parseToken(raw.relationships?.quote_token?.data?.id, byId);
  // Fallback: derive symbols from the pool name ("SOL / USDC") when the
  // response carries no `included` token objects.
  const nameParts = poolName.split("/").map((s) => s.trim());
  if (baseToken.symbol === "?" && nameParts[0]) baseToken.symbol = nameParts[0];
  if (quoteToken.symbol === "?" && nameParts[1]) quoteToken.symbol = nameParts[1];
  return {
    address: String(a.address ?? ""),
    name: poolName,
    dexId,
    dexName: dexDisplayName(dexId),
    baseToken,
    quoteToken,
    basePriceUsd: num(a.base_token_price_usd),
    quotePriceUsd: num(a.quote_token_price_usd),
    reserveUsd: num(a.reserve_in_usd),
    fdvUsd: numOrNull(a.fdv_usd),
    marketCapUsd: numOrNull(a.market_cap_usd),
    volumeUsd: windowedNum(a.volume_usd),
    priceChangePct: windowedNumOrNull(a.price_change_percentage),
    txns: windowedTxns(a.transactions),
    createdAt: typeof a.pool_created_at === "string" ? a.pool_created_at : null,
  };
}

function parsePoolList(json: unknown): Pool[] {
  const root = json as { data?: RawPool[]; included?: RawToken[] };
  const byId = new Map<string, RawToken>();
  for (const inc of root.included ?? []) byId.set(inc.id, inc);
  return (root.data ?? []).map((p) => parsePool(p, byId));
}

/** Human-friendly DEX names for known Solana DEX ids. */
export function dexDisplayName(dexId: string): string {
  const known: Record<string, string> = {
    raydium: "Raydium",
    "raydium-clmm": "Raydium CLMM",
    orca: "Orca",
    meteora: "Meteora",
    "meteora-dlmm": "Meteora DLMM",
    pumpfun: "Pump.fun",
    pumpswap: "PumpSwap",
    lifinity: "Lifinity",
    fluxbeam: "FluxBeam",
  };
  return known[dexId] ?? dexId;
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

export async function getTrendingPools(page = 1): Promise<Pool[]> {
  const json = await cgFetch(
    `/onchain/networks/${NETWORK}/trending_pools?page=${page}&include=${INCLUDE}`,
  );
  return parsePoolList(json);
}

/** Newest pools on Solana — where long-tail launches appear first. */
export async function getNewPools(page = 1): Promise<Pool[]> {
  const json = await cgFetch(
    `/onchain/networks/${NETWORK}/new_pools?page=${page}&include=${INCLUDE}`,
  );
  return parsePoolList(json);
}

export async function searchPools(query: string): Promise<Pool[]> {
  const json = await cgFetch(
    `/onchain/search/pools?query=${encodeURIComponent(query)}&network=${NETWORK}&include=${INCLUDE}`,
  );
  return parsePoolList(json);
}

export async function getPool(address: string): Promise<Pool> {
  const json = (await cgFetch(
    `/onchain/networks/${NETWORK}/pools/${address}?include=${INCLUDE}`,
  )) as { data?: RawPool; included?: RawToken[] };
  const byId = new Map<string, RawToken>();
  for (const inc of json.included ?? []) byId.set(inc.id, inc);
  if (!json.data) throw new CoinGeckoError(404, "Pool not found");
  return parsePool(json.data, byId);
}

export async function getPoolsByToken(tokenAddress: string): Promise<Pool[]> {
  const json = await cgFetch(
    `/onchain/networks/${NETWORK}/tokens/${tokenAddress}/pools?page=1&include=${INCLUDE}`,
  );
  return parsePoolList(json);
}

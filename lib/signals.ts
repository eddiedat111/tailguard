/**
 * Signal extraction: turn raw CoinGecko pools into per-token signals.
 *
 * A token may trade in many pools; the agent scores the token by its
 * deepest pool (highest reserves), because that pool is the realistic
 * exit. Quote-side tokens that are stablecoins or wrapped SOL are the
 * "other side" of a pair — the agent watches the base token.
 */

import type { Pool, TokenSignals } from "./types";

/** Mints the agent never treats as a watchlist token (quote assets). */
export const QUOTE_MINTS = new Set([
  "So11111111111111111111111111111111111111112", // wrapped SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

/** Extract signals for one pool's base token. `nowMs` is injectable for tests. */
export function signalsFromPool(pool: Pool, nowMs: number = Date.now()): TokenSignals {
  const liquidityUsd = pool.reserveUsd;
  const volume24hUsd = pool.volumeUsd.h24;
  const tx24 = pool.txns.h24;
  const createdMs = pool.createdAt ? Date.parse(pool.createdAt) : NaN;

  return {
    mint: pool.baseToken.address,
    symbol: pool.baseToken.symbol,
    name: pool.baseToken.name,
    decimals: pool.baseToken.decimals,
    poolAddress: pool.address,
    dexName: pool.dexName,
    priceUsd: pool.basePriceUsd,
    liquidityUsd,
    volume1hUsd: pool.volumeUsd.h1,
    volume6hUsd: pool.volumeUsd.h6,
    volume24hUsd,
    volLiqRatio: liquidityUsd > 0 ? volume24hUsd / liquidityUsd : 0,
    priceChange1hPct: pool.priceChangePct.h1,
    priceChange6hPct: pool.priceChangePct.h6,
    priceChange24hPct: pool.priceChangePct.h24,
    fdvUsd: pool.fdvUsd,
    marketCapUsd: pool.marketCapUsd,
    fdvMcapRatio:
      pool.fdvUsd !== null && pool.marketCapUsd !== null && pool.marketCapUsd > 0
        ? pool.fdvUsd / pool.marketCapUsd
        : null,
    poolAgeHours: Number.isFinite(createdMs)
      ? Math.max(0, (nowMs - createdMs) / 3_600_000)
      : null,
    buys24h: tx24 ? tx24.buys : null,
    sells24h: tx24 ? tx24.sells : null,
    uniqueTraders24h: tx24 ? tx24.uniqueTraders : null,
  };
}

/**
 * Build the watchlist: one entry per base-token mint, keeping the
 * highest-liquidity pool per token, sorted by 24h volume desc.
 */
export function buildWatchlist(
  pools: Pool[],
  limit = 20,
  nowMs: number = Date.now(),
): TokenSignals[] {
  const bestByMint = new Map<string, Pool>();
  for (const pool of pools) {
    const mint = pool.baseToken.address;
    if (!mint || QUOTE_MINTS.has(mint)) continue;
    const prev = bestByMint.get(mint);
    if (!prev || pool.reserveUsd > prev.reserveUsd) bestByMint.set(mint, pool);
  }
  return [...bestByMint.values()]
    .map((p) => signalsFromPool(p, nowMs))
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
    .slice(0, limit);
}

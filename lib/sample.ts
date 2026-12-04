/**
 * SAMPLE DATA — clearly labeled fixtures used ONLY when no
 * COINGECKO_API_KEY is configured, so the app boots and the agent can
 * be explored offline. Every screen that renders this data shows a
 * "SAMPLE DATA" banner. Numbers here are illustrative, not market data.
 *
 * The fixtures are designed to exercise the full decision spread:
 * a deep/liquid token (low score → ACT candidate), a mid-cap mover
 * (moderate → WATCH), a fresh thin pool with a 1h spike (extreme →
 * ALERT), and a sell-pressured token (high → ALERT/WATCH).
 */

import type { Pool, TxnStats, Windowed } from "./types";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function win<T>(v: T): Windowed<T> {
  return { m5: v, m15: v, m30: v, h1: v, h6: v, h24: v };
}

function txns(buys: number, sells: number, traders: number): Windowed<TxnStats | null> {
  const t: TxnStats = {
    buys,
    sells,
    buyers: Math.round(buys * 0.8),
    sellers: Math.round(sells * 0.8),
    uniqueTraders: traders,
  };
  return win<TxnStats | null>(t);
}

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3_600_000).toISOString();
}

export const SAMPLE_POOLS: Pool[] = [
  {
    // Deep, established, mild momentum → low risk score.
    address: "Samp1ePoo1Address1111111111111111111111111",
    name: "JUP / USDC",
    dexId: "orca",
    dexName: "Orca",
    baseToken: {
      address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
      symbol: "JUP",
      name: "Jupiter",
      decimals: 6,
      imageUrl: null,
      coingeckoCoinId: "jupiter-exchange-solana",
    },
    quoteToken: {
      address: USDC_MINT,
      symbol: "USDC",
      name: "USD Coin",
      decimals: 6,
      imageUrl: null,
      coingeckoCoinId: "usd-coin",
    },
    basePriceUsd: 0.42,
    quotePriceUsd: 1,
    reserveUsd: 4_800_000,
    fdvUsd: 2_900_000_000,
    marketCapUsd: 1_400_000_000,
    volumeUsd: { m5: 2_100, m15: 6_400, m30: 13_000, h1: 26_000, h6: 150_000, h24: 610_000 },
    priceChangePct: { m5: 0.1, m15: 0.2, m30: 0.4, h1: 0.8, h6: 2.1, h24: 4.6 },
    txns: txns(3_900, 3_400, 5_200),
    createdAt: hoursAgo(24 * 400),
  },
  {
    // Mid liquidity, choppy → moderate score.
    address: "Samp1ePoo1Address2222222222222222222222222",
    name: "WIF / SOL",
    dexId: "raydium",
    dexName: "Raydium",
    baseToken: {
      address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
      symbol: "WIF",
      name: "dogwifhat",
      decimals: 6,
      imageUrl: null,
      coingeckoCoinId: "dogwifcoin",
    },
    quoteToken: {
      address: SOL_MINT,
      symbol: "SOL",
      name: "Wrapped SOL",
      decimals: 9,
      imageUrl: null,
      coingeckoCoinId: "wrapped-solana",
    },
    basePriceUsd: 0.78,
    quotePriceUsd: 63,
    reserveUsd: 180_000,
    fdvUsd: 780_000_000,
    marketCapUsd: 770_000_000,
    volumeUsd: { m5: 900, m15: 2_700, m30: 5_500, h1: 11_000, h6: 62_000, h24: 240_000 },
    priceChangePct: { m5: -0.4, m15: -0.9, m30: -1.8, h1: -3.2, h6: -7.5, h24: -11.2 },
    txns: txns(2_100, 2_600, 1_900),
    createdAt: hoursAgo(24 * 700),
  },
  {
    // Brand-new, thin, spiking → extreme score (ALERT).
    address: "Samp1ePoo1Address3333333333333333333333333",
    name: "MOONCAT / SOL",
    dexId: "pumpswap",
    dexName: "PumpSwap",
    baseToken: {
      address: "MoonCat1111111111111111111111111111111111111",
      symbol: "MOONCAT",
      name: "Moon Cat (sample)",
      decimals: 6,
      imageUrl: null,
      coingeckoCoinId: null,
    },
    quoteToken: {
      address: SOL_MINT,
      symbol: "SOL",
      name: "Wrapped SOL",
      decimals: 9,
      imageUrl: null,
      coingeckoCoinId: "wrapped-solana",
    },
    basePriceUsd: 0.000031,
    quotePriceUsd: 63,
    reserveUsd: 4_200,
    fdvUsd: 31_000,
    marketCapUsd: null,
    volumeUsd: { m5: 3_800, m15: 9_100, m30: 15_000, h1: 22_000, h6: 30_000, h24: 34_000 },
    priceChangePct: { m5: 41, m15: 96, m30: 180, h1: 240, h6: 310, h24: 310 },
    txns: txns(210, 64, 180),
    createdAt: hoursAgo(0.7),
  },
  {
    // Older but sell-pressured with FDV overhang → high score.
    address: "Samp1ePoo1Address4444444444444444444444444",
    name: "OLDGEM / USDC",
    dexId: "meteora-dlmm",
    dexName: "Meteora DLMM",
    baseToken: {
      address: "OldGem11111111111111111111111111111111111111",
      symbol: "OLDGEM",
      name: "Old Gem (sample)",
      decimals: 6,
      imageUrl: null,
      coingeckoCoinId: null,
    },
    quoteToken: {
      address: USDC_MINT,
      symbol: "USDC",
      name: "USD Coin",
      decimals: 6,
      imageUrl: null,
      coingeckoCoinId: "usd-coin",
    },
    basePriceUsd: 0.012,
    quotePriceUsd: 1,
    reserveUsd: 38_000,
    fdvUsd: 12_000_000,
    marketCapUsd: 1_500_000,
    volumeUsd: { m5: 300, m15: 900, m30: 1_800, h1: 3_600, h6: 19_000, h24: 71_000 },
    priceChangePct: { m5: -1.2, m15: -2.4, m30: -4.1, h1: -6.8, h6: -14.5, h24: -28.3 },
    txns: txns(420, 1_150, 640),
    createdAt: hoursAgo(24 * 90),
  },
];

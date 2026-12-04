import { test } from "node:test";
import assert from "node:assert/strict";
import { bandFor, scoreToken } from "../lib/scoring";
import type { TokenSignals } from "../lib/types";

/** A calm, deep, established token — the zero-risk baseline. */
function base(overrides: Partial<TokenSignals> = {}): TokenSignals {
  return {
    mint: "Mint1111111111111111111111111111111111111111",
    symbol: "TEST",
    name: "Test Token",
    decimals: 6,
    poolAddress: "Pool1111111111111111111111111111111111111111",
    dexName: "Orca",
    priceUsd: 1,
    liquidityUsd: 5_000_000,
    volume1hUsd: 10_000,
    volume6hUsd: 60_000,
    volume24hUsd: 240_000,
    volLiqRatio: 0.048,
    priceChange1hPct: 0.5,
    priceChange6hPct: 1.2,
    priceChange24hPct: 3.0,
    fdvUsd: 1_000_000_000,
    marketCapUsd: 900_000_000,
    fdvMcapRatio: 1.11,
    poolAgeHours: 24 * 365,
    buys24h: 5_000,
    sells24h: 4_800,
    uniqueTraders24h: 6_000,
    ...overrides,
  };
}

test("baseline deep/established token scores 0 (low)", () => {
  const r = scoreToken(base());
  assert.equal(r.score, 0);
  assert.equal(r.band, "low");
  assert.equal(r.factors.length, 0);
});

test("liquidity tiers: <$1K = +30, <$10K = +22, <$50K = +14, <$250K = +7", () => {
  assert.equal(scoreToken(base({ liquidityUsd: 500 })).score, 30);
  assert.equal(scoreToken(base({ liquidityUsd: 8_000 })).score, 22);
  assert.equal(scoreToken(base({ liquidityUsd: 30_000 })).score, 14);
  assert.equal(scoreToken(base({ liquidityUsd: 100_000 })).score, 7);
  const f = scoreToken(base({ liquidityUsd: 8_200 })).factors[0];
  assert.equal(f.id, "liquidity");
  assert.match(f.detail, /liquidity \$8\.2K \(< \$10K\)/);
});

test("volume/liquidity turnover tiers", () => {
  assert.equal(scoreToken(base({ volLiqRatio: 12 })).score, 20);
  assert.equal(scoreToken(base({ volLiqRatio: 6 })).score, 14);
  assert.equal(scoreToken(base({ volLiqRatio: 3 })).score, 8);
  assert.equal(scoreToken(base({ volLiqRatio: 1.5 })).score, 4);
  assert.equal(scoreToken(base({ volLiqRatio: 0.9 })).score, 0);
});

test("1h price spike tiers (both directions)", () => {
  assert.equal(scoreToken(base({ priceChange1hPct: 240 })).score, 18);
  assert.equal(scoreToken(base({ priceChange1hPct: -240 })).score, 18);
  assert.equal(scoreToken(base({ priceChange1hPct: 60 })).score, 12);
  assert.equal(scoreToken(base({ priceChange1hPct: 30 })).score, 7);
  assert.equal(scoreToken(base({ priceChange1hPct: 15 })).score, 3);
  assert.equal(scoreToken(base({ priceChange1hPct: 5 })).score, 0);
  const f = scoreToken(base({ priceChange1hPct: 240 })).factors[0];
  assert.match(f.detail, /price \+240% in 1h/);
});

test("24h price move tiers", () => {
  assert.equal(scoreToken(base({ priceChange24hPct: 250 })).score, 12);
  assert.equal(scoreToken(base({ priceChange24hPct: -150 })).score, 8);
  assert.equal(scoreToken(base({ priceChange24hPct: 80 })).score, 4);
});

test("pool age tiers", () => {
  assert.equal(scoreToken(base({ poolAgeHours: 0.5 })).score, 15);
  assert.equal(scoreToken(base({ poolAgeHours: 3 })).score, 10);
  assert.equal(scoreToken(base({ poolAgeHours: 12 })).score, 6);
  assert.equal(scoreToken(base({ poolAgeHours: 24 * 3 })).score, 2);
  assert.equal(scoreToken(base({ poolAgeHours: null })).score, 0);
});

test("FDV overhang tiers + missing market cap", () => {
  assert.equal(scoreToken(base({ fdvMcapRatio: 8 })).score, 10);
  assert.equal(scoreToken(base({ fdvMcapRatio: 3 })).score, 5);
  assert.equal(
    scoreToken(base({ fdvMcapRatio: null, marketCapUsd: null })).score,
    4,
  );
});

test("sell pressure tiers", () => {
  assert.equal(scoreToken(base({ buys24h: 100, sells24h: 310 })).score, 8);
  assert.equal(scoreToken(base({ buys24h: 100, sells24h: 150 })).score, 4);
  assert.equal(scoreToken(base({ buys24h: 100, sells24h: 90 })).score, 0);
});

test("thin trader base tiers", () => {
  assert.equal(scoreToken(base({ uniqueTraders24h: 6 })).score, 8);
  assert.equal(scoreToken(base({ uniqueTraders24h: 30 })).score, 4);
  assert.equal(scoreToken(base({ uniqueTraders24h: null })).score, 0);
});

test("extreme combo clamps at 100, band extreme, factors sorted desc", () => {
  const r = scoreToken(
    base({
      liquidityUsd: 4_200, // +22
      volLiqRatio: 8.1, // +14
      priceChange1hPct: 240, // +18
      priceChange24hPct: 310, // +12
      poolAgeHours: 0.7, // +15
      fdvMcapRatio: null,
      marketCapUsd: null, // +4
      uniqueTraders24h: 180, // +0
    }),
  );
  assert.equal(r.score, 85);
  assert.equal(r.band, "extreme");
  const points = r.factors.map((f) => f.points);
  assert.deepEqual(points, [...points].sort((a, b) => b - a));

  const maxed = scoreToken(
    base({
      liquidityUsd: 100,
      volLiqRatio: 50,
      priceChange1hPct: 900,
      priceChange24hPct: 900,
      poolAgeHours: 0.1,
      fdvMcapRatio: 20,
      buys24h: 1,
      sells24h: 100,
      uniqueTraders24h: 2,
    }),
  );
  assert.equal(maxed.score, 100); // 30+20+18+12+15+10+8+8 = 121 → clamped
});

test("band boundaries", () => {
  assert.equal(bandFor(0), "low");
  assert.equal(bandFor(24), "low");
  assert.equal(bandFor(25), "moderate");
  assert.equal(bandFor(49), "moderate");
  assert.equal(bandFor(50), "high");
  assert.equal(bandFor(74), "high");
  assert.equal(bandFor(75), "extreme");
  assert.equal(bandFor(100), "extreme");
});

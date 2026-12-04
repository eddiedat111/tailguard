/**
 * Risk scoring engine — deterministic, explainable, no external LLM.
 *
 * Score 0–100, higher = riskier. Each signal contributes weighted points
 * with a named, human-readable reason, so every score can be audited:
 * "liquidity $8.2K (< $10K) +22", "price +240% in 1h +18", …
 *
 * Bands: 0–24 low · 25–49 moderate · 50–74 high · 75–100 extreme.
 *
 * The weights encode long-tail realities: thin liquidity is the #1 way
 * to get trapped, a pool turning over many times its reserves in a day
 * is usually wash/manipulation, fresh pools have no track record, and a
 * large FDV/market-cap gap means unlock overhang.
 */

import type { RiskBand, RiskScore, ScoreFactor, TokenSignals } from "./types";
import { fmtUsd } from "./format";

export function bandFor(score: number): RiskBand {
  if (score >= 75) return "extreme";
  if (score >= 50) return "high";
  if (score >= 25) return "moderate";
  return "low";
}

function factor(
  id: string,
  label: string,
  points: number,
  detail: string,
): ScoreFactor {
  return { id, label, points, detail };
}

export function scoreToken(s: TokenSignals): RiskScore {
  const factors: ScoreFactor[] = [];

  // --- Liquidity (exit depth) ---------------------------------------------
  const liq = s.liquidityUsd;
  if (liq < 1_000) {
    factors.push(factor("liquidity", "Liquidity", 30, `liquidity ${fmtUsd(liq)} (< $1K)`));
  } else if (liq < 10_000) {
    factors.push(factor("liquidity", "Liquidity", 22, `liquidity ${fmtUsd(liq)} (< $10K)`));
  } else if (liq < 50_000) {
    factors.push(factor("liquidity", "Liquidity", 14, `liquidity ${fmtUsd(liq)} (< $50K)`));
  } else if (liq < 250_000) {
    factors.push(factor("liquidity", "Liquidity", 7, `liquidity ${fmtUsd(liq)} (< $250K)`));
  }

  // --- Volume / liquidity turnover ----------------------------------------
  const r = s.volLiqRatio;
  if (r > 10) {
    factors.push(factor("vol-liq", "Volume/liquidity", 20, `volume ${r.toFixed(1)}× liquidity in 24h`));
  } else if (r > 5) {
    factors.push(factor("vol-liq", "Volume/liquidity", 14, `volume ${r.toFixed(1)}× liquidity in 24h`));
  } else if (r > 2) {
    factors.push(factor("vol-liq", "Volume/liquidity", 8, `volume ${r.toFixed(1)}× liquidity in 24h`));
  } else if (r > 1) {
    factors.push(factor("vol-liq", "Volume/liquidity", 4, `volume ${r.toFixed(1)}× liquidity in 24h`));
  }

  // --- Price spike (1h) ----------------------------------------------------
  const c1 = s.priceChange1hPct;
  if (c1 !== null) {
    const a = Math.abs(c1);
    const dir = c1 >= 0 ? "+" : "";
    if (a > 100) {
      factors.push(factor("spike-1h", "1h price move", 18, `price ${dir}${c1.toFixed(0)}% in 1h`));
    } else if (a > 50) {
      factors.push(factor("spike-1h", "1h price move", 12, `price ${dir}${c1.toFixed(0)}% in 1h`));
    } else if (a > 25) {
      factors.push(factor("spike-1h", "1h price move", 7, `price ${dir}${c1.toFixed(0)}% in 1h`));
    } else if (a > 10) {
      factors.push(factor("spike-1h", "1h price move", 3, `price ${dir}${c1.toFixed(0)}% in 1h`));
    }
  }

  // --- Price move (24h) ----------------------------------------------------
  const c24 = s.priceChange24hPct;
  if (c24 !== null) {
    const a = Math.abs(c24);
    const dir = c24 >= 0 ? "+" : "";
    if (a > 200) {
      factors.push(factor("move-24h", "24h price move", 12, `price ${dir}${c24.toFixed(0)}% in 24h`));
    } else if (a > 100) {
      factors.push(factor("move-24h", "24h price move", 8, `price ${dir}${c24.toFixed(0)}% in 24h`));
    } else if (a > 50) {
      factors.push(factor("move-24h", "24h price move", 4, `price ${dir}${c24.toFixed(0)}% in 24h`));
    }
  }

  // --- Pool age -------------------------------------------------------------
  const age = s.poolAgeHours;
  if (age !== null) {
    if (age < 1) {
      factors.push(factor("pool-age", "Pool age", 15, `pool is ${Math.max(1, Math.round(age * 60))}m old`));
    } else if (age < 6) {
      factors.push(factor("pool-age", "Pool age", 10, `pool is ${age.toFixed(1)}h old`));
    } else if (age < 24) {
      factors.push(factor("pool-age", "Pool age", 6, `pool is ${age.toFixed(0)}h old`));
    } else if (age < 24 * 7) {
      factors.push(factor("pool-age", "Pool age", 2, `pool is ${(age / 24).toFixed(1)}d old`));
    }
  }

  // --- FDV / market-cap overhang -------------------------------------------
  if (s.fdvMcapRatio !== null) {
    if (s.fdvMcapRatio > 5) {
      factors.push(factor("fdv-mcap", "FDV overhang", 10, `FDV is ${s.fdvMcapRatio.toFixed(1)}× market cap`));
    } else if (s.fdvMcapRatio > 2) {
      factors.push(factor("fdv-mcap", "FDV overhang", 5, `FDV is ${s.fdvMcapRatio.toFixed(1)}× market cap`));
    }
  } else if (s.fdvUsd !== null && s.marketCapUsd === null) {
    factors.push(factor("fdv-mcap", "FDV overhang", 4, "no market cap reported (FDV only)"));
  }

  // --- Sell pressure ---------------------------------------------------------
  if (s.buys24h !== null && s.sells24h !== null && s.buys24h + s.sells24h > 0) {
    if (s.sells24h > s.buys24h * 2) {
      factors.push(factor("sell-pressure", "Sell pressure", 8, `sells outnumber buys ${(s.sells24h / Math.max(1, s.buys24h)).toFixed(1)}:1 (24h)`));
    } else if (s.sells24h > s.buys24h) {
      factors.push(factor("sell-pressure", "Sell pressure", 4, `sells outnumber buys (24h)`));
    }
  }

  // --- Thin trader base -------------------------------------------------------
  if (s.uniqueTraders24h !== null) {
    if (s.uniqueTraders24h < 10) {
      factors.push(factor("traders", "Trader base", 8, `only ${s.uniqueTraders24h} unique traders in 24h`));
    } else if (s.uniqueTraders24h < 50) {
      factors.push(factor("traders", "Trader base", 4, `only ${s.uniqueTraders24h} unique traders in 24h`));
    }
  }

  const raw = factors.reduce((sum, f) => sum + f.points, 0);
  const score = Math.max(0, Math.min(100, raw));
  factors.sort((a, b) => b.points - a.points);
  return { score, band: bandFor(score), factors };
}

/**
 * Jupiter quote client — READ-ONLY, mainnet, quote-only.
 *
 * Used to size the agent's paper positions realistically and to feed
 * the policy engine's slippage check (price impact). No swap is ever
 * built or signed from this; TailGuard's only signed transactions are
 * devnet attestations.
 */

import type { QuoteInfo } from "./types";

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const JUP_BASE = process.env.JUPITER_API_BASE ?? "https://lite-api.jup.ag/swap/v1";

interface JupiterQuote {
  outAmount?: string;
  priceImpactPct?: string;
  routePlan?: { swapInfo?: { label?: string } }[];
  error?: string;
}

/**
 * Quote a paper buy: `usdAmount` of USDC → token mint.
 * Returns a QuoteInfo with status ok / no-route / error.
 */
export async function quotePaperBuy(
  outputMint: string,
  outputDecimals: number | null,
  usdAmount: number,
  slippageBps = 100,
): Promise<QuoteInfo> {
  const inAmount = Math.round(usdAmount * 1e6); // USDC has 6 decimals
  const url =
    `${JUP_BASE}/quote?inputMint=${USDC_MINT}&outputMint=${outputMint}` +
    `&amount=${inAmount}&slippageBps=${slippageBps}`;
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as JupiterQuote;
    if (!res.ok || body.error || !body.outAmount) {
      return {
        status: "no-route",
        priceImpactPct: null,
        outAmountUi: null,
        routeLabel: null,
        note: "No Jupiter route for this token (quote-only check skipped).",
      };
    }
    const impact = Number(body.priceImpactPct ?? "0");
    const outUi =
      outputDecimals !== null
        ? Number(body.outAmount) / 10 ** outputDecimals
        : null;
    const labels = (body.routePlan ?? [])
      .map((r) => r.swapInfo?.label)
      .filter(Boolean)
      .join(" → ");
    return {
      status: "ok",
      priceImpactPct: Number.isFinite(impact) ? impact * 100 : null,
      outAmountUi: outUi,
      routeLabel: labels || null,
      note: "Mainnet Jupiter quote — paper sizing only, no swap executed.",
    };
  } catch (err) {
    return {
      status: "error",
      priceImpactPct: null,
      outAmountUi: null,
      routeLabel: null,
      note: `Jupiter quote failed: ${err instanceof Error ? err.message : "unknown error"}`,
    };
  }
}

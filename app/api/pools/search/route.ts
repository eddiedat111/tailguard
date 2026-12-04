import { NextRequest } from "next/server";
import { searchPools, hasApiKey } from "@/lib/coingecko";
import { SAMPLE_POOLS } from "@/lib/sample";
import { ok, fail } from "@/lib/api-helpers";
import type { Pool } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  if (!q) return ok<Pool[]>([], hasApiKey() ? "live" : "sample");
  if (!hasApiKey()) {
    const needle = q.toLowerCase();
    return ok<Pool[]>(
      SAMPLE_POOLS.filter(
        (p) =>
          p.name.toLowerCase().includes(needle) ||
          p.baseToken.symbol.toLowerCase().includes(needle),
      ),
      "sample",
    );
  }
  try {
    const pools = await searchPools(q);
    return ok<Pool[]>(pools, "live");
  } catch (err) {
    return fail<Pool[]>(err, []);
  }
}

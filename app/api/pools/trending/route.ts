import { NextRequest } from "next/server";
import { getTrendingPools, hasApiKey } from "@/lib/coingecko";
import { SAMPLE_POOLS } from "@/lib/sample";
import { ok, fail } from "@/lib/api-helpers";
import type { Pool } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const page = Number(req.nextUrl.searchParams.get("page") ?? "1") || 1;
  if (!hasApiKey()) return ok<Pool[]>(SAMPLE_POOLS, "sample");
  try {
    const pools = await getTrendingPools(page);
    return ok<Pool[]>(pools, "live");
  } catch (err) {
    return fail<Pool[]>(err, []);
  }
}

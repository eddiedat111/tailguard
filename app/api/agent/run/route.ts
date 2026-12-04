import { NextRequest, NextResponse } from "next/server";
import { runCycle } from "@/lib/agent";
import { hasApiKey } from "@/lib/coingecko";
import { loadPolicy } from "@/lib/store";
import { rollDay } from "@/lib/policy";
import { walletStatus } from "@/lib/solana";

export const dynamic = "force-dynamic";

/**
 * Run one agent cycle: scan → score → decide → policy-check → act.
 * Body: { execute?: boolean } — execute=false is a dry run (policy
 * checks + logging, no devnet tx).
 */
export async function POST(req: NextRequest) {
  let execute = true;
  try {
    const body = (await req.json()) as { execute?: boolean };
    if (typeof body.execute === "boolean") execute = body.execute;
  } catch {
    /* empty body = execute */
  }
  try {
    const result = await runCycle({ execute });
    const policyFile = loadPolicy();
    return NextResponse.json({
      source: result.source,
      hasApiKey: hasApiKey(),
      data: {
        ...result,
        policy: { config: policyFile.config, state: rollDay(policyFile.state, Date.now()) },
        wallet: await walletStatus(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        source: "live",
        hasApiKey: hasApiKey(),
        data: null,
        error: err instanceof Error ? err.message : "Agent cycle failed",
      },
      { status: 500 },
    );
  }
}

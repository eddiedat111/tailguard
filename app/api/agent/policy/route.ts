import { NextRequest, NextResponse } from "next/server";
import { sanitizePolicy, rollDay } from "@/lib/policy";
import { loadPolicy, savePolicy } from "@/lib/store";
import type { PolicyConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const file = loadPolicy();
  return NextResponse.json({
    data: { config: file.config, state: rollDay(file.state, Date.now()) },
  });
}

/** Update the policy config (validated + clamped). State is preserved. */
export async function POST(req: NextRequest) {
  let body: Partial<PolicyConfig>;
  try {
    body = (await req.json()) as Partial<PolicyConfig>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const file = loadPolicy();
  const config = sanitizePolicy({ ...file.config, ...body });
  const state = rollDay(file.state, Date.now());
  savePolicy({ config, state });
  return NextResponse.json({ data: { config, state } });
}

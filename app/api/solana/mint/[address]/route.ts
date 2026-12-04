import { NextRequest, NextResponse } from "next/server";
import { getMintInfo } from "@/lib/solana";
import { isSolanaAddress } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

/** Read-only mainnet mint inspection for the risk panel. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ address: string }> },
) {
  const { address } = await params;
  if (!isSolanaAddress(address)) {
    return NextResponse.json({ error: "Invalid Solana address" }, { status: 400 });
  }
  try {
    const info = await getMintInfo(address);
    return NextResponse.json({ data: info });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "RPC error" },
      { status: 502 },
    );
  }
}

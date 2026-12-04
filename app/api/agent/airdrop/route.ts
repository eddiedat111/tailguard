import { NextResponse } from "next/server";
import { requestAirdrop, walletStatus } from "@/lib/solana";

export const dynamic = "force-dynamic";

/** Request 1 devnet SOL for the agent wallet (demo helper). */
export async function POST() {
  try {
    const signature = await requestAirdrop(1);
    return NextResponse.json({ data: { signature, wallet: await walletStatus() } });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Airdrop failed (devnet faucet is often rate-limited): ${err.message.slice(0, 200)}`
            : "Airdrop failed",
        data: { wallet: await walletStatus() },
      },
      { status: 502 },
    );
  }
}

/**
 * Run one TailGuard agent cycle from the CLI (same code path as
 * POST /api/agent/run). Useful for seeding the decision log and for
 * cron-style operation.
 *
 * Usage:
 *   COINGECKO_API_KEY=... npm run agent:run            # execute (devnet txs)
 *   COINGECKO_API_KEY=... npm run agent:run -- --dry   # dry run, no txs
 */
import { runCycle } from "../lib/agent";
import { walletStatus } from "../lib/solana";

const dry = process.argv.includes("--dry");

const wallet = await walletStatus();
console.log(`Agent wallet: ${wallet.pubkey} (devnet balance: ${wallet.balanceSol ?? "n/a"} SOL)`);

const result = await runCycle({ execute: !dry });
console.log(
  `Source: ${result.source} · pools scanned: ${result.scannedPools} · watchlist: ${result.watchlist.length}`,
);
console.log(
  `Executed: ${result.executed} · Rejected by policy: ${result.rejected} · Alerts: ${result.alerts}`,
);
for (const e of result.entries) {
  const pol = e.policy ? ` bits=${e.policy.bits}` : "";
  const tx = e.txSignature ? ` tx=${e.txSignature}` : "";
  console.log(`- ${e.decision.padEnd(5)} ${e.symbol} score=${e.score} (${e.band}) status=${e.txStatus}${pol}${tx}`);
}

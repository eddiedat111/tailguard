/**
 * Generate the agent's devnet keypair into data/agent-keypair.json
 * (gitignored). Prints ONLY the public key. Refuses to overwrite an
 * existing keypair unless --force is passed.
 *
 * Usage: npm run agent:keygen [-- --force]
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

const dir = join(process.cwd(), "data");
const file = join(dir, "agent-keypair.json");
const force = process.argv.includes("--force");

if (existsSync(file) && !force) {
  console.error(`Keypair already exists at ${file} — pass --force to replace it.`);
  process.exit(1);
}

mkdirSync(dir, { recursive: true });
const kp = await Keypair.generate();
writeFileSync(
  file,
  JSON.stringify(
    {
      publicKey: kp.publicKey.toBase58(),
      secretKey: bs58.encode(kp.secretKey),
      cluster: "devnet",
      createdAt: new Date().toISOString(),
      note: "DEVNET ONLY. Never commit this file. Never fund with mainnet SOL.",
    },
    null,
    2,
  ) + "\n",
  { mode: 0o600 },
);

console.log("Agent devnet wallet created.");
console.log("Public key:", kp.publicKey.toBase58());
console.log("Secret key written to data/agent-keypair.json (gitignored, mode 600).");
console.log("Fund it via the dashboard airdrop button or: solana airdrop 1", kp.publicKey.toBase58(), "--url devnet");

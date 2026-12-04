/**
 * Solana integration for TailGuard.
 *
 * Two clusters, two jobs:
 *  - Mainnet-beta (read-only): SPL mint parsing for the risk panel
 *    (mint/freeze authority, decimals, supply) — same approach as
 *    PoolScope.
 *  - Devnet (agent wallet): the agent signs a Memo attestation
 *    transaction for every executed ACT decision. Devnet SOL has no
 *    value; the tx is a tamper-evident, timestamped record that the
 *    agent acted under policy. NO mainnet funds are ever touched.
 *
 * Agent keypair resolution order:
 *  1. AGENT_SECRET_KEY env (JSON byte array or base58)
 *  2. data/agent-keypair.json (gitignored, created by `npm run agent:keygen`)
 *  3. Ephemeral in-memory keypair (warning — balance resets each boot)
 *
 * The secret key is never logged, returned by any API, or committed.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import bs58 from "bs58";
import type { WalletStatus } from "./types";

const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

const KNOWN_PROGRAMS: Record<string, string> = {
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM v4",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium CLMM",
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca Whirlpools",
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora DLMM",
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: "Meteora Pools",
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap",
  [TOKEN_PROGRAM_ID]: "SPL Token",
  [TOKEN_2022_PROGRAM_ID]: "Token-2022",
};

let mainnetConn: Connection | null = null;
let devnetConn: Connection | null = null;

function mainnetRpc(): Connection {
  if (!mainnetConn) {
    const url = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
    mainnetConn = new Connection(url, "confirmed");
  }
  return mainnetConn;
}

function devnetRpc(): Connection {
  if (!devnetConn) {
    const url = process.env.SOLANA_DEVNET_RPC_URL ?? "https://api.devnet.solana.com";
    devnetConn = new Connection(url, "confirmed");
  }
  return devnetConn;
}

// ---------------------------------------------------------------------------
// Mainnet mint reads (risk panel)
// ---------------------------------------------------------------------------

export interface MintInfo {
  address: string;
  decimals: number;
  supplyRaw: string;
  supplyUi: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  programId: string;
  programName: string;
  isToken2022: boolean;
}

export async function getMintInfo(address: string): Promise<MintInfo> {
  const pubkey = new PublicKey(address);
  const info = await mainnetRpc().getAccountInfo(pubkey);
  if (!info) throw new Error(`Mint account not found: ${address}`);
  const data = info.data;
  if (data.length < 82) {
    throw new Error(`Account ${address} is not an SPL mint (data too short)`);
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const mintAuthOption = view.getUint32(0, true);
  const freezeAuthOption = view.getUint32(46, true);
  const supplyRaw = view.getBigUint64(36, true);
  const decimals = view.getUint8(44);
  const programId = info.owner.toBase58();

  return {
    address,
    decimals,
    supplyRaw: supplyRaw.toString(),
    supplyUi: Number(supplyRaw) / 10 ** decimals,
    mintAuthority:
      mintAuthOption === 1 ? new PublicKey(data.subarray(4, 36)).toBase58() : null,
    freezeAuthority:
      freezeAuthOption === 1 ? new PublicKey(data.subarray(50, 82)).toBase58() : null,
    programId,
    programName: KNOWN_PROGRAMS[programId] ?? programId,
    isToken2022: programId === TOKEN_2022_PROGRAM_ID,
  };
}

// ---------------------------------------------------------------------------
// Agent wallet (devnet)
// ---------------------------------------------------------------------------

let cachedKeypair: Promise<Keypair> | null = null;
let keypairSource: "env" | "file" | "ephemeral" = "ephemeral";

async function parseSecret(raw: string): Promise<Keypair> {
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(trimmed) as number[]));
  }
  return Keypair.fromSecretKey(bs58.decode(trimmed));
}

/**
 * Load (once) the agent keypair. web3.js v3 made Keypair factories
 * async, hence the Promise cache.
 */
export function agentKeypair(): Promise<Keypair> {
  if (cachedKeypair) return cachedKeypair;
  cachedKeypair = (async () => {
    const envSecret = process.env.AGENT_SECRET_KEY;
    if (envSecret) {
      keypairSource = "env";
      return parseSecret(envSecret);
    }

    const filePath = join(process.cwd(), "data", "agent-keypair.json");
    if (existsSync(filePath)) {
      try {
        const raw = JSON.parse(readFileSync(filePath, "utf8")) as { secretKey?: string };
        if (raw.secretKey) {
          keypairSource = "file";
          return parseSecret(raw.secretKey);
        }
      } catch {
        /* fall through to ephemeral */
      }
    }

    keypairSource = "ephemeral";
    return Keypair.generate();
  })();
  return cachedKeypair;
}

export async function walletStatus(): Promise<WalletStatus> {
  const kp = await agentKeypair();
  const pubkey = kp.publicKey.toBase58();
  let balanceSol: number | null = null;
  try {
    const lamports = await devnetRpc().getBalance(kp.publicKey);
    balanceSol = Number(lamports) / 1e9;
  } catch {
    balanceSol = null;
  }
  return {
    pubkey,
    cluster: "devnet",
    balanceSol,
    solscanUrl: `https://solscan.io/account/${pubkey}?cluster=devnet`,
    funded: (balanceSol ?? 0) > 0.001,
  };
}

export async function walletKeySource(): Promise<string> {
  await agentKeypair();
  return keypairSource;
}

/** Request a devnet airdrop. Returns signature or throws with RPC message. */
export async function requestAirdrop(sol = 1): Promise<string> {
  const kp = await agentKeypair();
  // The public devnet RPC disabled airdrops (410 Gone); fall back to a
  // public demo endpoint that still serves them. Manual fallback for
  // users: https://faucet.solana.com
  const candidates = [
    process.env.SOLANA_DEVNET_RPC_URL ?? "https://api.devnet.solana.com",
    "https://solana-devnet.g.alchemy.com/v2/demo",
  ];
  let lastErr: unknown = null;
  for (const url of candidates) {
    try {
      const conn = new Connection(url, "confirmed");
      const sig = await conn.requestAirdrop(kp.publicKey, Math.round(sol * 1e9));
      const bh = await conn.getLatestBlockhash();
      await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
      return sig;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Airdrop failed on all endpoints");
}

/** sha256 hex of a canonical string — the decision hash put on-chain. */
export function decisionHash(canonical: string): string {
  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Sign + send the devnet attestation: a 1-lamport self-transfer plus a
 * Memo instruction carrying `memo` (decision hash + short summary).
 * Returns the tx signature. Throws on RPC failure (caller logs it).
 */
export async function sendAttestation(memo: string): Promise<string> {
  const kp = await agentKeypair();
  const conn = devnetRpc();
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: kp.publicKey,
      toPubkey: kp.publicKey,
      lamports: 1,
    }),
    new TransactionInstruction({
      keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }],
      programId: new PublicKey(MEMO_PROGRAM_ID),
      data: Buffer.from(memo.slice(0, 480), "utf8"),
    }),
  );
  const sig = await conn.sendTransaction(tx, [kp]);
  const bh = await conn.getLatestBlockhash();
  await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
  return sig;
}

export function solscanTxUrl(sig: string): string {
  return `https://solscan.io/tx/${sig}?cluster=devnet`;
}

export function solscanTokenUrl(mint: string): string {
  return `https://solscan.io/token/${mint}`;
}

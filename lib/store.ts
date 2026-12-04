/**
 * Local persistence for the agent.
 *
 * - Decision log: append-only JSONL at data/decisions.jsonl (gitignored
 *   runtime file). A committed seed (data/decisions.seed.jsonl, from a
 *   real smoke run) is copied in on first boot so judges see a real log
 *   immediately; their own runs append after it.
 * - Policy config + state: data/policy.json (gitignored).
 *
 * All writes are synchronous and serialized in-process — fine for a
 * single-instance demo server.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_POLICY, freshState, sanitizePolicy } from "./policy";
import type { DecisionEntry, PolicyConfig, PolicyState } from "./types";

const DATA_DIR = join(process.cwd(), "data");
const LOG_PATH = join(DATA_DIR, "decisions.jsonl");
const SEED_PATH = join(DATA_DIR, "decisions.seed.jsonl");
const POLICY_PATH = join(DATA_DIR, "policy.json");

function ensureDataDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(LOG_PATH) && existsSync(SEED_PATH)) {
    copyFileSync(SEED_PATH, LOG_PATH);
  }
}

// ---------------------------------------------------------------------------
// Decision log
// ---------------------------------------------------------------------------

export function appendDecision(entry: DecisionEntry): void {
  ensureDataDir();
  appendFileSync(LOG_PATH, JSON.stringify(entry) + "\n", "utf8");
}

export function readDecisions(limit = 100): DecisionEntry[] {
  ensureDataDir();
  if (!existsSync(LOG_PATH)) return [];
  const lines = readFileSync(LOG_PATH, "utf8").trim().split("\n").filter(Boolean);
  const entries: DecisionEntry[] = [];
  for (const line of lines) {
    try {
      entries.push(JSON.parse(line) as DecisionEntry);
    } catch {
      /* skip corrupt line */
    }
  }
  return entries.slice(-limit).reverse();
}

export function countDecisions(): number {
  ensureDataDir();
  if (!existsSync(LOG_PATH)) return 0;
  return readFileSync(LOG_PATH, "utf8").trim().split("\n").filter(Boolean).length;
}

// ---------------------------------------------------------------------------
// Policy config + state
// ---------------------------------------------------------------------------

interface PolicyFile {
  config: PolicyConfig;
  state: PolicyState;
}

export function loadPolicy(): PolicyFile {
  ensureDataDir();
  if (!existsSync(POLICY_PATH)) {
    return { config: DEFAULT_POLICY, state: freshState() };
  }
  try {
    const raw = JSON.parse(readFileSync(POLICY_PATH, "utf8")) as Partial<PolicyFile>;
    return {
      config: sanitizePolicy(raw.config ?? {}),
      state: { ...freshState(), ...(raw.state ?? {}) },
    };
  } catch {
    return { config: DEFAULT_POLICY, state: freshState() };
  }
}

export function savePolicy(file: PolicyFile): void {
  ensureDataDir();
  writeFileSync(POLICY_PATH, JSON.stringify(file, null, 2) + "\n", "utf8");
}

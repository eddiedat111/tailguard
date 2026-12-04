/**
 * Policy engine — the guardrail that makes TailGuard "policy-guarded".
 *
 * Modeled on AgentGuard's on-chain PolicyEngine: a proposed agent action
 * is checked against per-action cap, daily cap, cooldown, allow/deny
 * lists, a maximum risk score, and a slippage bound. check() returns a
 * diagnostic bitmask (see PolicyBit) plus human-readable reasons.
 * Rejected actions are logged, never executed — the agent cannot
 * overspend, act too often, or touch a token the operator banned.
 *
 * Pure functions only: state transitions are explicit so the engine is
 * fully unit-testable.
 */

import {
  PolicyBit,
  type PolicyConfig,
  type PolicyResult,
  type PolicyState,
} from "./types";

export const DEFAULT_POLICY: PolicyConfig = {
  perActionCapUsd: 250,
  dailyCapUsd: 1000,
  cooldownSeconds: 300,
  maxRiskScore: 35,
  maxSlippagePct: 3,
  positionUsd: 100,
  allowlistEnabled: false,
  allowlist: [],
  denylist: [],
};

export function freshState(nowMs: number = Date.now()): PolicyState {
  return {
    dayKey: dayKey(nowMs),
    spentTodayUsd: 0,
    lastActionAt: null,
    actionsToday: 0,
  };
}

export function dayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Roll the daily window forward if the UTC day changed. */
export function rollDay(state: PolicyState, nowMs: number): PolicyState {
  const today = dayKey(nowMs);
  if (state.dayKey === today) return state;
  return {
    dayKey: today,
    spentTodayUsd: 0,
    lastActionAt: state.lastActionAt,
    actionsToday: 0,
  };
}

export interface ActionProposal {
  mint: string;
  symbol: string;
  /** Paper position size in USD. */
  amountUsd: number;
  /** Risk score of the token (0–100). */
  riskScore: number;
  /** Jupiter price impact % when a quote exists, else null. */
  priceImpactPct: number | null;
}

/** Check a proposed action. Never mutates state. */
export function checkAction(
  config: PolicyConfig,
  stateIn: PolicyState,
  action: ActionProposal,
  nowMs: number = Date.now(),
): PolicyResult {
  const state = rollDay(stateIn, nowMs);
  let bits = 0;
  const reasons: string[] = [];

  if (action.amountUsd > config.perActionCapUsd) {
    bits |= PolicyBit.PER_ACTION_CAP;
    reasons.push(
      `amount $${action.amountUsd} exceeds per-action cap $${config.perActionCapUsd}`,
    );
  }
  if (state.spentTodayUsd + action.amountUsd > config.dailyCapUsd) {
    bits |= PolicyBit.DAILY_CAP;
    reasons.push(
      `daily spend $${state.spentTodayUsd} + $${action.amountUsd} exceeds daily cap $${config.dailyCapUsd}`,
    );
  }
  if (
    state.lastActionAt !== null &&
    nowMs - state.lastActionAt < config.cooldownSeconds * 1000
  ) {
    const waitS = Math.ceil(
      (config.cooldownSeconds * 1000 - (nowMs - state.lastActionAt)) / 1000,
    );
    bits |= PolicyBit.COOLDOWN;
    reasons.push(`cooldown active — ${waitS}s remaining`);
  }
  if (config.allowlistEnabled && !config.allowlist.includes(action.mint)) {
    bits |= PolicyBit.NOT_ALLOWLISTED;
    reasons.push(`mint ${action.symbol} is not on the allowlist`);
  }
  if (config.denylist.includes(action.mint)) {
    bits |= PolicyBit.DENYLISTED;
    reasons.push(`mint ${action.symbol} is on the denylist`);
  }
  if (action.riskScore > config.maxRiskScore) {
    bits |= PolicyBit.RISK_TOO_HIGH;
    reasons.push(
      `risk score ${action.riskScore} exceeds max ${config.maxRiskScore}`,
    );
  }
  if (
    action.priceImpactPct !== null &&
    action.priceImpactPct > config.maxSlippagePct
  ) {
    bits |= PolicyBit.SLIPPAGE_TOO_HIGH;
    reasons.push(
      `price impact ${action.priceImpactPct.toFixed(2)}% exceeds max slippage ${config.maxSlippagePct}%`,
    );
  }

  return { allowed: bits === 0, bits, reasons };
}

/** Apply an executed action to the state (call only when allowed + executed). */
export function recordAction(
  stateIn: PolicyState,
  amountUsd: number,
  nowMs: number = Date.now(),
): PolicyState {
  const state = rollDay(stateIn, nowMs);
  return {
    dayKey: state.dayKey,
    spentTodayUsd: state.spentTodayUsd + amountUsd,
    lastActionAt: nowMs,
    actionsToday: state.actionsToday + 1,
  };
}

/** Decode a bitmask into flag names for display. */
export function decodeBits(bits: number): string[] {
  const names: string[] = [];
  if (bits & PolicyBit.PER_ACTION_CAP) names.push("PER_ACTION_CAP");
  if (bits & PolicyBit.DAILY_CAP) names.push("DAILY_CAP");
  if (bits & PolicyBit.COOLDOWN) names.push("COOLDOWN");
  if (bits & PolicyBit.NOT_ALLOWLISTED) names.push("NOT_ALLOWLISTED");
  if (bits & PolicyBit.DENYLISTED) names.push("DENYLISTED");
  if (bits & PolicyBit.RISK_TOO_HIGH) names.push("RISK_TOO_HIGH");
  if (bits & PolicyBit.SLIPPAGE_TOO_HIGH) names.push("SLIPPAGE_TOO_HIGH");
  return names;
}

/** Validate + sanitize a policy config coming from the API. */
export function sanitizePolicy(input: Partial<PolicyConfig>): PolicyConfig {
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  const mints = (v: unknown): string[] =>
    Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string" && x.length >= 32 && x.length <= 44)
      : [];
  return {
    perActionCapUsd: num(input.perActionCapUsd, DEFAULT_POLICY.perActionCapUsd, 1, 1_000_000),
    dailyCapUsd: num(input.dailyCapUsd, DEFAULT_POLICY.dailyCapUsd, 1, 10_000_000),
    cooldownSeconds: num(input.cooldownSeconds, DEFAULT_POLICY.cooldownSeconds, 0, 86_400),
    maxRiskScore: num(input.maxRiskScore, DEFAULT_POLICY.maxRiskScore, 0, 100),
    maxSlippagePct: num(input.maxSlippagePct, DEFAULT_POLICY.maxSlippagePct, 0.01, 50),
    positionUsd: num(input.positionUsd, DEFAULT_POLICY.positionUsd, 1, 1_000_000),
    allowlistEnabled: Boolean(input.allowlistEnabled),
    allowlist: mints(input.allowlist),
    denylist: mints(input.denylist),
  };
}

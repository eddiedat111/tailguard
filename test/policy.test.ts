import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkAction,
  decodeBits,
  freshState,
  recordAction,
  rollDay,
  sanitizePolicy,
  DEFAULT_POLICY,
} from "../lib/policy";
import { PolicyBit, type PolicyConfig, type PolicyState } from "../lib/types";

const NOW = Date.parse("2026-12-05T12:00:00Z");
const MINT = "Mint1111111111111111111111111111111111111111";

function action(overrides: Partial<Parameters<typeof checkAction>[2]> = {}) {
  return {
    mint: MINT,
    symbol: "TEST",
    amountUsd: 100,
    riskScore: 10,
    priceImpactPct: 0.5,
    ...overrides,
  };
}

function config(overrides: Partial<PolicyConfig> = {}): PolicyConfig {
  return { ...DEFAULT_POLICY, ...overrides };
}

function state(overrides: Partial<PolicyState> = {}): PolicyState {
  return { ...freshState(NOW), ...overrides };
}

test("clean action is allowed with bits=0", () => {
  const r = checkAction(config(), state(), action(), NOW);
  assert.equal(r.allowed, true);
  assert.equal(r.bits, 0);
  assert.deepEqual(r.reasons, []);
});

test("per-action cap → bit 1", () => {
  const r = checkAction(config(), state(), action({ amountUsd: 251 }), NOW);
  assert.equal(r.allowed, false);
  assert.equal(r.bits, PolicyBit.PER_ACTION_CAP);
  assert.match(r.reasons[0], /per-action cap/);
});

test("daily cap counts prior spend → bit 2", () => {
  const r = checkAction(
    config(),
    state({ spentTodayUsd: 950 }),
    action({ amountUsd: 100 }),
    NOW,
  );
  assert.equal(r.bits, PolicyBit.DAILY_CAP);
  // Exactly at the cap is allowed.
  const ok = checkAction(
    config(),
    state({ spentTodayUsd: 900 }),
    action({ amountUsd: 100 }),
    NOW,
  );
  assert.equal(ok.allowed, true);
});

test("cooldown → bit 4, expires after cooldownSeconds", () => {
  const s = state({ lastActionAt: NOW - 60_000 }); // 60s ago, cooldown 300s
  const r = checkAction(config(), s, action(), NOW);
  assert.equal(r.bits, PolicyBit.COOLDOWN);
  assert.match(r.reasons[0], /240s remaining/);
  const later = checkAction(config(), s, action(), NOW + 241_000);
  assert.equal(later.allowed, true);
});

test("allowlist enabled → bit 8 for unlisted mint, allowed when listed", () => {
  const cfg = config({ allowlistEnabled: true, allowlist: [] });
  assert.equal(checkAction(cfg, state(), action(), NOW).bits, PolicyBit.NOT_ALLOWLISTED);
  const cfg2 = config({ allowlistEnabled: true, allowlist: [MINT] });
  assert.equal(checkAction(cfg2, state(), action(), NOW).allowed, true);
});

test("denylist → bit 16", () => {
  const r = checkAction(config({ denylist: [MINT] }), state(), action(), NOW);
  assert.equal(r.bits, PolicyBit.DENYLISTED);
});

test("risk score above max → bit 32", () => {
  const r = checkAction(config(), state(), action({ riskScore: 36 }), NOW);
  assert.equal(r.bits, PolicyBit.RISK_TOO_HIGH);
  assert.equal(checkAction(config(), state(), action({ riskScore: 35 }), NOW).allowed, true);
});

test("slippage above max → bit 64; null impact skips the check", () => {
  const r = checkAction(config(), state(), action({ priceImpactPct: 3.5 }), NOW);
  assert.equal(r.bits, PolicyBit.SLIPPAGE_TOO_HIGH);
  assert.equal(
    checkAction(config(), state(), action({ priceImpactPct: null }), NOW).allowed,
    true,
  );
});

test("multiple violations combine bits and reasons", () => {
  const r = checkAction(
    config({ denylist: [MINT] }),
    state({ spentTodayUsd: 999, lastActionAt: NOW - 1_000 }),
    action({ amountUsd: 500, riskScore: 90, priceImpactPct: 9 }),
    NOW,
  );
  assert.equal(r.allowed, false);
  assert.equal(
    r.bits,
    PolicyBit.PER_ACTION_CAP |
      PolicyBit.DAILY_CAP |
      PolicyBit.COOLDOWN |
      PolicyBit.DENYLISTED |
      PolicyBit.RISK_TOO_HIGH |
      PolicyBit.SLIPPAGE_TOO_HIGH,
  );
  assert.equal(r.reasons.length, 6);
  assert.deepEqual(decodeBits(r.bits), [
    "PER_ACTION_CAP",
    "DAILY_CAP",
    "COOLDOWN",
    "DENYLISTED",
    "RISK_TOO_HIGH",
    "SLIPPAGE_TOO_HIGH",
  ]);
});

test("recordAction accumulates spend and stamps lastActionAt", () => {
  let s = state();
  s = recordAction(s, 100, NOW);
  assert.equal(s.spentTodayUsd, 100);
  assert.equal(s.actionsToday, 1);
  assert.equal(s.lastActionAt, NOW);
  s = recordAction(s, 250, NOW + 10_000);
  assert.equal(s.spentTodayUsd, 350);
  assert.equal(s.actionsToday, 2);
});

test("rollDay resets daily spend but keeps lastActionAt", () => {
  const s = state({ spentTodayUsd: 800, actionsToday: 5, lastActionAt: NOW - 1000 });
  const nextDay = NOW + 24 * 3600 * 1000;
  const rolled = rollDay(s, nextDay);
  assert.equal(rolled.spentTodayUsd, 0);
  assert.equal(rolled.actionsToday, 0);
  assert.equal(rolled.lastActionAt, NOW - 1000);
  assert.equal(rolled.dayKey, "2026-12-06");
  // Same day = untouched.
  assert.equal(rollDay(s, NOW), s);
});

test("sanitizePolicy clamps out-of-range values and filters mints", () => {
  const c = sanitizePolicy({
    perActionCapUsd: -5,
    maxRiskScore: 999,
    cooldownSeconds: Number.NaN,
    allowlist: [MINT, "short", 42 as unknown as string],
    denylist: "nope" as unknown as string[],
  });
  assert.equal(c.perActionCapUsd, 1);
  assert.equal(c.maxRiskScore, 100);
  assert.equal(c.cooldownSeconds, DEFAULT_POLICY.cooldownSeconds);
  assert.deepEqual(c.allowlist, [MINT]);
  assert.deepEqual(c.denylist, []);
});

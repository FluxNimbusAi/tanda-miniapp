// Golden lane (node:test): "Ping unfunded seat" eligibility matrix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canPingSeat, PING_COOLDOWN_MS } from "../pingSeat.ts";

const NOW = 1_765_000_000_000;
const seat = { seatFunded: false, isSelf: false, viewerIsMember: true, lastPingMs: null as number | null };

test("live bill + unfunded seat + member = one tap allowed", () => {
  const v = canPingSeat({ state: "live", ...seat, nowMs: NOW });
  assert.equal(v.allowed, true);
  assert.equal(v.reason, "Ping unfunded seat");
});

test("settled / refunded / expired bills never ping into a void", () => {
  for (const state of ["settled", "refunded", "expired"] as const) {
    const v = canPingSeat({ state, ...seat, nowMs: NOW });
    assert.equal(v.allowed, false, state);
  }
});

test("unknown oracle state renders nothing (no false affordance)", () => {
  const v = canPingSeat({ state: "unknown", ...seat, nowMs: NOW });
  assert.equal(v.allowed, false);
  assert.match(v.reason, /Loading/);
});

test("self-ping and already-funded seats are noise, not features", () => {
  assert.equal(canPingSeat({ state: "live", ...seat, isSelf: true, nowMs: NOW }).allowed, false);
  assert.equal(canPingSeat({ state: "live", ...seat, seatFunded: true, nowMs: NOW }).allowed, false);
});

test("cooldown: second nudge inside 10 min is refused with minutes left", () => {
  const v = canPingSeat({ state: "live", ...seat, lastPingMs: NOW - 4 * 60_000, nowMs: NOW });
  assert.equal(v.allowed, false);
  assert.equal(v.cooldownLeftMs, PING_COOLDOWN_MS - 4 * 60_000);
  assert.match(v.reason, /6 min/);
});

test("non-members can't nudge someone else's bill", () => {
  const v = canPingSeat({ state: "live", ...seat, viewerIsMember: false, nowMs: NOW });
  assert.equal(v.allowed, false);
});

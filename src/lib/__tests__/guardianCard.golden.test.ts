// Golden lane (node:test): Guardian Vision witness-card derivation.
// The card is a pure function of chain state; refusal paths are the feature.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveWitnessCard } from "../guardianCard.ts";

const W_USDC = "0xa0b86991c6218b36c3d19d4a2e9ae04000000001";
const W_COP = "0xa0b86991c6218b36c3d19d4a2e9ae04000000002";
const sym = (a: string) => (a === W_USDC ? "USDC" : a === W_COP ? "wCOP" : undefined);
const NOW = 1_765_000_000;
const base = {
  billId: "0xdeadbeefcafe1234", intentHash: "0xabc123def456", payers: 4, mOfN: 4,
  shareMinor: 2400, asset: W_USDC, windowEndSec: NOW + 72 * 3600, cadenceEpochDays: 0,
};

test("clean bill + matching permit2 = four plain-English lines, no block", () => {
  const c = deriveWitnessCard(base, { token: W_USDC, amountMinor: 2400, spender: "router" }, NOW, sym);
  assert.equal(c.block, null);
  assert.match(c.what, /Fund 24\.00 USDC/);
  assert.match(c.window, /fully refundable until/);
  assert.match(c.scope, /4 of 4/);
  assert.match(c.guard, /not from anything anyone typed/);
});

test("no chain facts = refuse, never render a signature prompt", () => {
  const c = deriveWitnessCard(null, null, NOW, sym);
  assert.ok(c.block);
});

test("asset mix-up (wCOP ≠ wCO) = refuse", () => {
  const c = deriveWitnessCard(base, { token: W_COP, amountMinor: 2400, spender: "router" }, NOW, sym);
  assert.match(c.block ?? "", /DIFFERENT token/);
});

test("over-ask beyond exact share = refuse", () => {
  const c = deriveWitnessCard(base, { token: W_USDC, amountMinor: 5000, spender: "router" }, NOW, sym);
  assert.match(c.block ?? "", /MORE than your exact share/);
});

test("unidentifiable token symbol = refuse (no mystery-asset signing)", () => {
  const c = deriveWitnessCard({ ...base, asset: "0xunknown" }, { token: "0xunknown", amountMinor: 2400 }, NOW, sym);
  assert.match(c.block ?? "", /cannot identify/);
});

test("missing self-rescue window = refuse (I-3 must be visible)", () => {
  // spread+undefined == the absent-field case: deriveWitnessCard gates on
  // falsy windowEndSec (I-3), and this keeps the golden lint-clean — no
  // destructure-omit needed, no suppression site.
  const noWin = { ...base, windowEndSec: undefined };
  const c = deriveWitnessCard(noWin, { token: W_USDC, amountMinor: 2400 }, NOW, sym);
  assert.match(c.block ?? "", /window/i);
});

test("exact-equal permit2 amount is allowed (once, exact, per I-2)", () => {
  const c = deriveWitnessCard(base, { token: W_USDC, amountMinor: "2400", spender: "router" }, NOW, sym);
  assert.equal(c.block, null);
});

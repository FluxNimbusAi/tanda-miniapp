// Golden lane (node:test): Guardian Vision witness-card derivation.
// The card is a pure function of chain state; refusal paths are the feature.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveWitnessCard } from "../guardianCard.ts";

const W_USDC = "0xa0b86991c6218b36c3d19d4a2e9ae04000000001";
const W_WLD = "0x2cfc85d8e48f8eab294be644d9e25c3030863003";
const W_COP = "0xa0b86991c6218b36c3d19d4a2e9ae04000000002";
const sym = (a: string) =>
  a === W_USDC ? "USDC" : a === W_WLD ? "WLD" : a === W_COP ? "wCOP" : undefined;
const NOW = 1_765_000_000;
const base = {
  billId: "0xdeadbeefcafe1234", intentHash: "0xabc123def456", payers: 4, mOfN: 4,
  shareMinor: 24_000_000, asset: W_USDC, windowEndSec: NOW + 72 * 3600, cadenceEpochDays: 0,
};

test("clean bill + matching permit2 = four plain-English lines, no block", () => {
  const c = deriveWitnessCard(base, { token: W_USDC, amountMinor: 24_000_000, spender: "router" }, NOW, sym);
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
  const c = deriveWitnessCard(base, { token: W_COP, amountMinor: 24_000_000, spender: "router" }, NOW, sym);
  assert.match(c.block ?? "", /DIFFERENT token/);
});

test("over-ask beyond exact share = refuse", () => {
  const c = deriveWitnessCard(base, { token: W_USDC, amountMinor: 50_000_000, spender: "router" }, NOW, sym);
  assert.match(c.block ?? "", /MORE than your exact share/);
});

test("unidentifiable token symbol = refuse (no mystery-asset signing)", () => {
  const c = deriveWitnessCard({ ...base, asset: "0xunknown" }, { token: "0xunknown", amountMinor: 24_000_000 }, NOW, sym);
  assert.match(c.block ?? "", /cannot identify/);
});

test("missing self-rescue window = refuse (I-3 must be visible)", () => {
  // spread+undefined == the absent-field case: deriveWitnessCard gates on
  // falsy windowEndSec (I-3), and this keeps the golden lint-clean — no
  // destructure-omit needed, no suppression site.
  const noWin = { ...base, windowEndSec: undefined };
  const c = deriveWitnessCard(noWin, { token: W_USDC, amountMinor: 24_000_000 }, NOW, sym);
  assert.match(c.block ?? "", /window/i);
});

test("exact-equal permit2 amount is allowed (once, exact, per I-2)", () => {
  const c = deriveWitnessCard(base, { token: W_USDC, amountMinor: "24000000", spender: "router" }, NOW, sym);
  assert.equal(c.block, null);
});

test("18-decimal WLD BigInt wei amounts format accurately without precision loss", () => {
  const c = deriveWitnessCard(
    { ...base, asset: W_WLD, shareMinor: "2500000000000000000", decimals: 18 },
    { token: W_WLD, amountMinor: "2500000000000000000", spender: "router" },
    NOW,
    sym,
  );
  assert.equal(c.block, null);
  assert.match(c.what, /Fund 2\.50 WLD/);
  assert.equal(c.eip712?.amountCeiling, "2.50");
  const over = deriveWitnessCard(
    { ...base, asset: W_WLD, shareMinor: "2500000000000000000", decimals: 18 },
    { token: W_WLD, amountMinor: "2500000000000000001", spender: "router" },
    NOW,
    sym,
  );
  assert.match(over.block ?? "", /MORE than your exact share/);
});

test("known World Chain WLD lowercase address resolves 18 decimals even when ev.decimals is omitted", () => {
  const c = deriveWitnessCard(
    { ...base, asset: W_WLD, shareMinor: "2500000000000000000" },
    { token: W_WLD, amountMinor: "2500000000000000000", spender: "router" },
    NOW,
    sym,
  );
  assert.equal(c.block, null);
  assert.match(c.what, /Fund 2\.50 WLD/);
  assert.equal(c.eip712?.symbol, "WLD");
  assert.equal(c.eip712?.amountCeiling, "2.50");
});

test("unknown token without explicit decimals renders raw base units with (?) badge and never silently scales", () => {
  const c = deriveWitnessCard(
    { ...base, asset: W_COP, shareMinor: 500_000 },
    { token: W_COP, amountMinor: 500_000, spender: "router" },
    NOW,
    sym,
  );
  assert.equal(c.block, null);
  assert.match(c.what, /Fund 500000 raw wCOP \(\?\)/);
  assert.equal(c.eip712?.symbol, "wCOP (?)");
  assert.equal(c.eip712?.amountCeiling, "500000 raw (?)");
});

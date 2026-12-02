// M4 MULTI-SEAT CIRCLE LAW (t_fb046b3a Part 2) — wire + roster + honest math.
// Contract anchor: FastTandaBillV2.initialize(token, creator, initialSeats[])
// — signer is creator, seats[] is the circle. UI must collect 1..5, submit
// them all, and show people-aware math. Chromium leg proves the painted flow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
const src = readFileSync(path.resolve(process.cwd(), "src/components/CreateBillForm/index.tsx"), "utf8").replace(/\r\n/g, "\n");

test("M4-1 roster: add/remove up to 5, deduped, input clears on add", () => {
  assert.match(src, /const \[circle, setCircle\] = useState<NonNullable<Resolved>\[\]>\(\[\]\);/);
  assert.match(src, /MAX_SEATS = 5/);
  assert.match(src, /alreadyIn\(resolved\)/);
  assert.match(src, /setPayee\(''\); \/\/ cleared for the next friend/);
  assert.match(src, /removeFromCircle/);
});
test("M4-2 wire: seats array is the whole circle, not just the last chip", () => {
  assert.match(src, /circle\.map\(\(c\) => c\.address as Address\)/);
  assert.match(src, /createBillData\(seats\[0\], seats\)/);
});
test("M4-3 people-aware honest math: each/total, never a bare 'Total'", () => {
  assert.match(src, /Total: \$\{perSeatUsdc\.toFixed\(2\)\} USDC/); // #211 honest-total law KEPT
  assert.match(src, /each of \$\{seatsTotal\} people pays \$\{\(perSeatUsdc \/ seatsTotal\)\.toFixed\(2\)\} USDC/); // M4 derived share
  assert.ok(!src.includes("per seat")); // pinned vocabulary ban survives
});
test("M4-4 touch + a11y: roster pills 44px with named remove labels", () => {
  assert.match(src, /data-testid=\{`create-seat-\$\{i\}`\}/);
  assert.match(src, /min-h-\[44px\][^"]*rounded-full/);
  assert.match(src, /aria-label=\{`Remove \$\{c\.username/);
});
test("M4-5 ready gate counts the circle (no phantom single-payee lock)", () => {
  assert.match(src, /circle\.length > 0 \|\| !!resolved\?\.address/);
});
test("M4-6 escrow receipt: plain English, above submit, contract-truth copy", () => {
  const receipt = src.indexOf("create-escrow-receipt");
  const submit = src.indexOf("create-submit");
  assert.ok(receipt > -1 && receipt < submit, "receipt block must render above the submit button");
  // S3 machine truth: release requires every-seat confirmation; else refundable.
  assert.match(src, /payouts unlock only after/);
  assert.match(src, /every seat confirms the settlement/);
  assert.match(src, /escrow stays refundable/);
  assert.match(src, /The contract enforces this, not a person/);
  // initiateSettlement(): base + (idx < remainder) wei — micro-rounding to earliest seats.
  assert.match(src, /millionth of a/);
  assert.match(src, /favoring the earliest joined/);
});
test("M4-7 roster line: creator + every circle member, honest seat count", () => {
  assert.match(src, /data-testid="create-receipt-roster"/);
  assert.match(src, /Circle: you/);
  assert.match(src, /\{seatsTotal\} seat\{seatsTotal > 1 \? 's' : ''\}/);
  // multi vs single copy branches both exist (never claims a "split" of one)
  assert.match(src, /Splitting \$\$\{totalUsdc!\.toFixed\(2\)\} USDC between \$\{seatsTotal\} people/);
  assert.match(src, /USDC to \$\{resolved\.username/);
});

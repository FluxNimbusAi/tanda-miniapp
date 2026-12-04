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
  // PHASE 2A §3.5 law-change note: the create wire moved to the single-switch
  // write-lane facade — factory lane delegates createBillData(seats[0], seats)
  // byte-identically (createBillEncoding.test.ts pins it); router lane rides
  // the static TandaRouter with the PICKED token.
  assert.match(src, /laneCreateBill\(tokenInfo\.address, seats\)/);
});
test("M4-3 people-aware honest math: each/total, never a bare 'Total'", () => {
  // #211 honest-total law KEPT; PHASE 2A §3.5 law-change note: the unit is now
  // the PICKED token label (USDC default / $WLD opt-in) — still people-aware,
  // never a bare 'Total'.
  assert.match(src, /Total: \$\{perSeatUsdc\.toFixed\(2\)\} \{tokenInfo\.label\}/); // #211 honest-total law KEPT
  // M6-G3 (t_c7f2e3a5) RETIREMENT: the old float "about" line —
  // `each of ${seatsView} seats is paid about ${viewShare.toFixed(2)}` — was
  // pinned here. The chip-count float could disagree with the settled vector
  // to the cent, so it is replaced by the exact chain-denominator preview.
  // The window-truth clause survives verbatim on the new line (PHASE 2A:
  // rendered via the token-aware shareLine — USDC bytes unchanged).
  // P2A-DEVICE-4 (owner phone catch 12-15) — LAW CHANGE: the window phrase is
  // derived from config/holdConstants (SETTLEMENT_WINDOW mirror), no longer a
  // typed literal in the form source. Same sentence truth, single source.
  // #241 STAMP FIX (Owner GURU STEP 4 ruling + Flux tightening 2026-12-03) —
  // LAW CHANGE AGAIN: the derivation became CHAIN-AWARE (safetyWindowCopyFor
  // keyed on the numeric connected chainId: 480 -> "1-hour safety window" per
  // deployed TandaBillV2; rehearsal twin -> "60-second"). The old pin on the
  // global SAFETY_WINDOW_COPY re-locked the Fast-for-480 bug this slice
  // removes, so it moves to the chain-aware local + its wiring below.
  assert.match(src, /across \$\{preview!\.seats\} on-chain seats, \$\{shareLine\}, paid out once everyone confirms plus a \$\{safetyWindow\}/);
  assert.ok(!src.includes("per seat")); // pinned vocabulary ban survives
});
test("M4-4b roster survives payee clear (glass-caught prod defect)", () => {
  // The roster div must sit AFTER the payee-conditional fragment closes.
  const chipOpen = src.indexOf('data-testid="create-payee-chip"');
  const rosterOpen = src.indexOf('data-testid="create-circle-roster"');
  const amountLabel = src.indexOf('Amount ({tokenInfo.label})'); // PHASE 2A §3.5: picker label is token-dynamic
  assert.ok(chipOpen > -1 && rosterOpen > chipOpen && rosterOpen < amountLabel,
    "roster must render outside the payee block but above Amount");
  // structural law: roster guarded by circle.length only, never by payee truthiness
  const guard = src.slice(src.lastIndexOf("circle.length > 0", rosterOpen), rosterOpen);
  assert.ok(!guard.includes("payee &&"), "roster guard must not require payee");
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
  assert.match(src, /Payouts unlock only after/); // UX-TRUST §5: same contract truth, sentence-case
  // P2A-DEVICE-4 — LAW CHANGE: window/hold wording derives from the
  // contract-mirror constants (config/holdConstants), never literals.
  // #241 STAMP FIX (Flux tightening 2026-12-03): the wording now resolves by
  // the NUMERIC connected chainId — pins move from the old global copies to
  // the chain-aware locals, and the wiring itself is pinned so a regression
  // to the unconditional Fast mirror (wrong 1h/72h story on 480) fails here.
  assert.match(src, /every seat confirms and a \{safetyWindow\} passes/);
  assert.match(src, /refunds back to you/);
  assert.match(src, /you \{refundAfter\}/);
  assert.match(src, /const safetyWindow = safetyWindowCopyFor\(CHAIN\.chainId\);/);
  assert.match(src, /const refundAfter = refundAfterCopyFor\(CHAIN\.chainId\);/);
  assert.match(src, /The contract enforces this, not a person/);
  // no hardcoded hold durations may reappear in the form copy (single source).
  assert.ok(!src.includes("60-second") && !src.includes("2 minutes"), "duration literals are banned in CreateBillForm");
  // #241: the /create lane must consume the chain-aware helpers, never the
  // deprecated global Fast copies (that import is how the bug shipped).
  assert.ok(!src.includes("SAFETY_WINDOW_COPY") && !src.includes("REFUND_AFTER_COPY"),
    "global Fast copy symbols are retired from the create render path");
  assert.match(src, /from '@\/config\/holdConstants'/);
  // initiateSettlement(): base + (idx < remainder) wei — micro-rounding to earliest seats.
  assert.match(src, /whole micro-USDC/);
  // M6-G3 RETIREMENT: the "earliest seats receive the extra 0.000001" sentence
  // moved into the shared split helper (single source for the remainder law).
  const math = readFileSync(
    path.resolve(process.cwd(), "src/lib/splitMath.ts"),
    "utf8",
  ).replace(/\r\n/g, "\n");
  assert.match(math, /leftover micro units go to the earliest seats/);
});
test("M4-7 roster line: creator + every circle member, honest seat count", () => {
  assert.match(src, /data-testid="create-receipt-roster"/);
  assert.match(src, /Circle: you/);
  // M6-G3 RETIREMENT: the roster line counts ON-CHAIN seats (chainDenom =
  // seatAddrs.length), not the display view — honest even before the wallet lands.
  assert.match(src, /\$\{chainDenom\} seats on-chain · you fund the escrow next/);
  // multi vs single copy branches both exist (never claims a "split" of one).
  // PHASE 2A §3.5 law-change note: the unit is the picked token label.
  assert.match(src, /Splitting \$\$\{perSeatUsdc\.toFixed\(2\)\} \$\{tokenInfo\.label\} between \$\{seatsView\} people/);
  assert.match(src, /\$\{tokenInfo\.label\} to \$\{payeeLabel\}/);
});
test("M4-8 creator-seat truth: on-chain roster is EXACTLY seatAddrs, no phantom seats", () => {
  // FastTandaBillV2.initialize seats[] = the whole circle INCLUDING the creator.
  assert.match(src, /const session = useSession\(\);/);
  assert.match(src, /myWallet as Address, \.\.\.circle\.map/);
  assert.match(src, /const seats = seatAddrs;/);
  assert.match(src, /rosterOk && seatAddrs\.length > 0 && amountOk/);
  // self-wallet add is a no-op, not a DuplicateSeat revert (FastTandaBillV2 L155).
  assert.match(src, /resolved\.address\.toLowerCase\(\) === myWallet\.toLowerCase\(\)/);
  // amount field = bill TOTAL (what the funder fronts); share is derived, never
  // multiplied. M6-G3 RETIREMENT: the derived share divides by the on-chain
  // seat array (chainDenom), never by the display count.
  assert.match(src, /const chainDenom = seatAddrs\.length;/);
  // PHASE 2A §3.5 law-change note: the preview parses at the picked token's
  // decimals (tDec) — same chain denominator, same integer law.
  assert.match(src, /splitEvenly\(amountOk \? amount : null, chainDenom, tDec\)/);
  // display copy uses seatsView (creator included even pre-wallet); wire math never does.
  assert.match(src, /const seatsView = circle\.length \? 1 \+ circle\.length/);
  assert.ok(!src.includes("viewShare"), "M6-G3: float chip-count share is retired");
  assert.ok(!src.includes("totalUsdc"), "multiplied-total math is banned copy-math");
});
test("M4-9 audit-call-2/5 negative laws: no early-cancel lie, no create-funds claim, no raw-template leak", () => {
  assert.ok(!src.includes("cancel early"), "refund is post-initiation + 2min only (refundSettlement L396)");
  assert.ok(!src.includes("Create bill & escrow"), "createBill does NOT fund — separate tx (fundEscrow L255)");
  assert.ok(!src.includes("You can cancel"), "no generic cancel right exists pre-settlement");
  // M6-G3 RETIREMENT: same expression law, new exact-share template (preview,
  // not float viewShare): still an expression, never raw JSX text. PHASE 2A
  // §3.5 law-change note: a token branch wraps it — the USDC (6-dec) bytes
  // still lead with `The contract settles in whole micro-USDC`.
  assert.match(src, /\{preview !== null\s*\n\s*\? \(tDec === 6\s*\n\s*\? `The contract settles in whole micro-USDC/, "share line must render via expression, never raw JSX text");
  assert.match(src, /Connect your World App wallet — your creator seat locks in/);
});

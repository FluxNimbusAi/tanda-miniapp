// Golden lane (node:test): Zero-Form Intent Parser pins per ADR-ESC-001.
// Every sentence is one commercial tier; output must stay byte-stable.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIntent } from "../intentParser.ts";

const NOW = Date.UTC(2026, 10, 6, 12, 0, 0); // Dec 6 2026, deterministic

test("tier 1: pizza split reads N ways + amount, everyone must confirm", () => {
  const d = parseIntent("split lunch 4 ways, everyone paid about 24 usd", { nowMs: NOW });
  assert.equal(d.tier, 1);
  assert.equal(d.payers, 4);
  assert.equal(d.assetHint, "USDC");
  assert.equal(d.perShareMinor, 2400);
  assert.equal(d.windowDays, 3);
  assert.match(d.saidScope, /everyone to confirm/);
});

test("tier 2: monthly circle becomes a cadence parameter, not a new object", () => {
  const d = parseIntent("trip pot monthly 50 usdc until june", { nowMs: NOW });
  assert.equal(d.tier, 2);
  assert.equal(d.cadenceEpochDays, 30);
  assert.equal(d.perShareMinor, 5000);
  assert.ok(d.windowDays >= 30, "window covers the epoch");
});

test("tier 3 language is FLAGGED, never drafted (adjudication t_c0bc0ff9)", () => {
  const d = parseIntent("grandma co-sign with me and my sister for dad's surgery fund", { nowMs: NOW });
  assert.ok(d.tier === 1 || d.tier === 2, "v1 output domain is Tier 1-2");
  assert.ok(d.ambiguities.some((a) => /Tier 3\/4 not drafted/i.test(a)));
});

test("tier 4 M-of-N records N, defers M — no silent consensus invention", () => {
  const d = parseIntent("board settlement, 3 of 5 signers approve quarterly", { nowMs: NOW });
  assert.equal(d.tier, 2);            // quarterly cadence is the only drafted signal
  assert.equal(d.payers, 5);          // N recorded
  assert.equal(d.mOfN, null);         // M deferred to the form
  assert.ok(d.ambiguities.some((a) => /M-of-N consensus deferred/i.test(a)));
  assert.ok(d.ambiguities.some((a) => /Tier 3\/4 not drafted/i.test(a)));
});

test("rewards token in the sentence NEVER enters the draft (product law)", () => {
  const d = parseIntent("split 60 usd, pay me back in $TANDA", { nowMs: NOW });
  assert.equal(d.assetHint, "USDC");
  assert.ok(d.ambiguities.some((a) => /never settles/i.test(a)));
});

test("no silent invention: missing amount is an ambiguity, never a number", () => {
  const d = parseIntent("split dinner 3 ways", { nowMs: NOW });
  assert.equal(d.perShareMinor, null);
  assert.ok(d.ambiguities.some((a) => /amount/i.test(a)));
  assert.notEqual(d.confidence, "high");
});

test("You-said echo lines are human words (receipt strip contract)", () => {
  const d = parseIntent("split 24 usd 4 ways", { nowMs: NOW });
  assert.match(d.saidWhat, /Each share: 24\.00 USDC/);
  assert.match(d.saidWindow, /pull 100% back/);
});

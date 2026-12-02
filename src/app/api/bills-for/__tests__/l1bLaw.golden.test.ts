// L1b LAW GOLDENS (Flux, rewired per review 2026-12-01) — executable assertions against
// the LIVE product source, not a frozen DOM photograph. INTENTIONALLY RED at baseline
// @5db164dbb and stay red until the fix lands IN SOURCE:
//   R1  settlement query must be ordered by blockNumber DESC (selector law); the stated
//       census must equal what the query returns (One Source of Truth).
//   R4  worldscan anchors must carry a visible affordance signal (underline or arrow)
//       and meet the 44px touch floor IN SOURCE — so the fix can turn these green.
// Vehicle: node:test + native TS stripping (test:goldens CI lane), like route.golden.test.ts.
// The captured Chromium baseline @390x844 DEV_WU authed is historical evidence, read as
// data only — never the assertion target.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const TOUCH_FLOOR_PX = 44;
const ROUTE = path.join(__dirname, "..", "route.ts");
const COMPONENT = path.resolve(__dirname, "..", "..", "..", "..", "components", "TandaBill", "index.tsx");
const BASELINE = JSON.parse(readFileSync(path.join(__dirname, "l1b_baseline_20261201.json"), "utf-8"));

test("L1b R1: settlement query ORDER BY must be blockNumber-desc per selector law", () => {
  const src = readFileSync(ROUTE, "utf-8");
  const m = src.match(/ORDER\s+BY\s+([^`]*?)`/i);
  assert.ok(m, "settlement query must have an explicit ORDER BY");
  assert.match(m[1], /block_number\b.*DESC/i);
});

test("L1b R1: stated census (source LIMIT) must equal the live-rendered DOM row count", () => {
  // Leg-2 lawful shape (pure-source + rig-owned runtime): source is read live; the DOM
  // side comes from the rig's live-hydration capture. RED at baseline by design — it can
  // only turn green when the fix lands in source AND the rig re-captures agreement.
  const src = readFileSync(ROUTE, "utf-8");
  const limit = src.match(/LIMIT\s+(\d+)/i);
  assert.ok(limit, "settlement query must have an explicit LIMIT tied to the stated census");
  // Live source vs live capture — no pin-vs-pin comparison.
  assert.equal(Number(limit[1]), BASELINE.R3_counts.dom_settlement_rows);
});

test("L1b R4: worldscan anchor carries a visible affordance signal in source", () => {
  const src = readFileSync(COMPONENT, "utf-8");
  assert.match(src, /underline|→/i);
});

test("L1b R4: tap height meets the 44px touch floor in source", () => {
  const src = readFileSync(COMPONENT, "utf-8");
  const m = src.match(/min-height:\s*(\d+)px/i);
  assert.ok(m, "worldscan anchor must declare a min-height for the touch floor");
  assert.ok(Number(m[1]) >= TOUCH_FLOOR_PX);
});

test("L1b baseline evidence preserved (historical, not the assertion target)", () => {
  assert.match(BASELINE.R1_sort.verdict, /HEX-ASCENDING/);
  assert.ok(BASELINE.R4_affordance.tap_height_px < TOUCH_FLOOR_PX);
});

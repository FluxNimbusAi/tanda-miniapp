// PHASE 1C (thread 52402) goldens: the direct chain-plane contract.
// L1 asserts the LIVE plane module (envelope shape, staleness law, MAX_HOLD
// countdown math); L2 asserts the SOURCE CONTRACT of the inverted routes and
// the fail-closed UI. No frozen photographs: legs flip green only via product code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  planeEnvelope,
  planeDegraded,
  isStale,
  holdCountdown,
  formatHoldClock,
  STALE_AFTER_SEC,
} from "../plane.ts";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...rel: string[]) => readFileSync(path.join(SRC, ...rel), "utf-8");

// ---- L1a envelope ----
test("P1C envelope: exact keys {chainId, blockNumber, indexedAt}, ISO stamp", () => {
  const e = planeEnvelope({ chainId: 4801, blockNumber: 12345, blockTimeSec: 1764720000 });
  assert.deepEqual(Object.keys(e).sort(), ["blockNumber", "chainId", "indexedAt"]);
  assert.equal(e.chainId, 4801);
  assert.equal(e.blockNumber, 12345);
  assert.match(e.indexedAt ?? "", /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});
test("P1C degraded envelope: null blockNumber is the fail-closed signal", () => {
  const e = planeDegraded(4801, 1764720000);
  assert.equal(e.blockNumber, null);
  assert.ok(typeof e.indexedAt === "string");
});

// ---- L1b staleness law ----
test("P1C isStale: missing envelope or null block -> stale", () => {
  assert.equal(isStale(undefined, 1764720000), true);
  assert.equal(isStale({ blockNumber: null, indexedAt: "x" }, 1764720000), true);
});
test("P1C isStale: fresh read is not stale; older than the cap is; future is a defect", () => {
  const now = Math.floor(Date.now() / 1000);
  assert.equal(isStale(planeEnvelope({ chainId: 4801, blockNumber: 1, atSec: now }), now + 30), false);
  assert.equal(isStale(planeEnvelope({ chainId: 4801, blockNumber: 1, atSec: now }), now + STALE_AFTER_SEC + 5), true);
  assert.equal(isStale(planeEnvelope({ chainId: 4801, blockNumber: 1, atSec: now + 600 }), now), true);
});

// ---- L1c MAX_HOLD countdown math (never invents a deadline) ----
test("P1C holdCountdown: legacy/no max_hold -> null (no fabricated door)", () => {
  assert.equal(holdCountdown({ initiated_at: 1764720000, max_hold: 0 }, 1764723600), null);
  assert.equal(holdCountdown({}, 1764723600), null);
});
test("P1C holdCountdown: inside the horizon counts down to initiated_at+max_hold", () => {
  const h = holdCountdown({ initiated_at: 1000, max_hold: 72 * 3600 }, 1000 + 3600);
  assert.deepEqual(h, { kind: "countdown", remainingSec: 72 * 3600 - 3600 });
});
test("P1C holdCountdown: past the horizon the door is open; terminal states go silent", () => {
  assert.deepEqual(holdCountdown({ initiated_at: 1000, max_hold: 60 }, 2000), { kind: "open" });
  assert.equal(holdCountdown({ initiated_at: 1000, max_hold: 60, settled: true }, 2000), null);
  assert.equal(holdCountdown({ initiated_at: 1000, max_hold: 60, refunded: true }, 2000), null);
});
test("P1C holdCountdown: uninitiated bill counts down to expires_at then opens", () => {
  assert.deepEqual(holdCountdown({ initiated_at: null, expires_at: 2000 }, 1500), {
    kind: "countdown",
    remainingSec: 500,
  });
  assert.deepEqual(holdCountdown({ initiated_at: null, expires_at: 2000 }, 2000), { kind: "open" });
  assert.deepEqual(holdCountdown({ expires_at: 2000 }, 2005), { kind: "open" });
  assert.equal(holdCountdown({ initiated_at: null, expires_at: 0 }, 2005), null);
  assert.equal(holdCountdown({ initiated_at: null, expires_at: 2000, settled: true }, 2005), null);
  assert.equal(holdCountdown({ initiated_at: null, expires_at: 2000, refunded: true }, 2005), null);
});
test("P1C clock format: H:MM:SS tabular", () => {
  assert.equal(formatHoldClock(3661), "1:01:01");
  assert.equal(formatHoldClock(0), "0:00:00");
});

// ---- L2 source contracts: inversions + fail-closed wiring ----
test("P1C bill-status oracle: envelope + 503 fail-closed + countdown fields shipped", () => {
  const r = read("app", "api", "bill-status", "route.ts");
  assert.match(r, /planeEnvelope\(/);
  assert.match(r, /status: 503/);
  assert.match(r, /max_hold: Number\(maxHold\)/);
  assert.match(r, /initiated_at: last\?\.initiated_at \?\? null/);
});
test("P1C live-status: chain probe is the PRIMARY rung, indexer enriches or falls back", () => {
  const r = read("app", "api", "live-status", "route.ts");
  const get = r.slice(r.indexOf("export async function GET"));
  assert.ok(get.indexOf("chainProbe") < get.indexOf("INDEXER}/health"), "chain before :8096");
  assert.match(get, /source: 'chain' as const/);
  assert.match(get, /planeEnvelope\(\{ chainId: CHAIN\.chainId, blockNumber: chain\.tip/);
});
test("P1C settlements: chain is the default read; indexer only via source=indexer", () => {
  const r = read("app", "api", "settlements", "route.ts");
  assert.match(r, /sp\.get\("source"\) !== "indexer"/);
  assert.match(r, /chain primary \(Phase 1C\)/);
});
test("P1C bill-status[hash]: chain receipt answers BEFORE any indexer lane", () => {
  const r = read("app", "api", "bill-status", "[hash]", "route.ts");
  const receiptLeg = r.indexOf("const receipt = await fetchTransactionReceipt(RPC, tx);");
  assert.ok(receiptLeg >= 0, "primary receipt lane exists");
  assert.match(r, /via: 'chain_receipt'/);
  assert.ok(receiptLeg < r.indexOf("// Lane 2 EXCLUSIVELY"), "receipt lane precedes :8096 lanes");
});
test("P1C BillScreen: degraded gate, stale banner, hold countdown, 1-tap refund", () => {
  const r = read("components", "BillScreen", "index.tsx");
  assert.match(r, /status === 503 \? \{ degraded: true \}/);
  assert.match(r, /locked \|\| degraded/);
  assert.match(r, /data-testid="hold-countdown"/);
  assert.match(r, /data-testid="refund-1tap"/);
  assert.match(r, /<StaleBanner kind="degraded" \/>/);
  assert.match(r, /Chain read degraded\. Retry on refresh\./); // UX-TRUST §5: same truth, dash-free sentence
});
test("P1C StaleBanner: honest copy, no fabricated freshness", () => {
  const r = read("components", "StaleBanner", "index.tsx");
  assert.match(r, /data-testid="stale-banner"/);
  assert.match(r, /Chain plane unavailable/);
});

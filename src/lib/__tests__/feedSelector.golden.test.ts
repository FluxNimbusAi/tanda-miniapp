// L1b MILESTONE-1 LAW GOLDENS (folded from closed #213 per owner Side-Quest
// Law: goldens + fix ship in ONE vehicle). R1/R2 assert the LIVE selector
// module; R1b/R4 assert the Explorer SOURCE CONTRACT; the runtime DOM truth
// (44px computed, census-vs-rows painted) belongs to scripts/l1b_law_rig.py +
// the Chromium leg — CI tests code, the rig tests glass. No frozen-photograph
// assertions anywhere: every leg can flip green ONLY by changing product code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { newestFirst, fifoWindow, feedView, feedSortKey } from "../feedSelector.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXPLORER = path.resolve(__dirname, "..", "..", "components", "Explorer", "index.tsx");

test("R1 selector law: newestFirst orders by chronological key, block desc", () => {
  const rows = [{ block: 100 }, { block: 900 }, { block: 500 }];
  assert.deepEqual(newestFirst(rows).map((r) => r.block), [900, 500, 100]);
  // GATE-1 shape: settlement #6 (highest block) leads
  const withIds = [{ settlement_id: 5, block: 37785000 }, { settlement_id: 6, block: 37785999 }];
  assert.equal(newestFirst(withIds)[0].settlement_id, 6);
});

test("R1 key fallback: schemas without block fall back through settled_at/settlement_id", () => {
  assert.equal(feedSortKey({ settled_at: 42 }), 42);
  assert.equal(feedSortKey({ settlement_id: 7 }), 7);
  assert.equal(feedSortKey({}), 0);
});

test("R1 fifo law: slice-after-sort keeps the NEWEST n, never lowest-hex n", () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ block: i * 10 + (i % 3) }));
  const top = fifoWindow(many, 5);
  assert.equal(top.length, 5);
  assert.ok(top.every((r, idx) => idx === 0 || top[idx - 1].block >= r.block));
  assert.ok(top[0].block >= Math.max(...many.map((m) => m.block)) - 2);
});

test("R3 census law: feedView census and rows come from ONE call - identity, not coincidence", () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ block: i }));
  const v = feedView(rows, 5);
  assert.equal(v.total, 8);
  assert.equal(v.shown.length, 5);
  assert.equal(v.capped, true);
  assert.ok(v.shown.every((s) => rows.includes(s))); // same objects, same source
  const empty = feedView(null, 5);
  assert.deepEqual([empty.total, empty.shown.length, empty.capped], [0, 0, false]);
});

test("R1b source contract: Explorer contains no unsorted slice on feed arrays", () => {
  const src = readFileSync(EXPLORER, "utf8");
  // ban: raw .slice(0/(-) on feed/seed arrays without newestFirst/fifoWindow/feedView
  const lineRe = /(?:feed\??\.(?:settlements|events)|seedRows|seedSettlements)[^\n]*\.slice\(/
  const raw_lines = src.split(/\r?\n/);
  const offenders = raw_lines.filter((l) => lineRe.test(l) && !/(newestFirst|fifoWindow|feedView)/.test(l));
  assert.deepEqual(offenders.map((l) => l.trim().slice(0, 70)), []);
  assert.match(src, /feedView\(feed\?\.settlements\)/);
});

test("R4 source contract: worldscan anchors + bill cards carry touch-grade affordance in source", () => {
  const src = readFileSync(EXPLORER, "utf8");
  assert.ok((src.match(/min-h-\[44px\]/g) || []).length >= 3, "bill card + both worldscan anchors");
  assert.match(src, /underline decoration-sky-500/);
  assert.match(src, /→/);
});

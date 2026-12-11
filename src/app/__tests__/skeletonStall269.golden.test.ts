// #269 eternal-skeleton regression pins (node:test lane, test:goldens).
// CI note 12-06: header touch re-arms lighthouse-mobile (absent from check-runs @88bd109, CI-absent class).
// Source-level contract: the bill trail must have a TERMINAL state —
// 1) TrailPending accepts `resolved` and paints nothing when resolved.
// 2) /bill/[address] passes resolution truth from the indexed bill.
// 3) Settled/refunded rosters speak payout words, never live-census jargon.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const tp = readFileSync(path.join(here, "../../components/TrailPending/index.tsx"), "utf8").replace(/\r\n/g, "\n"); // t_3922e413: CRLF-safe read — Windows checkouts land \r\n and the \n-anchored pin below read raw bytes (CI-Linux LF unaffected)
const page = readFileSync(path.join(here, "../bill/[address]/page.tsx"), "utf8");
const tb = readFileSync(path.join(here, "../../components/TandaBill/index.tsx"), "utf8");

test("#269 TrailPending has resolved prop with null terminal render", () => {
  assert.match(tp, /resolved\?\s*:\s*boolean/);
  assert.match(tp, /if \(resolved\) return null;/);
  assert.match(tp, /if \(resolved\) return;\n\s*const t = setTimeout/);
});

test("#269 bill page passes resolved truth", () => {
  assert.match(page, /<TrailPending resolved=\{bill !== null\} \/>/);
});

test("#269 settled/refunded rosters state payout truth in words", () => {
  assert.match(tb, /seats paid out/);
  assert.match(tb, /Bill refunded —/);
  // census jargon must be inside the live-bill branch only
  const settledIdx = tb.indexOf("seats paid out");
  const rosterIdx = tb.indexOf("Roster — {verifiedCount}");
  assert.ok(settledIdx > -1 && rosterIdx > settledIdx, "payout words must precede live census branch");
});

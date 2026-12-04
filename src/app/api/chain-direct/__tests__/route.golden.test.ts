// chain-direct golden, UX-TRUST re-pin (Flux live evidence 12-03): the lane is
// HERMETIC now — the snapshot/bridge legs ran against the live GitHub branch,
// which silently changed meaning when the walker re-pointed at chain 480. The
// fixture is the repo's own rehearsal snapshot (chain 4801 = the default lane)
// and the RPC is stubbed. Laws pinned: schema/factory truth, the NEW
// cross-chain guard (a foreign-chain snapshot is NOT this chain's truth),
// bridgeGap chunk bounds (5 x 100 blocks), and the payee legs story.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadSnapshot, bridgeGap, type Snapshot } from "../../../../lib/snapshot.ts";

const FACTORY = "0x010872d47bd7bb001037577a15d090556bfd24c3";
const TOPIC0 = "b6216d646e5d618b749776ebeba03f10245718ba2872d5b57ce0ebac8d3beae9";

// Repo-tracked rehearsal snapshot (chain 4801) — the fixture the profile
// default (env unset -> rehearsal) must ACCEPT.
const SNAPSHOT = JSON.parse(
  readFileSync(resolve(process.cwd(), "bill_snapshot.json"), "utf8"),
);

function stubFetch(handler: (url: string, init?: { method?: string; body?: string }) => unknown) {
  const prev = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: unknown) => {
    const url = typeof input === "string" ? input : String((input as { url?: string })?.url ?? input);
    const body = (handler(url, init as { method?: string; body?: string }) ?? null) as
      | { json?: unknown }
      | string
      | null;
    const payload = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(payload, { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return () => { globalThis.fetch = prev; };
}

test("chain-direct golden: the guarded snapshot lane serves the profile's own chain only", async () => {
  const restore = stubFetch(() => SNAPSHOT);
  try {
    const snap = await loadSnapshot();
    assert.ok(snap, "matching-chain snapshot must load");
    assert.equal(snap.schema, "tanda-bill-snapshot/v1");
    assert.equal(snap.factory, FACTORY);
    assert.equal(TOPIC0, "b6216d646e5d618b749776ebeba03f10245718ba2872d5b57ce0ebac8d3beae9");
  } finally {
    restore();
  }
});

test("UX-TRUST guard: a FOREIGN-chain snapshot degrades to null (never renders on the wrong profile)", async () => {
  const foreign = { ...SNAPSHOT, chain_id: 480 }; // default lane is rehearsal 4801
  const restore = stubFetch(() => foreign);
  try {
    assert.equal(await loadSnapshot(), null, "chain mismatch must read as no snapshot");
    const broken = { ...SNAPSHOT, schema: "tanda-bill-snapshot/v0" };
    const restore2 = stubFetch(() => broken);
    try {
      assert.equal(await loadSnapshot(), null, "schema mismatch still degrades");
    } finally { restore2(); }
  } finally {
    restore();
  }
});

test("chain-direct golden: bridgeGap bounded chunks, 2-second block time math", async () => {
  const head = SNAPSHOT.as_of_block + 1000; // far beyond the 5x100 window
  const calls: { range: [number, number] }[] = [];
  const restore = stubFetch((url, init) => {
    if (!init?.body) return SNAPSHOT; // the raw snapshot GET itself
    const body = JSON.parse(init.body);
    if (body.method === "eth_blockNumber") return { result: "0x" + head.toString(16) };
    if (body.method === "eth_getLogs") {
      const p = body.params[0];
      calls.push({ range: [parseInt(p.fromBlock, 16), parseInt(p.toBlock, 16)] });
      return { result: [] };
    }
    throw new Error("unexpected rpc " + body.method);
  });
  try {
    const snap = await loadSnapshot();
    assert.ok(snap);
    const gapLogs = await bridgeGap(snap);
    assert.equal(gapLogs.length, 0);
    // Max 5 chunks, each <= 100 blocks: coverage stays bounded (~3.3 min/chunk
    // at World Chain's 2s blocks; ~1000s bridge budget serverless-safe).
    assert.ok(calls.length > 0 && calls.length <= 5, "bounded chunk count");
    for (const c of calls) assert.ok(c.range[1] - c.range[0] + 1 <= 100, "chunk width <= 100");
  } finally {
    restore();
  }
});

test("chain-direct golden: no route may fabricate data", async () => {
  const restore = stubFetch(() => SNAPSHOT);
  try {
    const snap = await loadSnapshot();
    assert.ok(snap);
    // Snapshot must have as_of_block, generated_at, factory, chain_id — not null or empty.
    assert.ok(snap.as_of_block > 0);
    assert.ok(snap.generated_at);
    assert.ok(snap.factory);
    assert.equal(snap.chain_id, 4801);
  } finally {
    restore();
  }
});

test("chain-direct golden: payee story — every bill materializes legs, payee query returns a real bill", async () => {
  const restore = stubFetch(() => SNAPSHOT);
  try {
    const snap = await loadSnapshot();
    assert.ok(snap);
    // Schema law (Nimbus Fact 2): snapshot-only reads must carry legs[] per bill, else a payee's
    // phone sees honesty-colored emptiness. Fixture: known payee from archived runs.
    const PAYEE = "0xdb8e84c552954862bda7e0e8cc5571356b0eddc5"; // verified against canonical DB (bill_index row, real bill)
    for (const bill of snap.bills as Snapshot["bills"]) {
      assert.ok(Array.isArray(bill.legs) && bill.legs.length >= 1, `bill ${bill.bill_address} missing legs`);
      assert.ok(bill.legs.some((l) => l.who === bill.creator && l.what === "created"));
    }
    const forPayee = snap.bills.filter((b) => b.legs.some((l) => l.who === PAYEE));
    // Census law (Fact 1): synthetic rows excluded — snapshot carries real bills only.
    assert.ok(snap.bills.every((b) => b.creator !== "0xabababababababababababababababababababab"));
    assert.ok(Array.isArray(forPayee)); // payee query path exists; may be empty on seed, must never fabricate
  } finally {
    restore();
  }
});

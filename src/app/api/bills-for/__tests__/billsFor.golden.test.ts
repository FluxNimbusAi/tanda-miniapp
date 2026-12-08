// @vitest-environment node
// C4 golden: /api/bills-for wire contract — shape, validation, degradation.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite");

const tmp = mkdtempSync(path.join(tmpdir(), "billsfor-"));
const DB = path.join(tmp, "bill_index.db");
// ENGINE-97 (t_b9632c0f): snapshot so afterAll can restore the worker env
// instead of leaking this temp fixture into the next test file.
const ORIG_DB_ENV = process.env.TANDA_INDEX_DB;
process.env.TANDA_INDEX_DB = DB;

const W1 = "0x1111111111111111111111111111111111111111";

beforeAll(() => {
  const db = new DatabaseSync(DB);
  // LAW-CHANGE (S29B-4 rank 15, t_64696f38): this fixture used to seed
  // settlements.amount_units + seat_grants.bill_id — columns that DO NOT
  // EXIST in the live bill_index.db (real: settlements.total_amount,
  // seat_grants.bill_address). The fixture documented the defect as law;
  // the route now reads the live schema, so the seed must match it.
  db.exec(`CREATE TABLE settlements (bill_id TEXT, settlement_id INTEGER, total_amount TEXT, tx_hash TEXT, settled_at INTEGER, fully_confirmed_at INTEGER, refunded INTEGER);
           CREATE TABLE seat_grants (bill_address TEXT, wallet_address TEXT);`);
  db.prepare("INSERT INTO settlements VALUES (?,?,?,?,?,?,?)").run("b7", 7, "2500000", "0xdead", 100, 90, 0);
  db.prepare("INSERT INTO settlements VALUES (?,?,?,?,?,?,?)").run("b8", 8, null, "0xbeef", null, null, 0);
  db.prepare("INSERT INTO seat_grants VALUES (?,?)").run("b7", "0x" + W1.slice(2).toUpperCase());
  db.prepare("INSERT INTO seat_grants VALUES (?,?)").run("b8", W1);
  db.close();
});
afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
  if (ORIG_DB_ENV === undefined) delete process.env.TANDA_INDEX_DB;
  else process.env.TANDA_INDEX_DB = ORIG_DB_ENV;
});


// T-003 rung mount golden: snapshot-view chain rung inside /api/bills-for.
// No network in tests — mock the fetch seam that loadSnapshot uses.
const RUNG_WALLET = "0x2222222222222222222222222222222222222222";
const RUNG_SNAPSHOT = {
  schema: "tanda-bill-snapshot/v1",
  as_of_block: 100,
  generated_at: "2026-11-29T00:00:00Z",
  factory: "0x010872d47bd7bb001037577a15d090556bfd24c3",
  chain_id: 4801,
  bills: [
    {
      bill_address: RUNG_WALLET,
      tx_hash: "0xaaaa", user_op_hash: null, creator: RUNG_WALLET, status: "success",
      token: "0x0000000000000000000000000000000000000000", seat_count: 1,
      created_at: "2026-11-29T00:00:00Z",
      legs: [{ who: RUNG_WALLET, what: "pay", amount_units: 500 }],
    },
  ],
  settlements: [], seat_grants: [],
};

function reqWith(address: string) {
  return { nextUrl: { searchParams: new URLSearchParams({ address }) } } as never;
}

describe("/api/bills-for (C4)", () => {
  it("400 on malformed address", async () => {
    const { GET } = await import("../route");
    expect((await GET(reqWith("nope"))).status).toBe(400);
  });
  it("case-insensitive join, precedence statuses, no internals on wire", async () => {
    const { GET } = await import("../route");
    const body = await (await GET(reqWith("0x" + W1.slice(2).toUpperCase()))).json();
    expect(body.count).toBe(2);
    expect(body.address).toBe(W1);
    expect(body.bills.map((b: { status: string }) => b.status)).toEqual(["executed", "initiated"]);
    const wire = JSON.stringify(body);
    expect(wire).not.toContain("wallet_address");
    expect(wire).not.toContain("nullifier");
    expect(wire).not.toContain("fully_confirmed_at");
  });
  it("degradation: unreadable DB -> empty list at 200, never an error", async () => {
    process.env.TANDA_INDEX_DB = path.join(tmp, "absent.db");
    const { GET } = await import("../route");
    const res = await GET(reqWith(W1));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.bills).toEqual([]);
    expect(body.count).toBe(0);
    process.env.TANDA_INDEX_DB = DB;
  });
  it("rung mount: snapshot chain rung answers a payee through legs[] (via:chain)", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      if (String(url).includes("raw.githubusercontent.com")) {
        return { ok: true, json: async () => RUNG_SNAPSHOT } as Response;
      }
      throw new Error("no network in golden");
    }) as typeof fetch;
    try {
      const { GET } = await import("../route");
      const res = await GET(reqWith(RUNG_WALLET));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.via).toBe("chain");
      expect(body.count).toBe(1);
      expect(body.bills[0].bill_id).toBe(RUNG_WALLET);
      expect(body.bills[0].status).toBe("joined");
    } finally {
      globalThis.fetch = realFetch;
    }
  });
  it("snapshot chain rung enriches settled bills with amount_units, token, and tx_hash", async () => {
    const BILL_SETTLED = "0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f";
    const SNAP_WITH_SETTLEMENT = {
      ...RUNG_SNAPSHOT,
      bills: [
        {
          bill_address: BILL_SETTLED,
          tx_hash: "0xcreate1",
          user_op_hash: null,
          creator: RUNG_WALLET,
          status: "executed",
          token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
          seat_count: 2,
          created_at: "2026-12-08T12:43:25Z",
          legs: [
            { who: RUNG_WALLET, what: "created", amount_units: null },
            { who: W1, what: "seat 1", amount_units: null },
          ],
        },
      ],
      settlements: [
        {
          tx_hash: "0xsettle1",
          bill_id: BILL_SETTLED,
          payer: RUNG_WALLET,
          amount_units: 200000,
          total_amount: 200000,
          settled_at: "2026-12-08T12:43:25Z",
        },
      ],
    };
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      if (String(url).includes("raw.githubusercontent.com")) {
        return { ok: true, json: async () => SNAP_WITH_SETTLEMENT } as Response;
      }
      throw new Error("no network in golden");
    }) as typeof fetch;
    try {
      const { GET } = await import("../route");
      const res = await GET(reqWith(W1));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.via).toBe("chain");
      expect(body.count).toBe(1);
      expect(body.bills[0].bill_id).toBe(BILL_SETTLED);
      expect(body.bills[0].status).toBe("executed");
      expect(body.bills[0].amount_units).toBe("200000");
      expect(body.bills[0].token).toBe("0x79a02482a880bce3f13e09da970dc34db4cd24d1");
      expect(body.bills[0].tx_hash).toBe("0xsettle1");
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

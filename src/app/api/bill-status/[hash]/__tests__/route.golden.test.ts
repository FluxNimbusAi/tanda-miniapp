// @vitest-environment node
// S30 (t_45c0cf5b) golden: /api/bill-status/[hash] indexed-oracle contract.
// Zero network: global fetch + @/lib/chainBillCreated stubbed. Pins (a) 400 on
// non-64-hex hash BEFORE any fetch, (b) lane-2 settlement_events hit ->
// success/via=settlement_events, (c) lane-2 miss -> pending (never premature
// no_event, which would end the poll lifecycle), (d) lane-1 row passthrough
// stamped with user_op_hash, (e) indexer-down -> honest 200 absent, never a
// 5xx into the UI poll loop, (f) serverless chain rung -> via=chain_receipt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const HASH = "0x" + "ab".repeat(32);
const TX = "0x" + "cd".repeat(32);
const BILL = "0xaabbccddeeff00112233445566778899aabbccdd";

const fetchMock = vi.fn();
let rungResult: Record<string, unknown> | null = null;
let receiptStub: Record<string, unknown> | null = null;

vi.mock("@/lib/chainBillCreated", () => ({
  fetchTransactionReceipt: vi.fn(async () => receiptStub),
  billCreatedFromReceipt: vi.fn(() => rungResult),
}));

async function get(hash: string, query = ""): Promise<{ status: number; body: Record<string, unknown> }> {
  process.env.BILL_INDEX_URL = "http://idx.test";
  vi.resetModules();
  const { GET } = await import("../route");
  const req = {
    nextUrl: { searchParams: new URLSearchParams(query) },
  } as unknown as NextRequest;
  const res = (await GET(req, { params: Promise.resolve({ hash }) })) as unknown as Response;
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => {
  fetchMock.mockReset();
  rungResult = null;
  receiptStub = null;
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.BILL_INDEX_URL;
});

describe("GET /api/bill-status/[hash]", () => {
  it("rejects non-64-hex user_op_hash with 400 before any fetch", async () => {
    const res = await get("0xnothex");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("user_op_hash must be 0x + 64 hex");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lane 2: settlement_events membership proves success", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ events: [{ tx_hash: TX }] }), { status: 200 }),
    );
    const res = await get(HASH, `tx=${TX}&bill=${BILL}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      user_op_hash: HASH,
      status: "success",
      tx_hash: TX,
      bill_address: BILL,
      via: "settlement_events",
    });
  });

  it("lane 2 miss stays pending and never calls lane 1", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ events: [] }), { status: 200 }),
    );
    const res = await get(HASH, `tx=${TX}&bill=${BILL}`);
    expect(res.body).toMatchObject({ status: "pending", via: "settlement_events_absent" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/settlements/");
  });

  it("lane 1: indexer row passes through with user_op_hash stamped", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ status: "success", bill_address: BILL }), { status: 200 }),
    );
    const res = await get(HASH);
    expect(String(fetchMock.mock.calls[0][0])).toContain(`/bills/by-userop/${HASH}`);
    expect(res.body).toMatchObject({ status: "success", user_op_hash: HASH, bill_address: BILL });
  });

  it("indexer down answers 200 absent, never 5xx into the poll loop", async () => {
    fetchMock.mockImplementation(async () => {
      throw new Error("ECONNREFUSED idx.test");
    });
    const res = await get(HASH, `tx=${TX}&bill=${BILL}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("absent");
    expect(res.body.indexed).toBe(false);
    expect(String(res.body.note)).toContain("indexer unavailable");
  });

  it("serverless rung: lane-1 miss + known tx decodes BillCreated from the receipt", async () => {
    fetchMock.mockImplementation(async () => new Response("gone", { status: 404 }));
    receiptStub = { status: "0x1", blockNumber: "0x2a" };
    rungResult = { status: "success", bill_address: BILL };
    const res = await get(HASH, `tx=${TX}`);
    expect(res.body).toMatchObject({ status: "success", tx_hash: TX, via: "chain_receipt", bill_address: BILL });
  });

  it("chain_receipt status 0x0 answers failed without waiting on indexer", async () => {
    receiptStub = { status: "0x0", blockNumber: "0x2a" };
    rungResult = { status: "no_event" };
    const res = await get(HASH, `tx=${TX}&bill=${BILL}`);
    expect(res.body).toMatchObject({ status: "failed", tx_hash: TX, via: "chain_receipt" });
  });
});

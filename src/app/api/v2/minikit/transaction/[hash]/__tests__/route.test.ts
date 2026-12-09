// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const HASH = `0x${"ab".repeat(32)}`;
const TX = `0x${"cd".repeat(32)}`;

const fetchMock = vi.fn();
let receiptStub: { status?: string } | null = null;
let receiptThrows = false;

vi.mock("@/lib/chainBillCreated", () => ({
  fetchTransactionReceipt: vi.fn(async () => {
    if (receiptThrows) throw new Error("rpc unavailable");
    return receiptStub;
  }),
}));

async function get(hash: string): Promise<{ status: number; body: Record<string, unknown> }> {
  vi.resetModules();
  const { GET } = await import("../route");
  const req = {} as NextRequest;
  const res = (await GET(req, { params: Promise.resolve({ hash }) })) as unknown as Response;
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => {
  fetchMock.mockReset();
  receiptStub = null;
  receiptThrows = false;
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/v2/minikit/transaction/[hash] dual-rail bridge", () => {
  it("rejects malformed hashes with 400 before upstream or RPC fetches", async () => {
    const res = await get("0xbad");
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes through 200 MiniKit relayer status untouched", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "completed", transaction_hash: TX }), { status: 200 }),
    );
    const res = await get(HASH);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "completed", transaction_hash: TX });
  });

  it("bridges direct 64-hex browser txHash on upstream 404 when mined receipt is 0x1", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "not found" }), { status: 404 }));
    receiptStub = { status: "0x1" };
    const res = await get(TX);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "completed",
      transaction_hash: TX,
      via: "chain_receipt",
    });
  });

  it("reports reverted direct browser txHash as failed on upstream 404 when mined receipt is 0x0", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "not found" }), { status: 404 }));
    receiptStub = { status: "0x0" };
    const res = await get(TX);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "failed",
      transaction_hash: TX,
      via: "chain_receipt",
    });
  });

  it("preserves upstream 404 when direct txHash receipt is not mined yet (keeps poll loop pending)", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "not found" }), { status: 404 }));
    receiptStub = null;
    const res = await get(TX);
    expect(res.status).toBe(404);
  });

  it("resolves mined direct txHash via chain_receipt even if MiniKit relayer throws network error", async () => {
    fetchMock.mockRejectedValueOnce(new Error("connect ETIMEDOUT"));
    receiptStub = { status: "0x1" };
    const res = await get(TX);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "completed",
      transaction_hash: TX,
      via: "chain_receipt",
    });
  });
});

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const TX = `0x${"cd".repeat(32)}`;
const UOP = `0x${"aa".repeat(32)}`;
const BILL = "0xc0901cfd785c31dcb7c4f93620f46ead11910222";
const OWNER = "0x31509269cfd3c227f5a7b2640bc03bd1da44084f";
const TOPIC_BILL_INIT =
  "0x24dc5ada2b726791fa145e2059c857f0f3aa97c5e7664e54cb7b9e3400e49bb4";

const fetchMock = vi.fn();
let receiptStub: {
  status?: string;
  blockNumber?: string;
  logs?: Array<{ address?: string; topics?: string[] }>;
} | null = null;
let billCreatedStub:
  | { status: "success"; bill_address: string }
  | { status: "no_event" }
  | { status: "pending" } = { status: "no_event" };

vi.mock("@/lib/chainBillCreated", () => ({
  fetchTransactionReceipt: vi.fn(async () => receiptStub),
  billCreatedFromReceipt: vi.fn(() => billCreatedStub),
}));

beforeEach(() => {
  fetchMock.mockReset();
  receiptStub = null;
  billCreatedStub = { status: "no_event" };
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.BILL_INDEX_URL;
});

describe("VPGB server chain-fallback resilience", () => {
  it("GET /api/bill-status/[hash] resolves direct mined txHash via chain_receipt even without ?tx= when indexer is absent", async () => {
    process.env.BILL_INDEX_URL = "http://idx.test";
    fetchMock.mockResolvedValueOnce(new Response("gone", { status: 404 }));
    receiptStub = { status: "0x1", blockNumber: "0x2a" };
    billCreatedStub = { status: "success", bill_address: BILL };

    vi.resetModules();
    const { GET } = await import("@/app/api/bill-status/[hash]/route");
    const req = { nextUrl: { searchParams: new URLSearchParams("") } } as unknown as NextRequest;
    const res = (await GET(req, { params: Promise.resolve({ hash: TX }) })) as unknown as Response;
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      user_op_hash: TX,
      tx_hash: TX,
      status: "success",
      bill_address: BILL,
      via: "chain_receipt",
    });
  });

  it("GET /api/bill-status/[hash] keeps absent when direct receipt is null on indexer error (UserOpHash honest behavior)", async () => {
    process.env.BILL_INDEX_URL = "http://idx.test";
    fetchMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
    receiptStub = null;

    vi.resetModules();
    const { GET } = await import("@/app/api/bill-status/[hash]/route");
    const req = { nextUrl: { searchParams: new URLSearchParams("") } } as unknown as NextRequest;
    const res = (await GET(req, { params: Promise.resolve({ hash: UOP }) })) as unknown as Response;
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      user_op_hash: UOP,
      status: "absent",
      indexed: false,
    });
  });

  it("GET /api/chain-direct scans BillInitialized without factory address filter and extracts 20-byte bill_id & creator", async () => {
    const { CHAIN } = await import("@/config/chainProfile");
    const { DEPLOY_STATE } = await import("@/config/deployState");
    const getLogsSpecs: Array<Record<string, unknown>> = [];
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("bill_snapshot.json")) {
        return new Response(
          JSON.stringify({
            schema: "tanda-bill-snapshot/v1",
            as_of_block: 100,
            generated_at: "2026-12-09T00:00:00Z",
            factory: DEPLOY_STATE.factory,
            chain_id: CHAIN.chainId,
            bills: [],
            settlements: [],
            seat_grants: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      const rpcBody = JSON.parse(String(init?.body ?? "{}")) as {
        method?: string;
        params?: Array<Record<string, unknown>>;
      };
      if (rpcBody.method === "eth_blockNumber") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x69" }), {
          status: 200,
        });
      }
      if (rpcBody.method === "eth_getLogs") {
        getLogsSpecs.push(rpcBody.params?.[0] ?? {});
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: [
              {
                address: BILL,
                transactionHash: TX,
                topics: [
                  TOPIC_BILL_INIT,
                  `0x${"0".repeat(24)}${OWNER.slice(2)}`,
                  `0x${"0".repeat(24)}79a02482a880bce3f13e09da970dc34db4cd24d1`,
                ],
                data: "0x",
              },
            ],
          }),
          { status: 200 },
        );
      }
      throw new Error(`unexpected rpc ${rpcBody.method}`);
    });

    vi.resetModules();
    const { GET } = await import("@/app/api/chain-direct/route");
    const res = (await GET()) as unknown as Response;
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      via: string;
      freshBills: Array<{ tx_hash?: string; bill_id?: string | null; creator: string }>;
    };
    expect(body.via).toBe("chain");
    expect(getLogsSpecs).toHaveLength(1);
    expect(getLogsSpecs[0]).not.toHaveProperty("address");
    expect(getLogsSpecs[0].topics).toEqual([TOPIC_BILL_INIT]);
    expect(body.freshBills).toEqual([
      {
        tx_hash: TX,
        bill_id: BILL,
        creator: OWNER,
        amount_units: 0,
        legs: [{ who: OWNER, role: "creator" }],
      },
    ]);
  });
});

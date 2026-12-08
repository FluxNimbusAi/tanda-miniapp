// @vitest-environment node
// S30 (t_45c0cf5b) golden: /api/bill-status chain-status oracle wire contract.
// Zero network: @/lib/chainBill mocked. Pins (a) 400 rejection BEFORE any
// chain read, (b) the state ladder draft -> funded -> initiated ->
// fully_confirmed -> executable -> executed/refunded, (c) settled_units
// headline (trust-lane: money MOVED, not escrow left), (d) honest 502 with
// the narratable error when the RPC is unreachable. Contract-is-truth
// doctrine; posture mirrors /api/settlements goldens.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const BILL = "0xaabbccddeeff00112233445566778899aabbccdd";
const NOW = 1800000000;

type Settlement = {
  id?: string;
  initiated_at: number;
  settled_at: number;
  refunded?: boolean;
  expected_mask: string;
  confirmed_mask: string;
  total_amount: string;
};

const cfg = {
  escrow: "0",
  settlements: [] as Settlement[],
  window: BigInt(3600),
  asOf: 42,
  readFails: false,
  readError: undefined as string | undefined,
  snapStatus: null as string | null,
};
let chainReads = 0;

vi.mock("@/lib/snapshot", () => ({
  loadSnapshot: vi.fn(async () =>
    cfg.snapStatus
      ? {
          schema: "tanda-bill-snapshot/v1",
          as_of_block: cfg.asOf,
          generated_at: "2026-12-08T00:00:00Z",
          factory: "0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691",
          chain_id: 480,
          bills: [
            {
              bill_address: BILL,
              tx_hash: "0x01",
              user_op_hash: null,
              creator: BILL,
              status: cfg.snapStatus,
              token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
              seat_count: 2,
              created_at: "2026-12-08T00:00:00Z",
              legs: [],
            },
          ],
          settlements: [],
          seat_grants: [],
        }
      : null,
  ),
}));

vi.mock("@/lib/chainBill", () => ({
  readChainBill: vi.fn(async () => {
    chainReads += 1;
    if (cfg.readFails) throw new Error(cfg.readError ?? "rpc unreachable in tests");
    return {
      core: { escrow_balance: cfg.escrow, active_seats: 0, token: null },
      seats: [],
      settlements: cfg.settlements,
      as_of_block: cfg.asOf,
    };
  }),
  chainClient: vi.fn(() => ({
    getBlock: async () => ({ number: BigInt(cfg.asOf), timestamp: BigInt(NOW) }),
    readContract: async () => cfg.window,
  })),
  findExpiredRescueOnChain: vi.fn(async () => ({
    found: false,
    hasPulledRefund: false,
    paidTotal: BigInt(0),
    block: null,
    txHash: null,
  })),
  clearExpiredRescueMemo: vi.fn(),
}));

async function get(query: string): Promise<{ status: number; body: Record<string, unknown> }> {
  vi.resetModules();
  const { GET } = await import("../route");
  const req = {
    nextUrl: { searchParams: new URLSearchParams(query) },
  } as unknown as NextRequest;
  const res = (await GET(req)) as unknown as Response;
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

function one(over: Partial<Settlement>): Settlement[] {
  return [
    {
      id: "7",
      initiated_at: NOW - 10,
      settled_at: 0,
      refunded: false,
      expected_mask: "3",
      confirmed_mask: "0",
      total_amount: "5",
      ...over,
    },
  ];
}

beforeEach(() => {
  cfg.escrow = "0";
  cfg.settlements = [];
  cfg.window = BigInt(3600);
  cfg.readFails = false;
  cfg.readError = undefined;
  cfg.snapStatus = null;
  chainReads = 0;
});

describe("GET /api/bill-status", () => {
  it("rejects missing bill param with 400 before any chain read", async () => {
    const res = await get("");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid bill address");
    expect(chainReads).toBe(0);
  });

  it("rejects malformed bill address with 400", async () => {
    const res = await get("bill=0x123");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid bill address");
    expect(chainReads).toBe(0);
  });

  it("draft: no settlements, empty escrow", async () => {
    const res = await get(`bill=${BILL}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      exists: true,
      state: "draft",
      initiated: false,
      refundable: false,
      claimable: false,
      settlement_id: null,
      as_of_block: 42,
    });
    expect(res.body.amount_units).toBe("0");
  });

  it("funded: escrow without a settlement", async () => {
    cfg.escrow = "7";
    const res = await get(`bill=${BILL}`);
    expect(res.body.state).toBe("funded");
  });

  it("initiated: settlement opened, no confirmations", async () => {
    cfg.settlements = one({});
    const res = await get(`bill=${BILL}`);
    expect(res.body).toMatchObject({ state: "initiated", initiated: true, refundable: true });
  });

  it("fully_confirmed: masks match, window not yet elapsed", async () => {
    cfg.settlements = one({ confirmed_mask: "3" });
    const res = await get(`bill=${BILL}`);
    expect(res.body).toMatchObject({ state: "fully_confirmed", fully_confirmed: true, executable: false });
  });

  it("executable: fully confirmed and settlement window elapsed", async () => {
    cfg.settlements = one({ confirmed_mask: "3", initiated_at: NOW - 3601 });
    const res = await get(`bill=${BILL}`);
    expect(res.body).toMatchObject({ state: "executable", executable: true, refundable: true });
  });

  it("executed: settled bill is claimable, not refundable; headline is money moved", async () => {
    cfg.escrow = "0";
    cfg.settlements = one({ id: "9", settled_at: NOW - 5, total_amount: "10" });
    const res = await get(`bill=${BILL}`);
    expect(res.body).toMatchObject({
      state: "executed",
      settlement_id: "9",
      claimable: true,
      refundable: false,
      settled_units: 10,
      amount_units: "0",
    });
  });

  it("refunded: refund flag wins over settlement tail", async () => {
    cfg.settlements = one({ refunded: true, confirmed_mask: "3" });
    const res = await get(`bill=${BILL}`);
    expect(res.body).toMatchObject({ state: "refunded", claimable: false });
  });

  it("executable holds false while fully_confirmed_at + window has not elapsed even if initiated_at elapsed", async () => {
    cfg.settlements = [
      {
        id: "7",
        initiated_at: NOW - 4000,
        fully_confirmed_at: NOW - 100,
        settled_at: 0,
        refunded: false,
        expected_mask: "3",
        confirmed_mask: "3",
        total_amount: "5",
      } as Settlement,
    ];
    const res = await get(`bill=${BILL}`);
    expect(res.body).toMatchObject({ state: "fully_confirmed", executable: false });
  });

  it("executable turns true once fully_confirmed_at + window <= now", async () => {
    cfg.settlements = [
      {
        id: "7",
        initiated_at: NOW - 4000,
        fully_confirmed_at: NOW - 3601,
        settled_at: 0,
        refunded: false,
        expected_mask: "3",
        confirmed_mask: "3",
        total_amount: "5",
      } as Settlement,
    ];
    const res = await get(`bill=${BILL}`);
    expect(res.body).toMatchObject({ state: "executable", executable: true });
  });

  it("unreachable RPC degrades to 503 with the narratable error", async () => {
    cfg.readFails = true;
    const res = await get(`bill=${BILL}`);
    expect(res.status).toBe(503);
    expect(res.body.plane).toBe("degraded");
    expect(String(res.body.error)).toContain("rpc unreachable in tests");
  });

  it("sanitizes raw Alchemy URLs and multi-line stack traces from 503 JSON", async () => {
    cfg.readFails = true;
    cfg.readError =
      "HTTP request failed.\nURL: https://worldchain-mainnet.g.alchemy.com/public\nVersion: viem@2.45.3";
    const res = await get(`bill=${BILL}`);
    expect(res.status).toBe(503);
    expect(res.body.plane).toBe("degraded");
    expect(String(res.body.error)).not.toMatch(/alchemy|http|viem@/i);
    expect(String(res.body.error)).toContain("World Chain RPC temporarily unavailable");
  });

  it("expired rescue (D1): drained 0-settlement bill with snapshot status=refunded returns state=refunded", async () => {
    cfg.escrow = "0";
    cfg.settlements = [];
    cfg.snapStatus = "refunded";
    const res = await get(`bill=${BILL}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      state: "refunded",
      refunded: true,
      refundable: false,
      claimable: false,
    });
  });

  it("recurring bill: live funded escrow overrides stale refunded snapshot", async () => {
    cfg.escrow = "100000";
    cfg.settlements = [];
    cfg.snapStatus = "refunded";
    const res = await get(`bill=${BILL}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      state: "funded",
      refunded: false,
    });
  });
});

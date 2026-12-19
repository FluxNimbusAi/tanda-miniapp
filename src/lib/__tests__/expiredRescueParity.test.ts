// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { encodeAbiParameters, keccak256, pad, toBytes } from "viem";

const BILL_CD = "0xcdcf3689dcd5ec478967a757e48945f38ae2d733" as const;
const BILL_40 = "0x409553ad09660a2b500be7bef563158e0d714f7f" as const;
const BILL_5E = "0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f" as const;
const CALLER = "0x1111111111111111111111111111111111111111" as const;
const NOW = 1800000000;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.doUnmock("@/lib/chainBill");
  vi.doUnmock("@/lib/snapshot");
});

describe("findExpiredRescueOnChain + self-rescue parity (tanda#366)", () => {
  it("scans newest-first <=100-block chunks, memoizes hits, and clears memo on demand", async () => {
    vi.resetModules();
    const { findExpiredRescueOnChain, clearExpiredRescueMemo } = await import(
      "../chainBill"
    );
    clearExpiredRescueMemo();

    const pulledTopic = keccak256(toBytes("PulledRefunded(address,uint256)"));
    const rescueTopic = keccak256(
      toBytes("ExpiredRescueCompleted(address,uint256)"),
    );
    const callerTopic = pad(CALLER, { size: 32 });
    const paidData = encodeAbiParameters([{ type: "uint256" }], [BigInt(50000)]);
    const zeroData = encodeAbiParameters([{ type: "uint256" }], [BigInt(0)]);

    const requestedRanges: Array<[number, number]> = [];
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        method?: string;
        params?: Array<{ fromBlock: string; toBlock: string }>;
      };
      if (body.method === "eth_getLogs" && body.params?.[0]) {
        const lo = Number(body.params[0].fromBlock);
        const hi = Number(body.params[0].toBlock);
        expect(hi - lo + 1).toBeLessThanOrEqual(100);
        requestedRanges.push([lo, hi]);
        if (lo <= 38699050 && 38699050 <= hi) {
          return Response.json({
            jsonrpc: "2.0",
            id: 1,
            result: [
              {
                blockNumber: "0x" + (38699050).toString(16),
                transactionHash: "0x" + "aa".repeat(32),
                data: paidData,
                topics: [pulledTopic, callerTopic],
              },
              {
                blockNumber: "0x" + (38699050).toString(16),
                transactionHash: "0x" + "aa".repeat(32),
                data: paidData,
                topics: [rescueTopic, callerTopic],
              },
            ],
          });
        }
      }
      return Response.json({ jsonrpc: "2.0", id: 1, result: [] });
    });
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    const first = await findExpiredRescueOnChain(BILL_CD, 38699800, 38690910);
    expect(first).toEqual({
      found: true,
      hasPulledRefund: true,
      paidTotal: BigInt(50000),
      block: 38699050,
      txHash: "0x" + "aa".repeat(32),
    });
    // First wave of 12 chunks covers 38699800..38698601 and stops immediately.
    expect(requestedRanges.length).toBeLessThanOrEqual(12);
    expect(requestedRanges[0]?.[1]).toBe(38699800);

    const callsAfterFirst = fetchMock.mock.calls.length;
    const second = await findExpiredRescueOnChain(BILL_CD, 38699800, 38690910);
    expect(second).toEqual(first);
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);

    clearExpiredRescueMemo(BILL_CD);
    const fetchZero = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        method?: string;
        params?: Array<{ fromBlock: string; toBlock: string }>;
      };
      if (body.method === "eth_getLogs" && body.params?.[0]) {
        const lo = Number(body.params[0].fromBlock);
        const hi = Number(body.params[0].toBlock);
        if (lo <= 38699073 && 38699073 <= hi) {
          return Response.json({
            jsonrpc: "2.0",
            id: 1,
            result: [
              {
                blockNumber: "0x" + (38699073).toString(16),
                transactionHash: "0x" + "bb".repeat(32),
                data: zeroData,
                topics: [rescueTopic, callerTopic],
              },
            ],
          });
        }
      }
      return Response.json({ jsonrpc: "2.0", id: 1, result: [] });
    });
    vi.stubGlobal("fetch", fetchZero as unknown as typeof fetch);

    const zeroProbe = await findExpiredRescueOnChain(BILL_40, 38699800, 38690910);
    expect(zeroProbe).toEqual({
      found: true,
      hasPulledRefund: false,
      paidTotal: BigInt(0),
      block: 38699073,
      txHash: "0x" + "bb".repeat(32),
    });
  });

  it("GET /api/bill-status distinguishes paid self-rescue (refunded) vs $0 expired closeout (rescue_closed)", async () => {
    const clearMock = vi.fn();
    let probeReply = {
      found: true,
      hasPulledRefund: true,
      paidTotal: BigInt(50000),
      block: 38699050,
      txHash: "0x" + "aa".repeat(32),
    };
    let escrowVal = "0";
    let settlementsVal: unknown[] = [];

    vi.resetModules();
    vi.doMock("@/lib/snapshot", () => ({
      loadSnapshot: vi.fn(async () => ({
        schema: "tanda-bill-snapshot/v1",
        as_of_block: 38690910,
        generated_at: "2026-12-08T08:11:11Z",
        factory: "0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691",
        chain_id: 480,
        bills: [
          {
            bill_address: BILL_CD,
            tx_hash: "0x01",
            user_op_hash: null,
            creator: CALLER,
            status: "draft",
            token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
            seat_count: 1,
            created_at: "2026-12-04T00:00:00Z",
            legs: [],
          },
          {
            bill_address: BILL_40,
            tx_hash: "0x02",
            user_op_hash: null,
            creator: CALLER,
            status: "draft",
            token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
            seat_count: 1,
            created_at: "2026-12-04T00:00:00Z",
            legs: [],
          },
        ],
        settlements: [],
        seat_grants: [],
      })),
    }));
    vi.doMock("@/lib/chainBill", () => ({
      readChainBill: vi.fn(async () => ({
        core: { escrow_balance: escrowVal, active_seats: 1, token: null },
        seats: [],
        settlements: settlementsVal,
        as_of_block: 38699800,
      })),
      chainClient: vi.fn(() => ({
        getBlock: async () => ({ number: BigInt(38699800), timestamp: BigInt(NOW) }),
        readContract: async ({ functionName }: { functionName: string }) => {
          if (functionName === "expiresAt") return BigInt(NOW - 3600);
          if (functionName === "SETTLEMENT_WINDOW") return BigInt(3600);
          if (functionName === "MAX_HOLD") return BigInt(259200);
          return BigInt(0);
        },
      })),
      findExpiredRescueOnChain: vi.fn(async () => probeReply),
      clearExpiredRescueMemo: clearMock,
    }));

    const { GET } = await import("../../app/api/bill-status/route");

    const rCd = await GET({
      nextUrl: { searchParams: new URLSearchParams(`bill=${BILL_CD}`) },
    } as unknown as NextRequest);
    const bodyCd = (await rCd.json()) as Record<string, unknown>;
    expect(bodyCd).toMatchObject({
      state: "refunded",
      refunded: true,
      rescue_closed: false,
    });

    probeReply = {
      found: true,
      hasPulledRefund: false,
      paidTotal: BigInt(0),
      block: 38699073,
      txHash: "0x" + "bb".repeat(32),
    };
    const r40 = await GET({
      nextUrl: { searchParams: new URLSearchParams(`bill=${BILL_40}`) },
    } as unknown as NextRequest);
    const body40 = (await r40.json()) as Record<string, unknown>;
    expect(body40).toMatchObject({
      state: "draft",
      refunded: false,
      rescue_closed: true,
    });

    escrowVal = "50000";
    settlementsVal = [];
    // O3-N1b lockstep (t_9d121171): the terminal-receipt memo is module state
    // and scenario 1 memoized BILL_CD as refunded (contract-terminal); this
    // scenario re-derives the SAME bill under mutated chain inputs, so re-import
    // the route cold (fresh memo) - the bill-status golden lane resetModules
    // discipline. Production law unchanged: terminal states never regress, so
    // the memo never serves stale truth.
    vi.resetModules();
    const { GET: GET3 } = await import("../../app/api/bill-status/route");
    const rFunded = await GET3({
      nextUrl: { searchParams: new URLSearchParams(`bill=${BILL_CD}`) },
    } as unknown as NextRequest);
    const bodyFunded = (await rFunded.json()) as Record<string, unknown>;
    expect(bodyFunded.state).toBe("funded");
    expect(bodyFunded.refunded).toBe(false);
    expect(clearMock).toHaveBeenCalledWith(BILL_CD);
  });

  it("GET /api/settlements synthesizes real rescue events from reverse chain scan", async () => {
    let probeReply = {
      found: true,
      hasPulledRefund: true,
      paidTotal: BigInt(50000),
      block: 38699050,
      txHash: "0x" + "aa".repeat(32),
    };

    vi.resetModules();
    vi.doMock("@/lib/snapshot", () => ({
      loadSnapshot: vi.fn(async () => null),
    }));
    vi.doMock("@/lib/chainBill", () => ({
      readChainBill: vi.fn(async () => ({
        core: { owner: CALLER, token: null, escrow_balance: "0", active_seats: 1, seat_count: 1 },
        seats: [],
        settlements: [],
        events: [],
        source: "chain",
        as_of_block: 38699800,
      })),
      probeChainSettlements: vi.fn(async () => ({ rows: [], chain_more: false })),
      compareIndexChain: vi.fn(() => []),
      findExpiredRescueOnChain: vi.fn(async () => probeReply),
      clearExpiredRescueMemo: vi.fn(),
    }));

    const { GET } = await import("../../app/api/settlements/route");

    const rCd = await GET({
      nextUrl: new URL(`http://localhost/api/settlements?bill=${BILL_CD}`),
    } as unknown as NextRequest);
    const bCd = (await rCd.json()) as {
      total_events: number;
      events: Array<{ event: string; block: number; tx_hash?: string | null }>;
    };
    expect(bCd.total_events).toBe(3);
    expect(bCd.events.map((e) => e.event)).toEqual([
      "EscrowFunded",
      "PulledRefunded",
      "ExpiredRescueCompleted",
    ]);
    expect(bCd.events[2]?.block).toBe(38699050);

    probeReply = {
      found: true,
      hasPulledRefund: false,
      paidTotal: BigInt(0),
      block: 38699073,
      txHash: "0x" + "bb".repeat(32),
    };
    const r40 = await GET({
      nextUrl: new URL(`http://localhost/api/settlements?bill=${BILL_40}`),
    } as unknown as NextRequest);
    const b40 = (await r40.json()) as {
      total_events: number;
      events: Array<{ event: string; amount?: string | null }>;
    };
    expect(b40.total_events).toBe(1);
    expect(b40.events.map((e) => e.event)).toEqual(["ExpiredRescueCompleted"]);
    expect(b40.events[0]?.amount).toBe("0");
  });

  it("GET /api/live-status unions snapshot resolved bills with live executed/paid-rescue window logs", async () => {
    vi.resetModules();
    const BILL_LEGACY = "0xc0901cfd785c31dcb7c4f93620f46ead11910222";
    vi.doMock("@/lib/snapshot", () => ({
      loadSnapshot: vi.fn(async () => ({
        schema: "tanda-bill-snapshot/v1",
        as_of_block: 38690910,
        generated_at: "2026-12-08T08:11:11Z",
        factory: "0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691",
        chain_id: 480,
        bills: [
          {
            bill_address: BILL_LEGACY,
            tx_hash: "0x01",
            user_op_hash: null,
            creator: CALLER,
            status: "executed",
            token: null,
            seat_count: 2,
            created_at: "2026-12-04T00:00:00Z",
            legs: [],
          },
          {
            bill_address: BILL_5E,
            tx_hash: "0x02",
            user_op_hash: null,
            creator: CALLER,
            status: "initiated",
            token: null,
            seat_count: 2,
            created_at: "2026-12-04T00:00:00Z",
            legs: [],
          },
        ],
        settlements: [],
        seat_grants: [],
      })),
    }));

    const initTopic = keccak256(toBytes("BillInitialized(address,address)"));
    const settledTopic = keccak256(toBytes("SettlementExecuted(uint256,uint256,uint64)"));
    const rescueTopic = keccak256(toBytes("ExpiredRescueCompleted(address,uint256)"));

    const paidHex = encodeAbiParameters([{ type: "uint256" }], [BigInt(50000)]);
    const zeroHex = encodeAbiParameters([{ type: "uint256" }], [BigInt(0)]);

    let emittedLogs = false;
    const fetchStub = vi.fn(async (url: unknown, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("/health")) throw new Error("indexer offline");
      const rpcReq = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
      if (rpcReq.method === "eth_blockNumber") {
        return Response.json({ jsonrpc: "2.0", id: 1, result: "0x" + (38699800).toString(16) });
      }
      if (rpcReq.method === "eth_getLogs") {
        if (!emittedLogs) {
          emittedLogs = true;
          return Response.json({
            jsonrpc: "2.0",
            id: 1,
            result: [
              { address: BILL_5E, topics: [initTopic], data: "0x" },
              { address: BILL_CD, topics: [initTopic], data: "0x" },
              { address: BILL_5E, topics: [settledTopic], data: "0x" },
              // duplicate settled event for same legacy bill should not double-count
              { address: BILL_LEGACY, topics: [settledTopic], data: "0x" },
              { address: BILL_CD, topics: [rescueTopic], data: paidHex },
              // $0 closed draft should not inflate bills_resolved
              { address: BILL_40, topics: [rescueTopic], data: zeroHex },
            ],
          });
        }
        return Response.json({ jsonrpc: "2.0", id: 1, result: [] });
      }
      return Response.json({ jsonrpc: "2.0", id: 1, result: null });
    });
    vi.stubGlobal("fetch", fetchStub as unknown as typeof fetch);

    const { GET } = await import("../../app/api/live-status/route");
    const res = await GET({} as never);
    const body = (await res.json()) as Record<string, unknown>;
    expect(res.status).toBe(200);
    expect(body.source).toBe("chain");
    // Union of snapshot executed (BILL_LEGACY) + live settled (BILL_5E) + live paid rescue (BILL_CD) = 3
    expect(body.bills_resolved).toBe(3);
  });
});

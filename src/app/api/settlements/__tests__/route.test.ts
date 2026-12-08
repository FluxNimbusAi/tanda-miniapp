// M4-2 issue #19 SR-RV-A1: /api/settlements proxy tests. Zero network:
// global fetch is stubbed; we pin (a) 400 rejection BEFORE any upstream call,
// (b) exact upstream URL shape incl. default page=1 and page passthrough,
// (c) byte-passthrough of the indexer payload, (d) upstream 400 forwarding,
// (e) empty-bill [] rows at 200, (f) indexer-down degradation to [] rows
// (200, indexed:false) — never an error state.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

type FeedBody = {
  bill?: string;
  page?: number;
  page_size?: number;
  total_settlements?: number;
  total_events?: number;
  settlements?: unknown[];
  events?: unknown[];
  indexed?: boolean;
  blockNumber?: number | null;
  indexedAt?: string | null;
  source?: string;
  integrity?: { status?: string; mismatches?: string[] };
  ok?: boolean;
  error?: string;
  note?: string;
};

const BILL = "0xaabbccddeeff00112233445566778899aabbccd0";
const IDX = "http://idx.test";

// UGLY-1: the route now falls through to the Direct-Truth chain read. Mock it
// so the suite stays zero-network; default impl REJECTS (full-degradation path).
const snapCfg = { status: null as string | null };
vi.mock('@/lib/snapshot', () => ({
  loadSnapshot: vi.fn(async () =>
    snapCfg.status
      ? {
          schema: 'tanda-bill-snapshot/v1',
          as_of_block: 38666680,
          generated_at: '2026-12-08T00:00:00Z',
          factory: '0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691',
          chain_id: 480,
          bills: [
            {
              bill_address: BILL,
              tx_hash: '0x01',
              user_op_hash: null,
              creator: BILL,
              status: snapCfg.status,
              token: '0x79a02482a880bce3f13e09da970dc34db4cd24d1',
              seat_count: 2,
              created_at: '2026-12-08T00:00:00Z',
              legs: [],
            },
          ],
          settlements: [],
          seat_grants: [],
        }
      : null,
  ),
}));

vi.mock('@/lib/chainBill', () => ({
  readChainBill: vi.fn(async () => {
    throw new Error('chain blocked in tests');
  }),
  probeChainSettlements: vi.fn(async () => ({ rows: [], chain_more: false })),
  compareIndexChain: vi.fn(() => [] as string[]),
  findExpiredRescueOnChain: vi.fn(async () => ({
    found: false,
    hasPulledRefund: false,
    paidTotal: BigInt(0),
    block: null,
    txHash: null,
  })),
  clearExpiredRescueMemo: vi.fn(),
}));
const FAKE_CHAIN = {
  core: {
    owner: "0x0000000000000000000000000000000000000001",
    token: null,
    escrow_balance: "5",
    active_seats: 2,
    seat_count: 2,
  },
  seats: [],
  settlements: [],
  events: [{ event: "EscrowFunded", block: 1, amount: "5" }],
  source: "chain" as const,
  as_of_block: 1,
};

async function getRoute(
  query: string,
): Promise<{ status: number; body: FeedBody }> {
  process.env.BILL_INDEX_URL = IDX;
  vi.resetModules();
  const { GET } = await import("../route");
  const req = {
    nextUrl: new URL(`http://localhost/api/settlements${query}`),
  } as unknown as NextRequest;
  const res = (await GET(req)) as unknown as Response;
  return { status: res.status, body: (await res.json()) as FeedBody };
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(JSON.stringify({ ok: true, echoed: url }), {
          status: 200,
        }),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

// ENGINE-97 (t_b9632c0f): getRoute() sets BILL_INDEX_URL; clear in afterAll so
// a recycled worker cannot leak the fake proxy URL into the next test file.
afterAll(() => {
  delete process.env.BILL_INDEX_URL;
});

describe("GET /api/settlements validation (no upstream touch)", () => {
  it("rejects malformed bill with 400", async () => {
    for (const q of [
      "",
      "?bill=",
      "?bill=nothex",
      "?bill=0x123",
      "?bill=" + BILL.slice(2),
    ]) {
      const r = await getRoute(q);
      expect(r.status, q).toBe(400);
      expect(r.body.error).toContain("0x + 40 hex");
    }
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
  it("rejects malformed page with 400", async () => {
    for (const p of ["0", "-1", "abc", "1.5", ""]) {
      const r = await getRoute(`?bill=${BILL}&page=${p}`);
      expect(r.status, p).toBe(400);
      expect(r.body.error).toContain("integer");
    }
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});

describe("GET /api/settlements proxy", () => {
  // PHASE 1C: the DEFAULT lane is chain — no indexer call is even attempted.
  it('chain primary (Phase 1C): default read serves chainBody, indexer untouched', async () => {
    const { readChainBill } = await import('@/lib/chainBill');
    vi.mocked(readChainBill).mockResolvedValueOnce(FAKE_CHAIN as never);
    const r = await getRoute(`?bill=${BILL}`);
    expect(r.status).toBe(200);
    expect(r.body.source).toBe('chain');
    expect(String(r.body.note)).toContain('chain primary (Phase 1C)');
    expect(r.body.blockNumber).toBe(FAKE_CHAIN.as_of_block); // trust envelope
    expect(typeof r.body.indexedAt).toBe('string');
    expect(vi.mocked(fetch).mock.calls.filter((c) => String(c[0]).startsWith(IDX))).toHaveLength(0);
  });

  it("builds canonical indexer URL (default page=1, passthrough otherwise)", async () => {
    const r = await getRoute(`?bill=${BILL.toUpperCase()}&source=indexer`);
    expect(r.status).toBe(200);
    let u = vi.mocked(fetch).mock.calls.at(-1)![0] as string;
    expect(u).toBe(`${IDX}/api/settlements?bill=${BILL}&page=1`);
    await getRoute(`?bill=${BILL}&page=7&source=indexer`);
    u = vi.mocked(fetch).mock.calls.at(-1)![0] as string;
    expect(u).toBe(`${IDX}/api/settlements?bill=${BILL}&page=7`);
  });
  it("passes indexer payload through byte-shape, incl. forwarded 400 and empty []", async () => {
    vi.mocked(fetch).mockImplementationOnce(
      async () =>
        new Response(
          JSON.stringify({
            bill: BILL,
            page: 2,
            page_size: 20,
            total_settlements: 0,
            total_events: 0,
            settlements: [],
            events: [],
          }),
          { status: 200 },
        ),
    );
    const r = await getRoute(`?bill=${BILL}&page=2&source=indexer`);
    expect([
      r.status,
      r.body.settlements,
      r.body.events,
      r.body.total_events,
    ]).toEqual([200, [], [], 0]);
    vi.mocked(fetch).mockImplementationOnce(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const f = await getRoute(`?bill=${BILL}&source=indexer`);
    expect(f.body.ok).toBe(true); // shape preserved, not re-wrapped
    vi.mocked(fetch).mockImplementationOnce(
      async () =>
        new Response(JSON.stringify({ error: "bad bill" }), { status: 400 }),
    );
    // UGLY-1 (t_b7c72897): non-OK indexer responses now fall through to the
    // Direct-Truth chain read instead of forwarding upstream status.
    const { readChainBill } = await import("@/lib/chainBill");
    vi.mocked(readChainBill).mockResolvedValueOnce(FAKE_CHAIN as never);
    const e = await getRoute(`?bill=${BILL}&source=indexer`);
    expect(e.status).toBe(200);
    expect(e.body.source).toBe("chain");
    expect(e.body.total_events).toBe(1);
  });
  it('OVERLAY-1: index-chain disagreement serves chain rows + DEFECT flag', async () => {
    vi.mocked(fetch).mockImplementationOnce(async () =>
      new Response(
        JSON.stringify({
          bill: BILL, page: 1, page_size: 20, total_settlements: 1, total_events: 0,
          settlements: [{ settlement_id: 0, total_amount: '999', settled_at: 0, claimed_count: 0, refunded: false }],
          events: [],
        }),
        { status: 200 },
      ),
    );
    const chainBill = await import('@/lib/chainBill');
    vi.mocked(chainBill.probeChainSettlements).mockResolvedValueOnce({
      rows: [{ id: 0, total_amount: '20000', settled_at: 1795303266, claimed_count: 2, refunded: false }],
      chain_more: false,
    } as never);
    vi.mocked(chainBill.compareIndexChain).mockReturnValueOnce([
      'settlement 0 total_amount index=999 chain=20000',
    ] as never);
    vi.mocked(chainBill.readChainBill).mockResolvedValueOnce(FAKE_CHAIN as never);
    const r = await getRoute(`?bill=${BILL}&source=indexer`);
    expect(r.status).toBe(200);
    expect(r.body.source).toBe('chain');
    expect((r.body as Record<string, unknown>).integrity).toEqual({
      status: 'DEFECT',
      mismatches: ['settlement 0 total_amount index=999 chain=20000'],
    });
  });
  it('OVERLAY-1: agreement passes through with integrity OK', async () => {
    vi.mocked(fetch).mockImplementationOnce(async () =>
      new Response(JSON.stringify({ bill: BILL, settlements: [], events: [], total_settlements: 0 }), { status: 200 }),
    );
    const r = await getRoute(`?bill=${BILL}&source=indexer`);
    expect(r.body.integrity).toEqual({ status: 'OK' });
  });
  it('degrades to [] rows (200) when indexer AND chain are both unreachable', async () => {
    snapCfg.status = null;
    vi.mocked(fetch).mockImplementationOnce(async () => {
      throw new TypeError("fetch failed: ECONNREFUSED");
    });
    // chain mock stays rejecting (default impl) -> full degradation path
    const r = await getRoute(`?bill=${BILL}&source=indexer`);
    expect(r.status).toBe(200);
    expect(r.body.settlements).toEqual([]);
    expect(r.body.events).toEqual([]);
    expect(r.body.indexed).toBe(false);
    expect(r.body.note).toContain("indexer unavailable");
  });
  it('synthesizes bounded ExpiredRescueCompleted for drained 0-settlement refunded snapshot bills (D1)', async () => {
    snapCfg.status = 'refunded';
    const { readChainBill } = await import('@/lib/chainBill');
    vi.mocked(readChainBill).mockResolvedValueOnce({
      ...FAKE_CHAIN,
      core: { ...FAKE_CHAIN.core, escrow_balance: '0' },
      events: [],
    } as never);
    const r = await getRoute(`?bill=${BILL}`);
    snapCfg.status = null;
    expect(r.status).toBe(200);
    expect(r.body.total_events).toBe(2);
    expect((r.body.events as Array<{ event: string; synthetic?: boolean }>).map((e) => e.event)).toEqual([
      'EscrowFunded',
      'ExpiredRescueCompleted',
    ]);
  });
});

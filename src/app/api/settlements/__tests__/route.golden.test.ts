// @vitest-environment node
// S31 (Flux build lane) golden: /api/settlements OVERLAY-1 law — on disagreement,
// CHAIN OVERRIDES. Pins the integrity-guard contract that plain proxy tests miss:
//   (a) guard runs on page 1 ONLY; page >= 2 is byte-passthrough with no probe;
//   (b) compareIndexChain empty -> indexer payload passthrough + integrity OK;
//   (c) mismatches -> chain body wins, integrity.status = DEFECT with the exact
//       mismatch list, HTTP 200 (never 5xx);
//   (d) guard itself failing (RPC down) NEVER fails the indexer path — degraded
//       passthrough without an integrity key;
//   (e) ?source=chain bypasses the indexer entirely: fetch never called.
// Zero network: global fetch stubbed, @/lib/chainBill mocked. Posture mirrors
// the S30 bill-status goldens (contract-is-truth doctrine).
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const BILL = '0xaabbccddeeff00112233445566778899aabbccd0';
const IDX = 'http://idx.test';

type FeedBody = {
  bill?: string;
  page?: number;
  settlements?: unknown[];
  integrity?: { status?: string; mismatches?: string[] };
  source?: string;
  note?: string;
  error?: string;
};

const cfg = {
  probe: [] as unknown[],
  diffs: [] as string[],
  guardFails: false,
  chainSettlements: [{ settlement_id: 1, settled_at: 1700000000, total_amount: '3' }],
};

vi.mock('@/lib/chainBill', () => ({
  readChainBill: vi.fn(async () => {
    if (cfg.guardFails) throw new Error('rpc unreachable in tests');
    return {
      settlements: cfg.chainSettlements,
      events: [],
      seats: [],
      core: { escrow_balance: '5' },
      as_of_block: 42,
    };
  }),
  probeChainSettlements: vi.fn(async () => {
    if (cfg.guardFails) throw new Error('rpc unreachable in tests');
    return { rows: cfg.probe, chain_more: false };
  }),
  compareIndexChain: vi.fn(() => cfg.diffs),
  findExpiredRescueOnChain: vi.fn(async () => ({
    found: false,
    hasPulledRefund: false,
    paidTotal: BigInt(0),
    block: null,
    txHash: null,
  })),
  clearExpiredRescueMemo: vi.fn(),
}));

async function get(query: string): Promise<{ status: number; body: FeedBody }> {
  process.env.BILL_INDEX_URL = IDX;
  const fetchImpl = vi.fn(async (url: string) =>
    Response.json({
      bill: BILL,
      page: Number(new URL(url).searchParams.get('page') ?? '1'),
      page_size: 20,
      total_settlements: 1,
      total_events: 0,
      settlements: [{ settlement_id: 1 }],
      events: [],
      indexed: true,
    }),
  ) as unknown as typeof fetch;
  vi.stubGlobal('fetch', fetchImpl);
  vi.resetModules();
  const { GET } = await import('../route');
  const req = { nextUrl: new URL(`http://localhost/api/settlements${query}`) } as unknown as NextRequest;
  const res = (await GET(req)) as unknown as Response;
  vi.unstubAllGlobals();
  return { status: res.status, body: (await res.json()) as FeedBody };
}

afterAll(() => {
  delete process.env.BILL_INDEX_URL;
});

beforeEach(() => {
  cfg.probe = [];
  cfg.diffs = [];
  cfg.guardFails = false;
});

describe('GET /api/settlements — OVERLAY-1 chain-overrides-index law', () => {
  it('page 1 + no mismatches -> passthrough with integrity:OK', async () => {
    const { status, body } = await get(`?bill=${BILL}&source=indexer`);
    expect(status).toBe(200);
    expect(body.integrity?.status).toBe('OK');
    expect(body.settlements).toEqual([{ settlement_id: 1 }]);
  });

  it('page 1 + mismatches -> CHAIN body wins, integrity DEFECT with exact list, 200', async () => {
    cfg.diffs = ['settlement 1: amount mismatch'];
    const { status, body } = await get(`?bill=${BILL}&source=indexer`);
    expect(status).toBe(200);
    expect(body.integrity?.status).toBe('DEFECT');
    expect(body.integrity?.mismatches).toEqual(['settlement 1: amount mismatch']);
    // chain override: the answer is the chain decode, not the indexer rows
    expect(body.source).toBe('chain');
    expect(body.settlements).toEqual(cfg.chainSettlements);
    expect(String(body.note)).toContain('integrity defect');
  });

  it('guard failure (RPC down) never fails the indexer path: degraded passthrough, no integrity key', async () => {
    cfg.guardFails = true;
    const { status, body } = await get(`?bill=${BILL}&source=indexer`);
    expect(status).toBe(200);
    expect(body.integrity).toBeUndefined();
    expect(body.settlements).toEqual([{ settlement_id: 1 }]);
  });

  it('guard runs on page 1 only: page 2 is pure byte-passthrough', async () => {
    const { status, body } = await get(`?bill=${BILL}&page=2&source=indexer`);
    expect(status).toBe(200);
    expect(body.page).toBe(2);
    expect(body.integrity).toBeUndefined();
  });

  it('?source=chain bypasses the indexer entirely: fetch never called', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    process.env.BILL_INDEX_URL = IDX;
    vi.stubGlobal('fetch', fetchImpl);
    vi.resetModules();
    const { GET } = await import('../route');
    const req = { nextUrl: new URL(`http://localhost/api/settlements?bill=${BILL}&source=chain`) } as unknown as NextRequest;
    const res = (await GET(req)) as unknown as Response;
    vi.unstubAllGlobals();
    expect(res.status).toBe(200);
    expect(fetchImpl).not.toHaveBeenCalled();
    const body = (await res.json()) as FeedBody;
    expect(body.source).toBe('chain');
  });

  it('malformed page rejected BEFORE any upstream call', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    process.env.BILL_INDEX_URL = IDX;
    vi.stubGlobal('fetch', fetchImpl);
    vi.resetModules();
    const { GET } = await import('../route');
    for (const q of [`?bill=${BILL}&page=0`, `?bill=${BILL}&page=-1`, `?bill=${BILL}&page=x`]) {
      const req = { nextUrl: new URL(`http://localhost/api/settlements${q}`) } as unknown as NextRequest;
      const res = (await GET(req)) as unknown as Response;
      expect(res.status).toBe(400);
    }
    vi.unstubAllGlobals();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

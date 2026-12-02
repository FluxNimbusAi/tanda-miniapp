// @vitest-environment node
// S32 (Flux build lane) golden: /api/seat-grants UGLY-1 chain-fallback law — when
// neither the indexer proxy nor the local sqlite lane answers, the route must
// answer from CHAIN STATE, never error. Pins the contract the proxy tests miss:
//   (a) 400-before-any-fetch: invalid bill param short-circuits before fetch or DB;
//   (b) degraded lane (no proxy, no DB) -> chain answer: source:"chain",
//       as_of_block pinned, nullifier vocabulary "chain:seat:<id>", INACTIVE seats
//       excluded, keys lowercased;
//   (c) both lanes dead -> 200 {grants:{}, indexed:false} with the two-error note —
//       never a 5xx;
//   (d) proxy-first law preserved at golden level: when BILL_INDEX_URL answers 200,
//       chain is NEVER consulted.
// Zero network: global fetch stubbed, @/lib/chainBill mocked. Posture mirrors the
// S30 bill-status and S31 settlements goldens (contract-is-truth doctrine).
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import type { NextRequest } from 'next/server';

const BILL = '0xaabbccddeeff00112233445566778899aabbccd0'; // deterministic 40-hex
const W1 = '0x1111111111111111111111111111111111111111';

type FeedBody = {
  grants?: Record<string, { nullifier?: string }>;
  indexed?: boolean;
  via?: string;
  source?: string;
  as_of_block?: number;
  note?: string;
  error?: string;
};

const cfg = {
  chainFails: false,
  seats: [
    { seat_id: 1, wallet: W1.toUpperCase(), active: true },
    { seat_id: 2, wallet: '0x2222222222222222222222222222222222222222', active: false },
  ],
};

vi.mock('@/lib/chainBill', () => ({
  readChainBill: vi.fn(async () => {
    if (cfg.chainFails) throw new Error('rpc unreachable in tests');
    return { seats: cfg.seats, as_of_block: 42 };
  }),
}));

const ORIG_DB_ENV = process.env.TANDA_INDEX_DB;
const ORIG_IDX_ENV = process.env.BILL_INDEX_URL;

async function get(query: string, fetchImpl: unknown): Promise<{ status: number; body: FeedBody }> {
  // Point the local lane at a non-existent DB so only the chain rung can answer.
  process.env.TANDA_INDEX_DB = path.join(process.cwd(), '__s32_missing_fixture.db');
  vi.stubGlobal('fetch', fetchImpl);
  vi.resetModules();
  const { GET } = await import('../route');
  const req = { nextUrl: new URL(`http://localhost/api/seat-grants${query}`) } as unknown as NextRequest;
  const res = (await GET(req)) as unknown as Response;
  return { status: res.status, body: (await res.json()) as FeedBody };
}

beforeEach(() => {
  cfg.chainFails = false;
  delete process.env.BILL_INDEX_URL;
});

afterAll(() => {
  vi.unstubAllGlobals();
  if (ORIG_DB_ENV === undefined) delete process.env.TANDA_INDEX_DB;
  else process.env.TANDA_INDEX_DB = ORIG_DB_ENV;
  if (ORIG_IDX_ENV === undefined) delete process.env.BILL_INDEX_URL;
  else process.env.BILL_INDEX_URL = ORIG_IDX_ENV;
});

describe('S32 golden — UGLY-1 chain fallback answers when proxy+DB are dead', () => {
  it('400 short-circuits before fetch and before any DB/chain call', async () => {
    const f = vi.fn() as unknown as typeof fetch;
    const { status, body } = await get('?bill=nope', f);
    expect(status).toBe(400);
    expect(body.error).toBeTruthy();
    expect(f).not.toHaveBeenCalled();
  });

  it('degraded lane -> chain answer: source=chain, as_of_block, active-only seats, lowercase keys', async () => {
    const f = vi.fn() as unknown as typeof fetch;
    const { status, body } = await get(`?bill=${BILL}`, f);
    expect(status).toBe(200);
    expect(body.source).toBe('chain');
    expect(body.indexed).toBe(false);
    expect(body.as_of_block).toBe(42);
    expect(body.grants?.[W1]).toEqual({ nullifier: 'chain:seat:1' });
    // inactive seat excluded; keys never emitted uppercase
    expect(Object.keys(body.grants ?? {})).toEqual([W1]);
    // local lane dead -> fetch never called
    expect(f).not.toHaveBeenCalled();
  });

  it('both lanes dead -> 200 empty grants + two-error note, never 5xx', async () => {
    cfg.chainFails = true;
    const f = vi.fn() as unknown as typeof fetch;
    const { status, body } = await get(`?bill=${BILL}`, f);
    expect(status).toBe(200);
    expect(body.grants).toEqual({});
    expect(body.indexed).toBe(false);
    expect(String(body.note)).toContain('index db unavailable');
    expect(String(body.note)).toContain('chain: rpc unreachable in tests');
  });

  it('proxy-first law intact: proxy 200 wins and chain is never consulted', async () => {
    const f = vi.fn(async () => Response.json({ grants: { [W1.toUpperCase()]: { nullifier: 'n1' } } })) as unknown as typeof fetch;
    process.env.BILL_INDEX_URL = 'http://idx.test';
    const { status, body } = await get(`?bill=${BILL}`, f);
    expect(status).toBe(200);
    expect(body.via).toBe('indexer-http');
    expect(body.grants?.[W1]).toEqual({ nullifier: 'n1' });
    expect(body.source).toBeUndefined(); // chain rung untouched when proxy answers
  });
});

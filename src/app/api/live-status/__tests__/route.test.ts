// W2.5-3 /api/live-status proxy contract (browser Explorer status strip):
// (a) health passthrough gains indexed:true + source:'live' + as_of (KAIZEN-8
// stamps every live read), (b) non-200 upstream degrades to {indexed:false}
// at 200, (c) fetch throw degrades the same way, (d) a warm instance holding
// a last-known-good snapshot replays it tagged {source:'cache', stale:true,
// as_of} instead of pretending offline. The Explorer must never observe an
// error state. Zero network: fetch stubbed.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Body = Record<string, unknown>;
const NO_REQ = {} as NextRequest;

async function getRoute(): Promise<{ status: number; body: Body }> {
  process.env.BILL_INDEX_URL = 'http://idx.test';
  vi.resetModules();
  const { GET } = await import('../route');
  const res = (await GET(NO_REQ)) as unknown as Response;
  return { status: res.status, body: (await res.json()) as Body };
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => vi.unstubAllGlobals());

// ENGINE-97 (t_b9632c0f): getRoute() sets BILL_INDEX_URL; clear in afterAll so
// a recycled worker cannot leak the fake proxy URL into the next test file.
afterAll(() => {
  delete process.env.BILL_INDEX_URL;
  delete process.env.WORLDCHAIN_RPC_URL;
  delete process.env.WORLDCHAIN_RPC_URLS;
  vi.useRealTimers();
});

describe('GET /api/live-status', () => {
  it('passes the health body through and flags indexed:true on status ok', async () => {
    const seen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        seen.push(url);
        return new Response(
          JSON.stringify({ status: 'ok', chain_id: 4801, bills_indexed: 18 }),
          { status: 200 },
        );
      }),
    );
    const { status, body } = await getRoute();
    expect(status).toBe(200);
    expect(body).toEqual({
      status: 'ok',
      chain_id: 4801,
      bills_indexed: 18,
      indexed: true,
      source: 'live',
      as_of: expect.any(Number),
      // PHASE 1C: :8096 answers only as the WARM FALLBACK after the chain
      // probe fails — the envelope is honestly stamped degraded.
      chainId: expect.any(Number),
      blockNumber: null,
      indexedAt: expect.any(String),
      note: 'chain plane unreachable; warm indexer fallback',
    });
    expect(String(body.note)).not.toContain(':8096');
    expect(seen[0]).not.toBe('http://idx.test/health'); // chain probed FIRST
    expect(seen).toContain('http://idx.test/health');
  });

  // PHASE 1C: the direct chain read is the PRIMARY rung — tip + getLogs answer
  // before any :8096 call; a healthy indexer merely ENRICHES (indexer_live).
  it('chain primary: RPC tip lands envelope blockNumber, indexer only enriches', async () => {
    process.env.WORLDCHAIN_RPC_URL = 'http://rpc.test';
    delete process.env.WORLDCHAIN_RPC_URLS;
    process.env.BILL_INDEX_URL = 'http://idx.test';
    vi.resetModules();
    const { GET } = await import('../route');
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { body?: string }) => {
      if (url === 'http://rpc.test') {
        const m = (JSON.parse(String(init?.body)) as { method: string }).method;
        return new Response(
          JSON.stringify(m === 'eth_blockNumber' ? { result: '0x2710' } : { result: [] }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ status: 'ok', chain_id: 4801, bills_indexed: 18 }), { status: 200 });
    }));
    const res = (await GET(NO_REQ)) as unknown as Response;
    const body = (await res.json()) as Body;
    expect(res.status).toBe(200);
    expect(body.source).toBe('chain');
    expect(body.indexed).toBe(true);
    expect(body.blockNumber).toBe(10000); // envelope = chain tip, not server clock
    expect(typeof body.indexedAt).toBe('string');
    expect(((body as { indexer_live?: { status?: string } }).indexer_live || {}).status).toBe('ok');
  });

  it('upstream non-200 degrades to indexed:false at 200', async () => {
    delete process.env.WORLDCHAIN_RPC_URLS;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('boom', { status: 503 })),
    );
    const { status, body } = await getRoute();
    expect(status).toBe(200);
    expect(body.indexed).toBe(false);
    expect(String(body.note)).toContain('503');
  });

  it('indexer-down (fetch throw) degrades to indexed:false at 200', async () => {
    delete process.env.WORLDCHAIN_RPC_URLS;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('connect ECONNREFUSED 127.0.0.1:8096');
      }),
    );
    const { status, body } = await getRoute();
    expect(status).toBe(200);
    expect(body.indexed).toBe(false);
    expect(String(body.note)).toContain('both planes unavailable');
    expect(String(body.note)).not.toContain(':8096');
    expect(String(body.note)).not.toContain('127.0.0.1');
  });

  it('warm instance replays last-known-good tagged + timestamped when the indexer dies', async () => {
    delete process.env.WORLDCHAIN_RPC_URLS;
    process.env.BILL_INDEX_URL = 'http://idx.test';
    vi.resetModules();
    const { GET } = await import('../route');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ status: 'ok', chain_id: 4801, bills_indexed: 18 }),
          { status: 200 },
        ),
      ),
    );
    const live = (await (await GET(NO_REQ)).json()) as Body;
    expect(live.indexed).toBe(true);
    expect(live.source).toBe('live');
    // Same module instance; upstream now unreachable.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    const res = await GET(NO_REQ);
    const body = (await res.json()) as Body;
    expect(res.status).toBe(200);
    expect(body).toEqual({
      status: 'ok',
      chain_id: 4801,
      bills_indexed: 18,
      indexed: false,
      source: 'cache',
      stale: true,
      as_of: live.as_of,
      chainId: expect.any(Number),
      blockNumber: null,
      indexedAt: expect.any(String),
      note: 'indexer unreachable; showing last-known-good',
    });
  });

  it('fails over across fallback RPCs when primary returns 429', async () => {
    process.env.WORLDCHAIN_RPC_URL = 'http://rpc1.test';
    process.env.WORLDCHAIN_RPC_URLS = 'http://rpc2.test';
    process.env.BILL_INDEX_URL = 'http://idx.test';
    vi.resetModules();
    const { GET } = await import('../route');
    const rpcCalls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: { body?: string }) => {
        if (url === 'http://rpc1.test') {
          rpcCalls.push(url);
          return new Response('rate limited', { status: 429 });
        }
        if (url === 'http://rpc2.test') {
          rpcCalls.push(url);
          const m = (JSON.parse(String(init?.body)) as { method: string }).method;
          return new Response(
            JSON.stringify(m === 'eth_blockNumber' ? { result: '0x2711' } : { result: [] }),
            { status: 200 },
          );
        }
        return new Response('unavailable', { status: 503 });
      }),
    );
    const res = await GET(NO_REQ);
    const body = (await res.json()) as Body;
    expect(res.status).toBe(200);
    expect(body.source).toBe('chain');
    expect(body.indexed).toBe(true);
    expect(body.blockNumber).toBe(10001);
    expect(rpcCalls[0]).toBe('http://rpc1.test');
    expect(rpcCalls).toContain('http://rpc2.test');
  });

  it('serves 20s chainMemo without re-hitting RPC or indexer inside TTL', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T00:00:00Z'));
    process.env.WORLDCHAIN_RPC_URL = 'http://rpc.test';
    delete process.env.WORLDCHAIN_RPC_URLS;
    process.env.BILL_INDEX_URL = 'http://idx.test';
    vi.resetModules();
    const { GET } = await import('../route');
    const fetchMock = vi.fn(async (url: string, init?: { body?: string }) => {
      if (url === 'http://rpc.test') {
        const m = (JSON.parse(String(init?.body)) as { method: string }).method;
        return new Response(
          JSON.stringify(m === 'eth_blockNumber' ? { result: '0x2710' } : { result: [] }),
          { status: 200 },
        );
      }
      return new Response('unavailable', { status: 503 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const first = (await (await GET(NO_REQ)).json()) as Body;
    expect(first.source).toBe('chain');
    const callsAfterFirst = fetchMock.mock.calls.length;

    vi.advanceTimersByTime(5_000);
    const second = (await (await GET(NO_REQ)).json()) as Body;
    expect(second).toEqual(first);
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);
    vi.useRealTimers();
  });

  it('populates lkg from healthy chain reads and replays stale cache when both planes die post-TTL', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T00:00:00Z'));
    process.env.WORLDCHAIN_RPC_URL = 'http://rpc.test';
    delete process.env.WORLDCHAIN_RPC_URLS;
    process.env.BILL_INDEX_URL = 'http://idx.test';
    vi.resetModules();
    const { GET } = await import('../route');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: { body?: string }) => {
        if (url === 'http://rpc.test') {
          const m = (JSON.parse(String(init?.body)) as { method: string }).method;
          return new Response(
            JSON.stringify(m === 'eth_blockNumber' ? { result: '0x2712' } : { result: [] }),
            { status: 200 },
          );
        }
        // Loopback indexer unreachable on Vercel
        throw new TypeError('fetch failed');
      }),
    );
    const first = (await (await GET(NO_REQ)).json()) as Body;
    expect(first.source).toBe('chain');
    expect(first.indexed).toBe(true);

    // Expire 20s chainMemo, then take both RPC and indexer offline
    vi.advanceTimersByTime(25_000);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    const stale = (await (await GET(NO_REQ)).json()) as Body;
    expect(stale.source).toBe('cache');
    expect(stale.stale).toBe(true);
    expect(stale.indexed).toBe(false);
    expect(stale.bills_indexed).toBe(first.bills_indexed);
    expect(stale.as_of).toBe(first.as_of);
    vi.useRealTimers();
  });
});

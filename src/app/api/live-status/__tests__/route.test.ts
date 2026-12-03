// W2.5-3 /api/live-status proxy contract (browser Explorer status strip):
// (a) health passthrough gains indexed:true + source:'live' + as_of (KAIZEN-8
// stamps every live read), (b) non-200 upstream degrades to {indexed:false}
// at 200, (c) fetch throw degrades the same way, (d) a warm instance holding
// a last-known-good snapshot replays it tagged {source:'cache', stale:true,
// as_of} instead of pretending offline. The Explorer must never observe an
// error state. Zero network: fetch stubbed.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Body = Record<string, unknown>;

async function getRoute(): Promise<{ status: number; body: Body }> {
  process.env.BILL_INDEX_URL = 'http://idx.test';
  vi.resetModules();
  const { GET } = await import('../route');
  const res = (await GET()) as unknown as Response;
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
      note: 'chain plane unreachable; :8096 warm fallback',
    });
    expect(seen[0]).not.toBe('http://idx.test/health'); // chain probed FIRST
    expect(seen).toContain('http://idx.test/health');
  });

  // PHASE 1C: the direct chain read is the PRIMARY rung — tip + getLogs answer
  // before any :8096 call; a healthy indexer merely ENRICHES (indexer_live).
  it('chain primary: RPC tip lands envelope blockNumber, indexer only enriches', async () => {
    process.env.WORLDCHAIN_RPC_URL = 'http://rpc.test';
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
    const res = (await GET()) as unknown as Response;
    const body = (await res.json()) as Body;
    expect(res.status).toBe(200);
    expect(body.source).toBe('chain');
    expect(body.indexed).toBe(true);
    expect(body.blockNumber).toBe(10000); // envelope = chain tip, not server clock
    expect(typeof body.indexedAt).toBe('string');
    expect(((body as { indexer_live?: { status?: string } }).indexer_live || {}).status).toBe('ok');
  });

  it('upstream non-200 degrades to indexed:false at 200', async () => {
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
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    const { status, body } = await getRoute();
    expect(status).toBe(200);
    expect(body.indexed).toBe(false);
    expect(String(body.note)).toContain('both planes unavailable');
  });

  it('warm instance replays last-known-good tagged + timestamped when the indexer dies', async () => {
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
    const live = (await (await GET()).json()) as Body;
    expect(live.indexed).toBe(true);
    expect(live.source).toBe('live');
    // Same module instance; upstream now unreachable.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    const res = await GET();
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
});

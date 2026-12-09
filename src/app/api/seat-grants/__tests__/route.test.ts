// P0.3 API/UI integration tests (t_44ae186c): drive the real
// /api/seat-grants route against ephemeral node:sqlite fixture DBs, then run
// the response body through the resolver and render the badge via
// react-dom/server — pinning the whole chain from index rows to UI state.
// Runs in the default node env (vitest.config.ts); no jsdom needed because
// the UI leg asserts on server-rendered HTML strings.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { NextRequest } from 'next/server';

import { resolveSeatVerification, verificationToFlag } from '@/lib/seatVerification';
import { SeatBadgeFromFlag } from '@/components/SeatBadge';

// Same guarded require pattern the route uses: @types/node ^20 has no
// node:sqlite typings and CI runs Node >= 22.5 where the module is present.
const nodeRequire = createRequire(import.meta.url);
type SqliteStmt = { run(...p: unknown[]): unknown; all(...p: unknown[]): unknown[] };
type SqliteDb = { exec(sql: string): void; prepare(sql: string): SqliteStmt; close(): void };
const { DatabaseSync } = nodeRequire('node:sqlite') as {
  DatabaseSync: new (file: string, opts?: { readOnly?: boolean }) => SqliteDb;
};

const BILL = '0xaabbccddeeff00112233445566778899aabbccd0';
const W1 = '0x1111111111111111111111111111111111111111';
const W2 = '0x2222222222222222222222222222222222222222';

type FeedBody = {
  grants?: Record<string, { nullifier?: string }>;
  indexed?: boolean;
  note?: string;
  error?: string;
};

// --- fixtures -------------------------------------------------------------
const dir = mkdtempSync(path.join(tmpdir(), 'tanda-seat-'));
// ENGINE-97 (t_b9632c0f): getRoute()/getProxied mutate TANDA_INDEX_DB;
// restore in afterAll so a recycled worker cannot leak temp fixtures.
const ORIG_DB_ENV = process.env.TANDA_INDEX_DB;
const LIVE_DB = path.join(dir, 'live.db');
const NOTABLE_DB = path.join(dir, 'no_table.db');
const MISSING_DB = path.join(dir, 'does-not-exist.db');

{
  const db = new DatabaseSync(LIVE_DB);
  db.exec(
    'CREATE TABLE seat_grants (bill_address TEXT, wallet_address TEXT, nullifier TEXT)',
  );
  // Stored fully uppercased on purpose: proves the route normalises BOTH
  // the query param and the row keys (lower(bill_address) match + toLowerCase
  // grant keys) end to end.
  db.prepare('INSERT INTO seat_grants VALUES (?, ?, ?)').run(
    BILL.toUpperCase(),
    W1.toUpperCase(),
    'nullifier-1',
  );
  db.close();
}
{
  const db = new DatabaseSync(NOTABLE_DB);
  db.exec('CREATE TABLE unrelated (x INTEGER)'); // seat_grants NOT built yet
  db.close();
}

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  if (ORIG_DB_ENV === undefined) delete process.env.TANDA_INDEX_DB;
  else process.env.TANDA_INDEX_DB = ORIG_DB_ENV;
  delete process.env.BILL_INDEX_URL;
});

/** Fresh route module instance per call (DEFAULT_DB is a module-load-time
 *  const), pointed at `dbFile` via TANDA_INDEX_DB, then GET `query`. */
async function getRoute(
  dbFile: string,
  query: string,
): Promise<{ status: number; body: FeedBody }> {
  process.env.TANDA_INDEX_DB = dbFile;
  vi.resetModules();
  const { GET } = await import('../route');
  const req = {
    nextUrl: new URL(`http://localhost/api/seat-grants${query}`),
  } as unknown as NextRequest;
  const res = (await GET(req)) as unknown as Response;
  return { status: res.status, body: (await res.json()) as FeedBody };
}

// --- API behaviour ---------------------------------------------------------
describe('GET /api/seat-grants — live index (verified + unverified seats)', () => {
  it('200 + indexed:true, lowercased grant keys, mixed-case row/param still match', async () => {
    const { status, body } = await getRoute(LIVE_DB, `?bill=${BILL.toUpperCase()}`);
    expect(status).toBe(200);
    expect(body.indexed).toBe(true);
    expect(body.grants?.[W1]).toEqual({ nullifier: 'nullifier-1' });
    // keys are emitted lowercase, never the raw uppercase row value
    expect(body.grants?.[W1.toUpperCase()]).toBeUndefined();
  });

  it('feed -> resolver: granted wallet verified, non-granted wallet unverified', async () => {
    const { body } = await getRoute(LIVE_DB, `?bill=${BILL}`);
    expect(resolveSeatVerification(body, W1)).toBe('verified');
    expect(resolveSeatVerification(body, W2)).toBe('unverified');
  });
});

describe('GET /api/seat-grants — missing verification data degrades, never errors', () => {
  it('seat_grants table missing -> 200 { grants:{}, indexed:false, note } -> unknown', async () => {
    const { status, body } = await getRoute(NOTABLE_DB, `?bill=${BILL}`);
    expect(status).toBe(200);
    expect(body.grants).toEqual({});
    expect(body.indexed).toBe(false);
    expect(String(body.note)).toContain('not built');
    expect(resolveSeatVerification(body, W1)).toBe('unknown');
  });

  it('DB file missing -> 200 indexed:false + unavailable note -> unknown', async () => {
    const { status, body } = await getRoute(MISSING_DB, `?bill=${BILL}`);
    expect(status).toBe(200);
    expect(body.indexed).toBe(false);
    expect(String(body.note)).toContain('index db unavailable');
    expect(resolveSeatVerification(body, W2)).toBe('unknown');
  });

  it('invalid or missing bill param -> 400 with error', async () => {
    for (const q of ['?bill=nope', '?bill=0x123', '?bill=' + '0'.repeat(44), '']) {
      const { status, body } = await getRoute(LIVE_DB, q);
      expect(status).toBe(400);
      expect(body.error).toBeTruthy();
    }
  });
});

// --- full-chain UI integration --------------------------------------------
describe('UI integration — badge renders from API-exposed verification status', () => {
  it('live feed + granted wallet -> verified chip', async () => {
    const { body } = await getRoute(LIVE_DB, `?bill=${BILL}`);
    const flag = verificationToFlag(resolveSeatVerification(body, W1));
    expect(flag).toBe(true);
    const html = renderToString(createElement(SeatBadgeFromFlag, { verified: flag }));
    expect(html).toContain('data-state="verified"');
    expect(html).toContain('World ID verified');
  });

  it('live feed + absent wallet -> unverified chip', async () => {
    const { body } = await getRoute(LIVE_DB, `?bill=${BILL}`);
    const flag = verificationToFlag(resolveSeatVerification(body, W2));
    expect(flag).toBe(false);
    const html = renderToString(createElement(SeatBadgeFromFlag, { verified: flag }));
    expect(html).toContain('data-state="unverified"');
    expect(html).toContain('Not verified');
  });

  it('degraded feed -> neutral unavailable chip (no crash, no blank)', async () => {
    const { body } = await getRoute(NOTABLE_DB, `?bill=${BILL}`);
    const flag = verificationToFlag(resolveSeatVerification(body, W1));
    expect(flag).toBeNull();
    const html = renderToString(createElement(SeatBadgeFromFlag, { verified: flag }));
    expect(html).toContain('data-state="unknown"');
    expect(html).toContain('Verification unavailable');
  });
});

// --- M4-1a (t_3aed711f, Flux GO 11-20): indexer HTTP proxy-first lane -------
describe('GET /api/seat-grants — BILL_INDEX_URL proxy (M4-1a)', () => {
  async function getProxied(url: string, fetchImpl: unknown, dbFile = LIVE_DB) {
    process.env.TANDA_INDEX_DB = dbFile;
    if (url) process.env.BILL_INDEX_URL = url;
    else delete process.env.BILL_INDEX_URL;
    vi.stubGlobal('fetch', fetchImpl);
    vi.resetModules();
    const { GET } = await import('../route');
    const req = { nextUrl: new URL(`http://localhost/api/seat-grants?bill=${BILL}`) } as unknown as NextRequest;
    const res = (await GET(req)) as unknown as Response;
    vi.unstubAllGlobals();
    delete process.env.BILL_INDEX_URL;
    return { status: res.status, body: (await res.json()) as FeedBody & { via?: string } };
  }
  const okFetch = (payload: unknown) =>
    vi.fn(async () => Response.json(payload as never)) as unknown as typeof fetch;

  it('proxy-first answer wins: keys lowercased, via:indexer-http, verified_at not forwarded', async () => {
    const f = okFetch({ grants: { [W1.toUpperCase()]: { nullifier: 'n1', verified_at: 'ts' } } });
    const { status, body } = await getProxied('https://idx.example', f);
    expect(status).toBe(200);
    expect(body.via).toBe('indexer-http');
    expect(body.grants?.[W1]).toEqual({ nullifier: 'n1' });
    expect(f).toHaveBeenCalledWith(
      'https://idx.example/api/grants?bill=' + BILL,
      expect.objectContaining({ cache: 'no-store' }),
    );
  });
  it('unreachable indexer degrades to local sqlite lane (feed unchanged shape)', async () => {
    const f = vi.fn(async () => { throw new Error('tunnel down'); }) as unknown as typeof fetch;
    const { status, body } = await getProxied('https://idx.example', f);
    expect(status).toBe(200);
    expect(body.via).toBeUndefined();
    expect(body.grants?.[W1]).toEqual({ nullifier: 'nullifier-1' });
  });
  it('non-200 indexer answer also degrades to local lane', async () => {
    const f = vi.fn(async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
    const { body } = await getProxied('https://idx.example', f);
    expect(body.via).toBeUndefined();
    expect(body.grants?.[W1]).toEqual({ nullifier: 'nullifier-1' });
  });
  it('unset BILL_INDEX_URL keeps pure dev-lane behavior: fetch never called', async () => {
    const f = vi.fn() as unknown as typeof fetch;
    const { body } = await getProxied('', f);
    expect(f).not.toHaveBeenCalled();
    expect(body.grants?.[W1]).toEqual({ nullifier: 'nullifier-1' });
  });

  it('API-5: redacts real 66-hex World ID nullifiers on unauthenticated responses while preserving badge resolution', async () => {
    const rawHexNullifier = '0x' + 'ab'.repeat(32);
    const f = okFetch({ grants: { [W1]: { nullifier: rawHexNullifier } } });
    const { status, body } = await getProxied('https://idx.example', f);
    expect(status).toBe(200);
    expect(body.grants?.[W1]?.nullifier).toBe('0xabababab…');
    expect(body.grants?.[W1]?.nullifier).not.toContain('abababababababab');
    expect(resolveSeatVerification(body, W1)).toBe('verified');

    // Internal key receives unredacted nullifier when authorized
    process.env.NOTIFY_INTERNAL_KEY = 'internal-seat-read-test';
    process.env.BILL_INDEX_URL = 'https://idx.example';
    vi.stubGlobal('fetch', okFetch({ grants: { [W1]: { nullifier: rawHexNullifier } } }));
    vi.resetModules();
    try {
      const { GET } = await import('../route');
      const authedReq = {
        nextUrl: new URL(`http://localhost/api/seat-grants?bill=${BILL}`),
        headers: new Headers({ authorization: 'Bearer internal-seat-read-test' }),
      } as unknown as NextRequest;
      const authedRes = (await GET(authedReq)) as unknown as Response;
      const authedBody = (await authedRes.json()) as FeedBody;
      expect(authedBody.grants?.[W1]?.nullifier).toBe(rawHexNullifier);
    } finally {
      vi.unstubAllGlobals();
      delete process.env.BILL_INDEX_URL;
      delete process.env.NOTIFY_INTERNAL_KEY;
    }
  });
});

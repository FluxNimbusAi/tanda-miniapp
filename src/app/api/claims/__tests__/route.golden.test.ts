// KAIZEN-5 goldens (t_86b44100): drive the real /api/claims route against
// ephemeral node:sqlite fixture DBs (same getRoute pattern as seat-grants:
// DEFAULT_DB is a module-load const, so set TANDA_INDEX_DB + vi.resetModules
// + dynamic import per fixture). Pins the membership math end to end:
// grant AND settled AND pool>0 AND NOT already-claimed AND NOT refunded.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { NextRequest } from 'next/server';

const nodeRequire = createRequire(import.meta.url);
type SqliteStmt = { run(...p: unknown[]): unknown; all(...p: unknown[]): unknown[] };
type SqliteDb = { exec(sql: string): void; prepare(sql: string): SqliteStmt; close(): void };
const { DatabaseSync } = nodeRequire('node:sqlite') as {
  DatabaseSync: new (file: string, opts?: { readOnly?: boolean }) => SqliteDb;
};

const B1 = '0x11111111111111111111111111111111111111b1';
const B2 = '0x22222222222222222222222222222222222222b2';
const B3 = '0x33333333333333333333333333333333333333b3';
const B4 = '0x44444444444444444444444444444444444444b4';
const W1 = '0x1111111111111111111111111111111111111111';
const W2 = '0x2222222222222222222222222222222222222222';

type Body = {
  claims?: {
    bill: string;
    settlement_id: number;
    unclaimed_units: number;
    settled_at: number | null;
  }[];
  count?: number;
  bill_count?: number;
  total_unclaimed_units?: number;
  indexed?: boolean;
  note?: string;
  via?: string;
  error?: string;
};

const dir = mkdtempSync(path.join(tmpdir(), 'tanda-claims-'));
// ENGINE-97 (t_b9632c0f): getRoute() mutates TANDA_INDEX_DB; restore in
// afterAll so a recycled worker cannot leak temp fixtures across files.
const ORIG_DB_ENV = process.env.TANDA_INDEX_DB;
// T-015 (Flux, 2026-11-30): legacy sqlite goldens must pin the local DB lane —
// mock loadSnapshot -> null at top level so a live snapshots/ fixture on disk
// can never answer before the sqlite leg (the L55 fix made snapshot-loaded
// authoritative; legacy fixtures need explicit null).
// Snapshot lane is network-bound (raw.githubusercontent) — goldens must pin it.
// Harness fix (Nimbus 2026-11-30): vi.doMock is INERT for route.ts's static ESM
// import — after resetModules the real loadSnapshot ran and the live (empty)
// snapshot broke 7 legacy goldens. Pin with a hoisted persistent factory whose
// loadSnapshot delegates to a mutable holder; per-fixture swaps are then immune
// to resetModules ordering.
const SNAP = vi.hoisted(() => ({ impl: null as null | (() => Promise<unknown>) }));
vi.mock('../../../../lib/snapshot', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  loadSnapshot: async () => (SNAP.impl ? ((await SNAP.impl()) as never) : null),
}));
const mockSnapshot = (fn: () => Promise<unknown>) => {
  SNAP.impl = fn;
};
const LIVE_DB = path.join(dir, 'live.db');
const NOTABLE_DB = path.join(dir, 'no_table.db');
const MISSING_DB = path.join(dir, 'does-not-exist.db');

{
  const db = new DatabaseSync(LIVE_DB);
  db.exec(`CREATE TABLE settlements (bill_id TEXT, settlement_id INT,
    total_amount INT, claimed_amount INT, settled_at INT, refunded INT)`);
  db.exec(`CREATE TABLE seat_grants (bill_address TEXT, wallet_address TEXT)`);
  db.exec(`CREATE TABLE seat_claims (bill_id TEXT, settlement_id INT, wallet TEXT)`);
  const s = db.prepare(
    'INSERT INTO settlements VALUES (?, ?, ?, ?, ?, ?)',
  );
  // B1 s0: settled, pool 10000, W1 granted, W1 also claimed -> EXCLUDED for W1
  s.run(B1, 0, 20000, 10000, 1795106234, 0);
  // B2 s0: settled, pool 20000, fully claimed by nobody -> W1 CLAIMABLE
  s.run(B2, 0, 20000, 0, 1795106234, 0);
  // B2 s1: zero pool -> never listed for anyone
  s.run(B2, 1, 10000, 10000, 1795106234, 0);
  // B3 s0: refunded -> excluded
  s.run(B3, 0, 30000, 0, 1795106234, 1);
  // B4 s0: settled_at NULL (not settled yet) -> excluded
  s.run(B4, 0, 40000, 0, null, 0);
  const g = db.prepare('INSERT INTO seat_grants VALUES (?, ?)');
  // stored uppercase on purpose: proves row-side normalisation
  g.run(B1.toUpperCase(), W1);
  g.run(B2, W1);
  g.run(B3, W1);
  g.run(B4, W1);
  g.run(B2, W2);
  const c = db.prepare('INSERT INTO seat_claims VALUES (?, ?, ?)');
  c.run(B1, 0, W1);
  db.close();
}
{
  const db = new DatabaseSync(NOTABLE_DB);
  db.exec('CREATE TABLE unrelated (x INTEGER)');
  db.close();
}

describe('T-014 edge fix: snapshot-loaded => chain rung answers even when empty (no fall-through)', () => {
  const SNAP = {
    schema: 'tanda-bill-snapshot/v1',
    bills: [] as any[],
    settlements: [] as any[],
    seat_grants: [] as any[],
  };
  async function getWithSnapshot(query: string, snap: unknown) {
    process.env.TANDA_INDEX_DB = MISSING_DB;
    vi.resetModules();
    mockSnapshot(async () => snap);
    const { GET } = await import('../route');
    const req = { nextUrl: new URL(`http://localhost/api/claims${query}`) } as unknown as NextRequest;
    const res = (await GET(req)) as unknown as Response;
    return { status: res.status, body: (await res.json()) as Body };
  }

  it('empty snapshot + no claims -> honest via:"chain" empty answer, not indexer/db fall-through', async () => {
    const { status, body } = await getWithSnapshot(`?address=${W1}`, SNAP);
    expect(status).toBe(200);
    expect(body.via).toBe('chain');
    expect(body.claims).toEqual([]);
    expect(body.count).toBe(0);
    expect(body.indexed).toBe(false);
    expect(body.note).toBeUndefined(); // no "index db unavailable" — snapshot answered
  });

  it('snapshot unavailable (null) -> falls through to sqlite lane as before', async () => {
    const { status, body } = await getWithSnapshot(`?address=${W1}`, null);
    expect(status).toBe(200);
    expect(body.indexed).toBe(false);
    expect(String(body.note)).toContain('index db unavailable');
  });
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  if (ORIG_DB_ENV === undefined) delete process.env.TANDA_INDEX_DB;
  else process.env.TANDA_INDEX_DB = ORIG_DB_ENV;
});

async function getRoute(dbFile: string, query: string) {
  process.env.TANDA_INDEX_DB = dbFile;
  vi.resetModules();
  // Re-assert the top-level null mock after resetModules (legacy sqlite lane).
  mockSnapshot(async () => null);
  const { GET } = await import('../route');
  const req = {
    nextUrl: new URL(`http://localhost/api/claims${query}`),
  } as unknown as NextRequest;
  const res = (await GET(req)) as unknown as Response;
  return { status: res.status, body: (await res.json()) as Body };
}

describe('GET /api/claims — membership math (grant ∧ settled ∧ pool>0 ∧ ¬claimed ∧ ¬refunded)', () => {
  it('W1: only B2 s0 survives every filter; keys lowercase; totals honest', async () => {
    const { status, body } = await getRoute(LIVE_DB, `?address=${W1}`);
    expect(status).toBe(200);
    expect(body.indexed).toBe(true);
    expect(body.claims).toEqual([
      { bill: B2, settlement_id: 0, unclaimed_units: 20000, settled_at: 1795106234 },
    ]);
    expect(body.count).toBe(1);
    expect(body.bill_count).toBe(1);
    expect(body.total_unclaimed_units).toBe(20000);
  });

  it('W2 (granted B2, never claimed) sees B2 s0; uppercase param still matches', async () => {
    const { body } = await getRoute(LIVE_DB, `?address=${W2.toUpperCase()}`);
    expect(body.claims?.map((x) => x.bill)).toEqual([B2]);
  });

  it('wallet with no grants anywhere -> empty 200', async () => {
    const { status, body } = await getRoute(
      LIVE_DB,
      '?address=0x9999999999999999999999999999999999999999',
    );
    expect(status).toBe(200);
    expect(body.claims).toEqual([]);
    expect(body.count).toBe(0);
  });

  it('multi-bill sweep shape: pools sum across claims (H4 counter)', async () => {
    const MULTI_DB = path.join(dir, 'multi.db');
    const d = new DatabaseSync(MULTI_DB);
    d.exec(`CREATE TABLE settlements (bill_id TEXT, settlement_id INT,
      total_amount INT, claimed_amount INT, settled_at INT, refunded INT)`);
    d.exec(`CREATE TABLE seat_grants (bill_address TEXT, wallet_address TEXT)`);
    d.exec(`CREATE TABLE seat_claims (bill_id TEXT, settlement_id INT, wallet TEXT)`);
    d.prepare('INSERT INTO settlements VALUES (?, ?, ?, ?, ?, ?)').run(
      B2, 0, 20000, 0, 1795106234, 0);
    d.prepare('INSERT INTO settlements VALUES (?, ?, ?, ?, ?, ?)').run(
      B1, 0, 10000, 0, 1795106234, 0);
    d.prepare('INSERT INTO seat_grants VALUES (?, ?)').run(B1, W2);
    d.prepare('INSERT INTO seat_grants VALUES (?, ?)').run(B2, W2);
    d.close();
    const { body } = await getRoute(MULTI_DB, `?address=${W2}`);
    expect(body.bill_count).toBe(2);
    expect(body.total_unclaimed_units).toBe(30000);
    // ORDER BY bill, settlement — B1 before B2 regardless of insert order
    expect(body.claims?.map((x) => [x.bill, x.settlement_id])).toEqual([
      [B1, 0],
      [B2, 0],
    ]);
  });
});

describe('GET /api/claims — degrade paths never error', () => {
  it('tables missing -> 200 indexed:false + not-built note', async () => {
    const { status, body } = await getRoute(NOTABLE_DB, `?address=${W1}`);
    expect(status).toBe(200);
    expect(body.claims).toEqual([]);
    expect(body.indexed).toBe(false);
    expect(String(body.note)).toContain('not built');
  });

  it('DB file missing -> 200 indexed:false + unavailable note', async () => {
    const { status, body } = await getRoute(MISSING_DB, `?address=${W1}`);
    expect(status).toBe(200);
    expect(body.indexed).toBe(false);
    expect(String(body.note)).toContain('index db unavailable');
  });

  it('malformed / missing address -> 400', async () => {
    for (const q of ['?address=nope', '?address=0x123', '?address=', '']) {
      const { status, body } = await getRoute(LIVE_DB, q);
      expect(status).toBe(400);
      expect(body.error).toBeTruthy();
    }
  });
});

describe("GET /api/claims - proxy-first parity (S29E golden, t_f2146560)", () => {
  // Env-leak class fix: INDEX_URL is a module-load const, so the proxy env must
  // be stubbed BEFORE the dynamic import; vi.stubEnv + resetModules keeps the
  // fixture isolated from the membership goldens above.
  async function getProxied(query: string) {
    vi.stubEnv('BILL_INDEX_URL', 'http://127.0.0.1:9'); // unroutable -> fast fail
    vi.resetModules();
    mockSnapshot(async () => null);
    const { GET } = await import('../route');
    const req = { nextUrl: new URL(`http://localhost/api/claims${query}`) } as unknown as NextRequest;
    const res = (await GET(req)) as unknown as Response;
    return { status: res.status, body: (await res.json()) as Body };
  }

  it('proxy env set + upstream unreachable -> falls through to local lane', async () => {
    const { status, body } = await getProxied(`?address=${W1}`);
    expect(status).toBe(200);
    // Local lane still answers: membership math survives despite dead proxy.
    expect(body.claims).toEqual([
      { bill: B2, settlement_id: 0, unclaimed_units: 20000, settled_at: 1795106234 },
    ]);
    expect(body.via).not.toBe('indexer-http');
  });

  it('malformed address still 400 even with proxy env set', async () => {
    const { status, body } = await getProxied('?address=0x123');
    expect(status).toBe(400);
    expect(body.error).toBeTruthy();
  });

  it('restores env so no leak across files', () => {
    vi.unstubAllEnvs();
    expect(process.env.BILL_INDEX_URL ?? '').toBe('');
  });
});
describe('S29E chain-fallback rung (via:chain when proxy dead AND local DB unavailable)', () => {
  it('snapshot answers with honest bill-level pool; degrades to note, never 5xx', async () => {
    vi.stubEnv('BILL_INDEX_URL', 'http://127.0.0.1:9'); // unroutable -> fast fail
    vi.stubEnv('TANDA_INDEX_DB', 'C:/nonexistent/bill_index.db');
    const fixture = JSON.stringify({
      schema: 'tanda-bill-snapshot/v1',
      as_of_block: 124,
      generated_at: '2026-11-30T00:00:00Z',
      factory: '0x010872d47bd7bb001037577a15d090556bfd24c3',
      chain_id: 4801,
      bills: [{
        bill_address: B2, tx_hash: '0xdead', user_op_hash: null, creator: W1,
        status: 'executed', token: '0xtoken', seat_count: 1,
        created_at: '2026-11-30T00:00:00Z',
        legs: [{ who: W2, what: 'payee', amount_units: 20000 }],
      }],
      settlements: [], seat_grants: [],
    });
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string) => {
      if (String(url).includes('/api/claims')) throw new Error('proxy unreachable');
      return { ok: true, json: async () => JSON.parse(fixture) } as Response;
    });
    try {
      mockSnapshot(async () => JSON.parse(fixture));
      vi.resetModules();
      const { GET } = await import('../route');
      const req = { nextUrl: new URL(`http://localhost/api/claims?address=${W2}`) } as unknown as NextRequest;
      const res = (await GET(req)) as unknown as Response;
      expect(res.status).toBe(200);
      const body = (await res.json()) as Body;
      expect(body.via).toBe('chain');
      expect(body.indexed).toBe(false);
      expect(body.claims).toEqual([
        { bill: B2, settlement_id: 0, unclaimed_units: 20000, settled_at: null },
      ]);
    } finally {
      vi.stubGlobal('fetch', realFetch);
      vi.unstubAllEnvs();
      SNAP.impl = null;
    }
  });
});
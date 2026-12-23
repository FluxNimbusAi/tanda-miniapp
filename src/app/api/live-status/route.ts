// W2.5-3 (t_14b21fee): thin AUTH-FREE proxy onto the :8096 indexer /health,
// powering the browser Live Explorer status strip. Same posture as
// /api/settlements (M4-2 #22): validation-free read, indexer unavailable
// degrades to {indexed:false} at 200 — the Explorer never sees an error state.
//
// KAIZEN-8 (t_59d90ce4) LAST-KNOWN-GOOD: from the public (Vercel) deploy the
// indexer is loopback-only, so an unreachable /health used to print
// indexer:offline to EVERY visitor. The warm instance now remembers the last
// HEALTHY snapshot and replays it tagged {indexed:false, source:'cache',
// stale:true, as_of} on upstream failure; the Explorer renders it timestamped
// instead of offline. Self-hosted lanes with BILL_INDEX_URL pointing at a
// reachable indexer refresh the live path exactly as before — zero behavior
// change when healthy. A reachable-but-degraded /health (status != 'ok') is
// an honest passthrough, never masked by the cache.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { keccak256, toBytes } from 'viem';
import { NextRequest, NextResponse } from 'next/server';
import { CHAIN } from '@/config/chainProfile';
import { planeEnvelope, planeDegraded } from '@/lib/plane';
import { loadSnapshot } from '@/lib/snapshot';

const INDEXER = (process.env.BILL_INDEX_URL ?? 'http://127.0.0.1:8096').replace(
  /\/+$/,
  '',
);

const MIN_BLOCK_RE = /^[1-9][0-9]*$/;
const MIN_BLOCK_RETRY_ATTEMPTS = 2;
const MIN_BLOCK_RETRY_DELAY_MS = 250;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Module-level last-known-good. Serverless instances are ephemeral, so this is
// only ONE rung: the Explorer browser snapshot covers cold instances. Never a
// standalone freshness claim — every replay is tagged + timestamped.
let lkg: { body: Record<string, unknown>; asOf: number } | null = null;
const CHAIN_MEMO_TTL_MS = 20_000;
let chainMemo: { ts: number; body: Record<string, unknown> } | null = null;

// AUDIENCE-1 RUNG (t_3db7e863 / card P0): indexer unreachable AND warm cache
// cold — the state every fresh Vercel instance serves to public visitors —
// read the chain DIRECTLY from the public chain RPC (profile-derived). The chain IS the public
// read layer: no tunnel, no hosted index required. Only fields this lane can
// prove honestly are filled (chain_id + bills in the queried window); the rest
// render '—' per the existing degraded contract. 4s abort cap; any RPC failure
// falls through to the old honest 'offline' shape — degrade, never error.
const MAINNET_FALLBACK_RPCS = [
  'https://worldchain-mainnet.g.alchemy.com/public',
  'https://worldchain.drpc.org',
  'https://worldchain-mainnet.gateway.tenderly.co',
] as const;

function resolveRpcs(): string[] {
  const envList = (process.env.WORLDCHAIN_RPC_URLS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const primary = process.env.WORLDCHAIN_RPC_URL?.trim() || CHAIN.rpcUrl;
  const candidates = CHAIN.isMainnet
    ? [primary, ...envList, ...MAINNET_FALLBACK_RPCS]
    : envList.length > 0
      ? [primary, ...envList]
      : [primary];
  return Array.from(new Set(candidates.filter(Boolean)));
}

// #241: profile-resolved from the deployState SSOT — rehearsal pair by
// default (byte-identical), the LIVE mainnet factory on 480 builds. Same
// source the UI writes against; never a per-route literal.
// (CHAIN_FACTORY removed with the hotfix: bills are found chain-wide by BillInitialized, never factory-addressed.)
// LIVE-480 HOTFIX (2026-12-04, walker-audit thread): the 480 stack is TandaBillV2 —
// the factory emits NO event per bill; each clone fires BillInitialized(address,address)
// from its OWN address (live census @480: 5/5 clones chain-wide, 0 at the factory
// address, and factory-addressed scans read 0). Pinned keccak of the clone ABI sig
// (src/abi/TandaBillV2.json, same literal as src/lib/snapshot.ts TOPIC0).
const BILL_INITIALIZED_TOPIC = keccak256(toBytes('BillInitialized(address,address)'));
const SETTLEMENT_EXECUTED_TOPIC = keccak256(toBytes('SettlementExecuted(uint256,uint256,uint64)'));
const SETTLEMENT_REFUNDED_TOPIC = keccak256(toBytes('SettlementRefunded(uint256,uint256)'));
const EXPIRED_RESCUE_TOPIC = keccak256(toBytes('ExpiredRescueCompleted(address,uint256)'));
const CHAIN_WINDOW_BLOCKS = BigInt(10000); // read window (~3.5d at 30s blocks)
const GETLOGS_CHUNK_BLOCKS = 100; // public-RPC getLogs width cap: a single 10k-wide unaddressed call is HTTP 400-rejected (live-verified 2026-12-04)

// PHASE 1C INVERSION (thread 52402): the direct chain read is the PRIMARY
// live authority; the :8096 indexer is demoted to a warm enrichment/fallback,
// never the Mainnet oracle. chainProbe returns {tip, count, resolvedAddrs} or null.
async function chainProbe(): Promise<{ tip: number; count: number | undefined; resolvedAddrs: string[] } | null> {
  try {
    const rpcs = resolveRpcs();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000); // owner P0 override 12-07: 4s ceiling
    let preferredIdx = 0;
    const rpc = async (method: string, params: unknown[]): Promise<unknown> => {
      const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
      let sawNullResult = false;
      for (let offset = 0; offset < rpcs.length; offset++) {
        if (ctl.signal.aborted) break;
        const idx = (preferredIdx + offset) % rpcs.length;
        const url = rpcs[idx];
        const reqCtl = new AbortController();
        const onOuterAbort = () => reqCtl.abort();
        ctl.signal.addEventListener('abort', onOuterAbort, { once: true });
        const reqTimer = setTimeout(() => reqCtl.abort(), 1500);
        try {
          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body,
            signal: reqCtl.signal,
          });
          if (!resp.ok) continue;
          const r = (await resp.json()) as { result?: unknown; error?: unknown };
          if (r.error !== undefined) continue;
          if (r.result !== undefined) {
            preferredIdx = idx;
            return r.result;
          }
          sawNullResult = true;
        } catch {
          // try next fallback RPC
        } finally {
          clearTimeout(reqTimer);
          ctl.signal.removeEventListener('abort', onOuterAbort);
        }
      }
      return sawNullResult ? null : undefined;
    };
    const tipHex = (await rpc('eth_blockNumber', [])) as string | null | undefined;
    if (typeof tipHex !== 'string') { clearTimeout(timer); return null; }
    const tip = BigInt(tipHex);
    const from = tip > CHAIN_WINDOW_BLOCKS ? tip - CHAIN_WINDOW_BLOCKS : BigInt(0);
    // LIVE-480 HOTFIX: chain-wide clone-scoped scan in 100-block chunks (public-RPC
    // width cap; a single 10k-wide call is HTTP 400-rejected). Bills dedupe by
    // emitting address — one BillInitialized per clone, factory never emits it.
    const seen = new Set<string>();
    const resolvedSet = new Set<string>();
    let errored = false;
    // Owner P0 override 12-07: 100 SEQUENTIAL 100-block getLogs calls timed edge
    // renders out; the window is now scanned by 5 CONCURRENT chunk workers with the
    // same 4s ceiling, and a chunk failure degrades to tip-only liveness (count
    // undefined = honest unknown) instead of nulling the whole probe.
    const ranges: Array<[string, string]> = [];
    for (let cur = from; cur <= tip; cur += BigInt(GETLOGS_CHUNK_BLOCKS)) {
      const hi = cur + BigInt(GETLOGS_CHUNK_BLOCKS) - BigInt(1) < tip
        ? cur + BigInt(GETLOGS_CHUNK_BLOCKS) - BigInt(1) : tip;
      ranges.push(['0x' + cur.toString(16), '0x' + hi.toString(16)]);
    }
    const CONCURRENCY = 5;
    let nextIdx = 0;
    const initTopic = BILL_INITIALIZED_TOPIC.toLowerCase();
    const settledTopic = SETTLEMENT_EXECUTED_TOPIC.toLowerCase();
    const refundedTopic = SETTLEMENT_REFUNDED_TOPIC.toLowerCase();
    const rescueTopic = EXPIRED_RESCUE_TOPIC.toLowerCase();
    const worker = async (): Promise<void> => {
      while (true) {
        const i = nextIdx++;
        if (i >= ranges.length || errored) return;
        try {
          const logsRes = await rpc('eth_getLogs', [
            {
              fromBlock: ranges[i][0],
              toBlock: ranges[i][1],
              topics: [[BILL_INITIALIZED_TOPIC, SETTLEMENT_EXECUTED_TOPIC, SETTLEMENT_REFUNDED_TOPIC, EXPIRED_RESCUE_TOPIC]],
            },
          ]);
          if (Array.isArray(logsRes)) {
            for (const lg of logsRes as Array<{ address?: string; topics?: string[]; data?: string }>) {
              if (typeof lg?.address !== 'string') continue;
              const addr = lg.address.toLowerCase();
              const topic0 = Array.isArray(lg.topics) ? lg.topics[0]?.toLowerCase() : undefined;
              if (!topic0 || topic0 === initTopic) {
                seen.add(addr);
              } else if (topic0 === settledTopic || topic0 === refundedTopic) {
                resolvedSet.add(addr);
              } else if (topic0 === rescueTopic) {
                let paid = BigInt(0);
                try {
                  if (typeof lg.data === 'string' && lg.data !== '0x') {
                    paid = BigInt(lg.data);
                  }
                } catch {
                  /* ignore malformed hex */
                }
                if (paid > BigInt(0)) resolvedSet.add(addr);
              }
            }
          } else { errored = true; return; }
        } catch { errored = true; return; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ranges.length) }, () => worker()));
    clearTimeout(timer);
    if (errored) return { tip: Number(tip), count: undefined, resolvedAddrs: [] }; // tip-only fallback: liveness true, count honestly unknown
    return { tip: Number(tip), count: seen.size, resolvedAddrs: Array.from(resolvedSet) };
  } catch {
    return null;
  }
}

// UX-TRUST P1 (owner brief 12-03, Flux live evidence): branch/indexer data
// can be pre-cutover. Any upstream payload that NAMES a different chain than
// this build's profile is treated as not-healthy: never cached, never spread
// into an answer, so the 480 profile can only ever show 480 numbers.
function sameChain(body: Record<string, unknown>): boolean {
  const cid = (body as { chain_id?: unknown }).chain_id;
  return cid === undefined || cid === null || Number(cid) === CHAIN.chainId;
}

function cachedResponse(good: { body: Record<string, unknown>; asOf: number }) {
  return NextResponse.json(
    {
      ...good.body,
      indexed: false,
      source: 'cache' as const,
      stale: true,
      as_of: good.asOf,
      ...planeEnvelope({
        chainId: CHAIN.chainId,
        blockNumber:
          typeof good.body.as_of_block === 'number' ? good.body.as_of_block : null,
        atSec: good.asOf,
      }),
      note: 'indexer unreachable; showing last-known-good',
    },
    { status: 200 },
  );
}

export async function GET(req: NextRequest) {
  const minBlockRaw =
    req?.nextUrl?.searchParams?.get('minBlock') ??
    (typeof req?.url === 'string'
      ? new URL(req.url, 'http://localhost').searchParams.get('minBlock')
      : null);
  let minBlock: number | null = null;
  if (minBlockRaw !== null && minBlockRaw !== '') {
    if (!MIN_BLOCK_RE.test(minBlockRaw)) {
      return NextResponse.json(
        { error: 'minBlock must be an integer >= 1' },
        { status: 400 },
      );
    }
    minBlock = parseInt(minBlockRaw, 10);
  }
  if (chainMemo && Date.now() - chainMemo.ts < CHAIN_MEMO_TTL_MS) {
    const memoBlock =
      typeof chainMemo.body.blockNumber === 'number'
        ? chainMemo.body.blockNumber
        : null;
    if (minBlock === null) {
      return NextResponse.json(chainMemo.body, { status: 200 });
    }
    if (memoBlock !== null && memoBlock >= minBlock) {
      return NextResponse.json(
        {
          ...chainMemo.body,
          requestedMinBlock: minBlock,
          minBlockSatisfied: true,
        },
        { status: 200 },
      );
    }
  }
  const nowSec = Math.floor(Date.now() / 1000);
  // OWNER REGRESSION LAW (thread 52402, 2026-12-04): the rolling ~10k-block log
  // window is a TIP DELTA, not a census — once bills age out of it the count
  // drops to 0 while the ledger still holds them ('showing 5 of 0 bills'). The
  // authoritative cumulative total is the walker snapshot; the chain scan may
  // only ever RAISE it (fresh tip delta), never lower it.
  const snap = await loadSnapshot().catch(() => null);
  const snapBillsTotal = snap ? snap.bills.length : null;
  const snapResolvedAddrs = new Set(
    (snap?.bills ?? [])
      .filter((b) => b.status === 'executed' || b.status === 'refunded')
      .map((b) => b.bill_address.toLowerCase()),
  );
  // PRIMARY rung: direct chain read, envelope-stamped. The PC indexer only
  // enriches (attached as indexer_live) — its absence changes nothing.
  let chain = await chainProbe();
  if (minBlock !== null && chain !== null) {
    for (
      let attempt = 0;
      attempt < MIN_BLOCK_RETRY_ATTEMPTS && chain !== null && chain.tip < minBlock;
      attempt++
    ) {
      await sleep(MIN_BLOCK_RETRY_DELAY_MS);
      const next = await chainProbe();
      if (next !== null) chain = next;
    }
  }
  if (chain !== null) {
    for (const a of chain.resolvedAddrs) snapResolvedAddrs.add(a);
    const resolvedCount =
      snap !== null || chain.resolvedAddrs.length > 0
        ? snapResolvedAddrs.size
        : null;
    const count =
      snapBillsTotal === null
        ? chain.count
        : Math.max(chain.count ?? 0, snapBillsTotal);
    const base = {
      indexed: typeof count === 'number' && Number.isFinite(count), // tip-only fallback must not claim indexed without a finite count
      source: 'chain' as const,
      ...planeEnvelope({ chainId: CHAIN.chainId, blockNumber: chain.tip, atSec: nowSec }),
      chain_id: CHAIN.chainId,
      bills_indexed: count,
      ...(resolvedCount !== null ? { bills_resolved: resolvedCount } : {}),
      as_of: nowSec,
      note: 'direct public-RPC chain read (last ~10k blocks) floored by cumulative snapshot',
    };
    const minBlockFields =
      minBlock !== null
        ? { requestedMinBlock: minBlock, minBlockSatisfied: chain.tip >= minBlock }
        : {};
    if (base.indexed) {
      lkg = { body: base, asOf: nowSec };
    }
    try {
      const res = await fetch(`${INDEXER}/health`, { cache: 'no-store' });
      if (res.ok) {
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (body && body.status === 'ok' && sameChain(body)) {
          lkg = { body, asOf: nowSec };
          const enriched = { ...base, indexer_live: body };
          if (base.indexed) chainMemo = { ts: Date.now(), body: enriched };
          return NextResponse.json({ ...enriched, ...minBlockFields }, { status: 200 });
        }
      }
    } catch {
      /* loopback-only in production — the expected shape */
    }
    if (base.indexed) chainMemo = { ts: Date.now(), body: base };
    return NextResponse.json({ ...base, ...minBlockFields }, { status: 200 });
  }
  // Chain plane degraded -> warm fallbacks, each honestly envelope-stamped
  // with blockNumber:null (the fail-closed signal).
  try {
    const res = await fetch(`${INDEXER}/health`, { cache: 'no-store' });
    if (!res.ok) {
      if (lkg) return cachedResponse(lkg);
      return NextResponse.json(
        { indexed: false, ...planeDegraded(CHAIN.chainId), note: `indexer http ${res.status}; chain plane unreachable` },
        { status: 200 },
      );
    }
    const body = (await res.json()) as Record<string, unknown>;
    const indexed = body.status === 'ok' && sameChain(body);
    if (indexed) {
      lkg = { body, asOf: nowSec };
      return NextResponse.json(
        { ...body, indexed: true, source: 'live' as const, as_of: nowSec, ...planeDegraded(CHAIN.chainId), note: 'chain plane unreachable; warm indexer fallback' },
        { status: 200 },
      );
    }
    return NextResponse.json({ ...body, indexed: false, ...planeDegraded(CHAIN.chainId) }, { status: 200 });
  } catch (e) {
    const cleanErr = String((e as Error)?.message ?? 'unreachable')
      .replace(/https?:\/\/\S+/gi, 'upstream')
      .replace(/\b(?:127\.0\.0\.1|localhost)(?::\d+)?\b/gi, 'upstream')
      .replace(/:\d{2,5}\b/g, '')
      .slice(0, 80)
      .trim();
    const dead = {
      indexed: false,
      ...planeDegraded(CHAIN.chainId),
      note: 'both planes unavailable: ' + cleanErr,
    };
    if (lkg) return cachedResponse(lkg);
    return NextResponse.json(dead, { status: 200 });
  }
}

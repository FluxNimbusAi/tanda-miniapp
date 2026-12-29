// W2.5-5: same-origin proxy for the MiniKit transaction-status endpoint.
// The client hook polls EXACTLY the contract path
//   GET /api/v2/minikit/transaction/{userOpHash}
// and this route forwards to World's public status API (docs: status ∈
// pending | completed | failed, nested under `transaction`). Chosen shape:
//  - no CORS surprises inside the World App webview;
//  - upstream body forwarded VERBATIM (the hook normalizes both documented
//    shapes: nested worldcoin.org `transaction` and flat userop status);
//  - upstream codes passed through so the poller's budget (not silence)
//    decides eternal pending; transport failure -> 502 (poller keeps
//    polling within budget).
// S-29B-2 D2 (2026-11-29, live probes): the old default
// worldcoin.org/api/v2/minikit/transaction/{h} serves an HTML 404 portal page
//: every prod poll died at 'upstream non-json', so no userOp could EVER
// reach 'mined'. developer.world.org/api/v2/minikit/userop/{h} answers 200
// with the FLAT shape ({status, transaction_hash}) that normalizeRelayerPoll
// already handles, verified against a real userOpHash.
// Server-side env, request-time reads (CI builds with no env):
//   MINIKIT_TX_UPSTREAM_BASE (default https://developer.world.org/api/v2/minikit/userop)
//   MINIKIT_APP_ID           (optional ?app_id= passthrough for private apps)
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { CHAIN } from '@/config/chainProfile';
import { fetchTransactionReceipt } from '@/lib/chainBillCreated';
import { PORTAL_APP_ID } from '@/lib/portalAnchors';

const UPSTREAM_BASE = (
  process.env.MINIKIT_TX_UPSTREAM_BASE ??
  'https://developer.world.org/api/v2/minikit/userop'
).replace(/\/+$/, '');

const HEX64 = /^0x[0-9a-fA-F]{40,64}$/; // userOpHash 64-hex; some lanes carry tx 40..64
const FULL_TX_HEX = /^0x[0-9a-fA-F]{64}$/;

async function tryChainReceiptFallback(hash: string): Promise<{
  status: 'completed' | 'failed';
  transaction_hash: string;
  via: 'chain_receipt';
  error?: string;
} | null> {
  if (!FULL_TX_HEX.test(hash)) return null;
  const rpcUrl = process.env.WORLDCHAIN_RPC_URL ?? CHAIN.rpcUrl;
  try {
    const receipt = await fetchTransactionReceipt(rpcUrl, hash);
    if (!receipt) return null;
    const ok = String(receipt.status ?? '').toLowerCase() === '0x1';
    return ok
      ? { status: 'completed', transaction_hash: hash, via: 'chain_receipt' }
      : {
          status: 'failed',
          transaction_hash: hash,
          error: 'transaction reverted on-chain',
          via: 'chain_receipt',
        };
  } catch {
    return null;
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ hash: string }> },
) {
  const { hash } = await params;
  if (!HEX64.test(hash)) {
    return NextResponse.json(
      { error: 'hash must be 0x + 40..64 hex' },
      { status: 400 },
    );
  }
  const appId = process.env.MINIKIT_APP_ID?.trim() || PORTAL_APP_ID;
  const apiKey = process.env.DEV_PORTAL_API_KEY?.trim();
  const isPortalTxEndpoint = UPSTREAM_BASE.endsWith('/minikit/transaction');
  const qs = new URLSearchParams();
  if (appId) qs.set('app_id', appId);
  if (isPortalTxEndpoint && appId) qs.set('type', 'transaction');
  const query = qs.toString();
  const url = `${UPSTREAM_BASE}/${hash}${query ? `?${query}` : ''}`;
  const upstreamHeaders: Record<string, string> = { accept: 'application/json' };
  if (apiKey) upstreamHeaders.authorization = `Bearer ${apiKey}`;

  async function fetchSanitizedDebug(): Promise<{
    simulationError?: string;
    debugUrl?: string;
  } | null> {
    if (!appId || !apiKey) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1500);
    try {
      const dbgRes = await fetch(
        `https://developer.world.org/api/v2/minikit/transaction/debug?app_id=${encodeURIComponent(appId)}`,
        {
          cache: 'no-store',
          headers: upstreamHeaders,
          signal: ctrl.signal,
        },
      );
      if (!dbgRes.ok) return null;
      const dbgJson = (await dbgRes.json().catch(() => null)) as
        | { transactions?: Array<Record<string, unknown>> }
        | Array<Record<string, unknown>>
        | null;
      const list = Array.isArray(dbgJson)
        ? dbgJson
        : Array.isArray(dbgJson?.transactions)
          ? dbgJson.transactions
          : [];
      const hLower = hash.toLowerCase();
      const match = list.find((entry) => {
        const id = String(entry?.userOpHash ?? entry?.user_op_hash ?? entry?.id ?? '').toLowerCase();
        const tx = String(entry?.transactionHash ?? entry?.transaction_hash ?? '').toLowerCase();
        return id === hLower || tx === hLower;
      });
      if (!match) return null;
      const rawSimErr =
        typeof match.simulationError === 'string'
          ? match.simulationError
          : typeof match.simulation_error === 'string'
            ? match.simulation_error
            : typeof match.error === 'string'
              ? match.error
              : undefined;
      const rawUrl =
        typeof match.debugUrl === 'string'
          ? match.debugUrl
          : typeof match.debug_url === 'string'
            ? match.debug_url
            : undefined;
      const safeUrl =
        rawUrl && /^https:\/\/[a-z0-9.-]+(\/|$)/i.test(rawUrl) ? rawUrl : undefined;
      const out: { simulationError?: string; debugUrl?: string } = {};
      if (rawSimErr) out.simulationError = rawSimErr.slice(0, 240);
      if (safeUrl) out.debugUrl = safeUrl;
      return Object.keys(out).length > 0 ? out : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: upstreamHeaders,
    });
    if (!res.ok) {
      const direct = await tryChainReceiptFallback(hash);
      if (direct !== null) {
        return NextResponse.json(direct, { status: 200 });
      }
    }
    const body = await res.json().catch(() => null);
    if (body === null) {
      // non-JSON upstream (portal page, 5xx html): tell the client "unknown"
      // with the same semantics as a miss, pass the code, empty object body.
      return NextResponse.json(
        { error: 'upstream non-json', upstream_status: res.status },
        { status: res.ok ? 502 : res.status },
      );
    }
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const rec = body as Record<string, unknown>;
      const nested =
        rec.transaction && typeof rec.transaction === 'object'
          ? (rec.transaction as Record<string, unknown>)
          : null;
      const statusText = String(
        rec.status ?? nested?.status ?? rec.transactionStatus ?? nested?.transactionStatus ?? '',
      ).toLowerCase();
      const errText = String(
        rec.error ?? rec.error_code ?? nested?.error ?? nested?.error_code ?? '',
      ).toLowerCase();
      if (
        apiKey &&
        appId &&
        (statusText === 'failed' || errText.includes('simulation_failed'))
      ) {
        const debug = await fetchSanitizedDebug();
        if (debug) {
          return NextResponse.json({ ...rec, debug }, { status: res.status });
        }
      }
    }
    return NextResponse.json(body, { status: res.status });
  } catch {
    const direct = await tryChainReceiptFallback(hash);
    if (direct !== null) {
      return NextResponse.json(direct, { status: 200 });
    }
    return NextResponse.json(
      { error: 'upstream unavailable' },
      { status: 502 },
    );
  }
}

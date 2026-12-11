import { createHash, timingSafeEqual } from 'node:crypto';
import { auth } from '@/auth';

// W10 slice 2 — server-side notification dispatcher (P1.1 trigger engine leg).
// Holds the Developer Portal API key server-side ONLY (never shipped to client).
// Upstream: POST https://developer.worldcoin.org/api/v2/minikit/send-notification
// (docs.world.org /mini-apps/commands/how-to-send-notifications.md, byte-verified
// 2026-11-16). Requires: portal Advanced-setting grant + user MiniKit permission
// (see NotificationConsent) — unverified apps are capped at 40 notif / 4 h.
//
// Callers: in-app flows (session-authed) or the indexer/cron job (internal key).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UPSTREAM =
  'https://developer.worldcoin.org/api/v2/minikit/send-notification';

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const LANG_RE = /^[a-z]{2}(-[A-Z]{2})?$/;
const EXTERNAL_URL_RE = /https?:\/\//i;
const MAX_WALLETS = 200; // conservative; portal form allows 1000 — start tight, 40/4h cap governs anyway
const MAX_SESSION_WALLETS = 10;

type Localisation = { language: string; title: string; message: string };

interface NotifyBody {
  wallet_addresses: string[];
  localisations: Localisation[];
  mini_app_path?: string;
  idempotency_key?: string;
}

type AuthContext =
  | { mode: 'internal' }
  | { mode: 'session'; walletAddress: string }
  | null;

function bad(message: string): Response {
  return Response.json({ ok: false, error: message }, { status: 400 });
}

function constantTimeSecretEqual(got: string, expected: string): boolean {
  if (!got || !expected) return false;
  const a = createHash('sha256').update(got, 'utf8').digest();
  const b = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(a, b);
}

async function authorize(req: Request): Promise<AuthContext> {
  const internalKey = process.env.NOTIFY_INTERNAL_KEY;
  const bearer = req.headers.get('authorization') ?? '';
  if (
    internalKey &&
    bearer.startsWith('Bearer ') &&
    constantTimeSecretEqual(bearer.slice(7), internalKey)
  ) {
    return { mode: 'internal' };
  }
  try {
    const session = await auth();
    if (
      typeof session?.user?.walletAddress === 'string' &&
      session.user.walletAddress.length > 0
    ) {
      return {
        mode: 'session',
        walletAddress: session.user.walletAddress.toLowerCase(),
      };
    }
  } catch {
    /* fall through */
  }
  return null;
}

// In-memory dedupe for idempotency keys (dev-lane; DB-backed table at scale).
const seen = new Map<string, number>();
const DEDUP_TTL_MS = 1000 * 60 * 60 * 24;
const MAX_SEEN_KEYS = 8192;

function pruneAndHasSeen(key: string): boolean {
  const now = Date.now();
  for (const [k, ts] of seen) if (now - ts > DEDUP_TTL_MS) seen.delete(k);
  return seen.has(key);
}

function markSeen(key: string): void {
  if (!seen.has(key) && seen.size >= MAX_SEEN_KEYS) {
    const oldest = seen.keys().next().value;
    if (oldest !== undefined) seen.delete(oldest);
  }
  seen.set(key, Date.now());
}

// API-1 per-session-wallet sliding-window rate limit (max 5 sends / hour).
const SESSION_WINDOW_MS = 60 * 60 * 1000;
const SESSION_MAX_SENDS = 5;
const MAX_TRACKED_SESSION_WALLETS = 4096;
const sessionWalletHits = new Map<string, number[]>();

function isSessionRateLimited(walletAddress: string): boolean {
  const now = Date.now();
  for (const [w, tsList] of sessionWalletHits) {
    const active = tsList.filter((t) => now - t < SESSION_WINDOW_MS);
    if (active.length === 0) sessionWalletHits.delete(w);
    else if (active.length !== tsList.length) sessionWalletHits.set(w, active);
  }
  const active = sessionWalletHits.get(walletAddress) ?? [];
  if (active.length >= SESSION_MAX_SENDS) return true;
  if (
    !sessionWalletHits.has(walletAddress) &&
    sessionWalletHits.size >= MAX_TRACKED_SESSION_WALLETS
  ) {
    const oldest = sessionWalletHits.keys().next().value;
    if (oldest !== undefined) sessionWalletHits.delete(oldest);
  }
  active.push(now);
  sessionWalletHits.set(walletAddress, active);
  return false;
}

function isCrossOriginSessionPost(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return true;
  }
  if (!originHost) return true;
  const hostHdr = req.headers.get('host')?.trim().toLowerCase();
  const xfHost =
    process.env.VERCEL === '1'
      ? req.headers.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase()
      : undefined;
  let reqUrlHost = '';
  try {
    reqUrlHost = new URL(req.url).host.toLowerCase();
  } catch {
    /* ignore */
  }
  const expectedHost = xfHost || hostHdr || reqUrlHost;
  if (expectedHost && originHost === expectedHost) return false;
  if (originHost === 'app.tandabill.world' || originHost === 'tandabill.world') {
    return false;
  }
  if (process.env.AUTH_URL) {
    try {
      if (originHost === new URL(process.env.AUTH_URL).host.toLowerCase()) {
        return false;
      }
    } catch {
      /* ignore */
    }
  }
  return true;
}

function resolvePinnedMiniAppPath(rawPath: unknown, appId: string): string | null {
  if (rawPath === undefined) {
    return `worldapp://mini-app?app_id=${appId}&path=/home`;
  }
  if (
    typeof rawPath !== 'string' ||
    rawPath.length === 0 ||
    /[\u0000-\u001f\u007f]/.test(rawPath)
  ) {
    return null;
  }
  if (rawPath.startsWith('/')) {
    if (rawPath.startsWith('//')) return null; // no protocol-relative "//evil" smuggling
    // RT-WEB-06: block raw '&', '?', or '#' query/fragment smuggling into outer worldapp:// URL
    if (/[&?#\s]/.test(rawPath)) return null;
    return `worldapp://mini-app?app_id=${appId}&path=${rawPath}`;
  }
  if (!rawPath.startsWith('worldapp://')) return null;
  try {
    const u = new URL(rawPath);
    if (
      u.protocol !== 'worldapp:' ||
      u.host !== 'mini-app' ||
      u.username ||
      u.password ||
      (u.pathname !== '' && u.pathname !== '/')
    ) {
      return null;
    }
    const appIds = u.searchParams.getAll('app_id');
    if (appIds.length !== 1 || appIds[0] !== appId) return null;
    const innerPaths = u.searchParams.getAll('path');
    if (innerPaths.length > 1) return null;
    if (
      innerPaths.length === 1 &&
      (!innerPaths[0].startsWith('/') || innerPaths[0].startsWith('//'))
    ) {
      return null;
    }
    return rawPath;
  } catch {
    return null;
  }
}

export async function POST(req: Request): Promise<Response> {
  const authCtx = await authorize(req);
  if (!authCtx) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  if (authCtx.mode === 'session' && isCrossOriginSessionPost(req)) {
    return Response.json(
      { ok: false, error: 'cross-origin session request rejected' },
      { status: 403 },
    );
  }

  const apiKey = process.env.MINIKIT_API_KEY;
  const appId = process.env.MINIKIT_APP_ID ?? process.env.NEXT_PUBLIC_APP_ID;
  if (!apiKey || !appId) {
    return Response.json(
      { ok: false, error: 'server not configured (MINIKIT_API_KEY / MINIKIT_APP_ID)' },
      { status: 501 },
    );
  }

  let body: NotifyBody;
  try {
    body = (await req.json()) as NotifyBody;
  } catch {
    return bad('invalid JSON');
  }

  const walletCap =
    authCtx.mode === 'session' ? MAX_SESSION_WALLETS : MAX_WALLETS;
  if (
    !Array.isArray(body.wallet_addresses) ||
    body.wallet_addresses.length === 0 ||
    body.wallet_addresses.length > walletCap ||
    !body.wallet_addresses.every((w) => typeof w === 'string' && ADDRESS_RE.test(w))
  ) {
    return bad(`wallet_addresses: 1..${walletCap} unique 0x addresses required`);
  }
  const wallets = Array.from(new Set(body.wallet_addresses));

  if (
    !Array.isArray(body.localisations) ||
    body.localisations.length === 0 ||
    body.localisations.some(
      (l) =>
        !l ||
        typeof l.language !== 'string' ||
        !LANG_RE.test(l.language) ||
        typeof l.title !== 'string' ||
        l.title.length === 0 ||
        l.title.length > 72 ||
        typeof l.message !== 'string' ||
        l.message.length === 0 ||
        l.message.length > 280,
    )
  ) {
    return bad('localisations: [{language: en…, title ≤72, message ≤280}] required');
  }

  if (
    authCtx.mode === 'session' &&
    body.localisations.some(
      (l) => EXTERNAL_URL_RE.test(l.title) || EXTERNAL_URL_RE.test(l.message),
    )
  ) {
    return bad('external URLs are not permitted in session notification copy');
  }

  const miniAppPath = resolvePinnedMiniAppPath(body.mini_app_path, appId);
  if (!miniAppPath) {
    return bad('mini_app_path must be /root-relative or a worldapp://mini-app deep link for this app_id');
  }

  const KEY_RE = /^[A-Za-z0-9:._-]{8,128}$/;
  if (typeof body.idempotency_key !== "string" || !KEY_RE.test(body.idempotency_key)) {
    return bad("idempotency_key required: [A-Za-z0-9:._-]{8,128}");
  }
  if (pruneAndHasSeen(body.idempotency_key)) {
    return Response.json({ ok: true, deduped: true });
  }

  if (authCtx.mode === 'session' && isSessionRateLimited(authCtx.walletAddress)) {
    return Response.json(
      { ok: false, error: 'rate limit exceeded' },
      { status: 429, headers: { 'Retry-After': '3600' } },
    );
  }
  markSeen(body.idempotency_key);

  let upstream: Response | null = null;
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 9000);
    upstream = await fetch(UPSTREAM, {
      method: 'POST',
      signal: ac.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        app_id: appId,
        wallet_addresses: wallets,
        localisations: body.localisations,
        mini_app_path: miniAppPath,
      }),
    });
    clearTimeout(timer);
  } catch (err) {
    const aborted = (err as Error)?.name === 'AbortError';
    return Response.json(
      { ok: false, error: aborted ? 'upstream timeout' : 'upstream unreachable' },
      { status: 502 },
    );
  }

  const text = await upstream.text();
  if (upstream.ok) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      return Response.json({ ...parsed, ok: true }, { status: upstream.status });
    } catch {
      return Response.json({ ok: true }, { status: upstream.status });
    }
  }
  // RT-WEB-06: never reflect raw non-JSON upstream HTML content-type; always emit application/json
  try {
    const parsedErr = JSON.parse(text) as Record<string, unknown>;
    return Response.json(parsedErr, { status: upstream.status });
  } catch {
    return Response.json(
      { status: 'error', error: 'upstream non-json error', upstream_status: upstream.status },
      { status: upstream.status },
    );
  }
}

// G2G-6 product half: keyed proxy to the indexer track lane. The BROWSER
// sends only {kind, source} (no wallet, no bill needed for opens) — this
// route validates shape, attaches INDEX_WRITE_KEY server-side (verify-proof
// pattern), and forwards. Analytics must NEVER break the app: every failure
// degrades to 202-with-note, never a user-visible error.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = new Set(["open", "action", "notify_sent"]);
const SOURCES = new Set([
  "n1", "n2a", "n2b", "n2c", "n3a", "n3b", "organic", "share", "notify_sent",
]);

const TRACK_WINDOW_MS = 60_000;
const TRACK_MAX_PER_WINDOW = 30;
const MAX_TRACKED_IPS = 4096;
const trackHits = new Map<string, number[]>();

function resolveTrackClientIp(headers: Headers): string {
  const vercelIp = headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp;
  const realIp = headers.get("x-real-ip")?.split(",")[0]?.trim();
  if (realIp) return realIp;
  const xff = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (xff) return xff;
  return "local";
}

function isTrackRateLimited(ip: string): boolean {
  const now = Date.now();
  for (const [k, tsList] of trackHits) {
    const active = tsList.filter((t) => now - t < TRACK_WINDOW_MS);
    if (active.length === 0) trackHits.delete(k);
    else if (active.length !== tsList.length) trackHits.set(k, active);
  }
  const active = trackHits.get(ip) ?? [];
  if (active.length >= TRACK_MAX_PER_WINDOW) return true;
  if (!trackHits.has(ip) && trackHits.size >= MAX_TRACKED_IPS) {
    const oldest = trackHits.keys().next().value;
    if (oldest !== undefined) trackHits.delete(oldest);
  }
  active.push(now);
  trackHits.set(ip, active);
  return false;
}

function isCrossOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return true;
  }
  if (!originHost) return true;
  const xfHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const hostHdr = req.headers.get("host")?.trim().toLowerCase();
  let reqUrlHost = "";
  try {
    reqUrlHost = new URL(req.url).host.toLowerCase();
  } catch {
    /* ignore */
  }
  const expectedHost = xfHost || hostHdr || reqUrlHost;
  if (expectedHost && originHost === expectedHost) return false;
  const authUrl = process.env.AUTH_URL;
  if (authUrl) {
    try {
      if (originHost === new URL(authUrl).host.toLowerCase()) return false;
    } catch {
      /* ignore */
    }
  }
  return true;
}

export async function POST(req: Request): Promise<Response> {
  if (isCrossOrigin(req)) {
    return Response.json(
      { ok: false, error: "cross-origin request rejected" },
      { status: 403 },
    );
  }
  const ip = resolveTrackClientIp(req.headers);
  if (isTrackRateLimited(ip)) {
    return Response.json(
      { ok: false, tracked: false, error: "rate limit exceeded" },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }
  let body: { kind?: unknown; source?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const kind = body.kind, source = body.source;
  if (typeof kind !== "string" || typeof source !== "string" ||
      !KINDS.has(kind) || !SOURCES.has(source)) {
    return Response.json({ ok: false, error: "kind/source not whitelisted" }, { status: 400 });
  }
  const base = process.env.BILL_INDEX_URL;
  const key = process.env.INDEX_WRITE_KEY;
  if (!base || !key) {
    // dev-lane / unconfigured: honest silence, never a throw
    return Response.json({ ok: true, tracked: false, note: "index lane unconfigured" }, { status: 202 });
  }
  try {
    const r = await fetch(`${base.replace(/\/$/, "")}/api/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ kind, source }),
      signal: AbortSignal.timeout(4000),
    });
    return Response.json({ ok: true, tracked: r.status === 201 }, { status: 202 });
  } catch {
    return Response.json({ ok: true, tracked: false, note: "track forward failed" }, { status: 202 });
  }
}

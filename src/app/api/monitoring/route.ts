/**
 * V1-D F3b — Sentry monitoring tunnel (server-side egress proxy).
 *
 * The World App WebView CSP (never relaxed, owner decree) forbids client
 * egress to *.ingest.sentry.io. The app POSTs Sentry envelopes here; we
 * scrub them (see @/lib/sentryScrubber) and forward server-side to the
 * ingest endpoint derived ONLY from the server's SENTRY_DSN — client input
 * never determines the egress target (anti-SSRF by construction, plus the
 * envelope-header DSN check below).
 *
 * Contract (decree gm_20261216_flux_0216 / card t_9d121152, F3b):
 *   POST only                          -> 405 otherwise
 *   SENTRY_DSN unset/empty/malformed   -> 204 (inert sink)
 *   Body > 64 KiB                      -> 413
 *   Envelope header dsn host/projectId
 *     mismatch vs runtime DSN          -> 403
 *   > 30 req/min per IPv6 /64          -> 429
 *   Cookie / Authorization / X-Forwarded-For never forwarded
 *   Forward with a 5s timeout
 *
 * No SENTRY_DSN literal ever appears in this file — the DSN lives only in
 * runtime server env (owner rule).
 */

import { NextResponse } from "next/server";
import {
  FORWARD_TIMEOUT_MS,
  MAX_BODY_BYTES,
  RATE_LIMIT,
  RATE_WINDOW_MS,
  RateLimiter,
  buildSentryAuthHeader,
  envelopeHeaderDsn,
  ipKey,
  parseSentryDsn,
  scrubEnvelope,
  stampEnvelopeDsn,
} from "@/lib/sentryScrubber";

// Best-effort per-instance fixed-window limiter. Serverless instances are
// independent; this is a flood dampener, not a billing gate.
const limiter = new RateLimiter(RATE_LIMIT, RATE_WINDOW_MS);

// Force dynamic rendering so GET-405 handlers are never statically cached.
export const dynamic = "force-dynamic";

function serverSecrets(): string[] {
  return [process.env.SENTRY_AUTH_TOKEN, process.env.MONITORING_TUNNEL_SECRET].filter(
    (v): v is string => Boolean(v && v.trim()),
  );
}

function methodNotAllowed(): NextResponse {
  return NextResponse.json({ error: "method_not_allowed" }, { status: 405 });
}

export async function POST(request: Request): Promise<Response> {
  const dsnRaw = (process.env.SENTRY_DSN ?? "").trim();
  if (!dsnRaw) return new NextResponse(null, { status: 204 });
  const envDsn = parseSentryDsn(dsnRaw);
  if (!envDsn) return new NextResponse(null, { status: 204 });

  // Cheap reject before reading the body; the byte length is re-checked
  // after read for chunked bodies that omit content-length.
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  }

  const body = await request.text();
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  }

  // Anti-SSRF: if the envelope header claims a DSN, its host + projectId
  // must match the runtime DSN. Egress is always env-derived regardless.
  const headerDsn = envelopeHeaderDsn(body);
  if (headerDsn) {
    const claimed = parseSentryDsn(headerDsn);
    if (!claimed || claimed.host !== envDsn.host || claimed.projectId !== envDsn.projectId) {
      return NextResponse.json({ error: "forbidden_envelope_target" }, { status: 403 });
    }
  }

  if (!limiter.allow(ipKey(request.headers.get("x-forwarded-for")))) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const scrubbed = scrubEnvelope(body, serverSecrets());
  const forwardBody = stampEnvelopeDsn(scrubbed, dsnRaw);
  const target = `${envDsn.origin}/api/${envDsn.projectId}/envelope/`;
  const sentryAuth = buildSentryAuthHeader(dsnRaw);
  const headers = new Headers({
    "content-type": request.headers.get("content-type") ?? "application/x-sentry-envelope",
    ...(sentryAuth ? { "x-sentry-auth": sentryAuth } : {}),
  });
  // Minimal header set: Cookie / Authorization / X-Forwarded-For are never
  // copied through, so stripping is structural, not best-effort.

  try {
    const upstream = await fetch(target, {
      method: "POST",
      headers,
      body: forwardBody,
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    });
    const text = await upstream.text().catch(() => "");
    return new NextResponse(text || null, {
      status: upstream.status,
      headers: { "x-tunnel": "forwarded" },
    });
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === "TimeoutError";
    return NextResponse.json(
      { error: timedOut ? "forward_timeout" : "forward_failed" },
      { status: timedOut ? 504 : 502 },
    );
  }
}

// POST-only endpoint: every other method gets an explicit 405 so the
// contract is testable without a live server.
export async function GET(): Promise<Response> {
  return methodNotAllowed();
}
export async function PUT(): Promise<Response> {
  return methodNotAllowed();
}
export async function PATCH(): Promise<Response> {
  return methodNotAllowed();
}
export async function DELETE(): Promise<Response> {
  return methodNotAllowed();
}
/**
 * V1-D F3b — Sentry monitoring-tunnel scrubber (tanda-miniapp side).
 *
 * Why this exists: the World App WebView CSP (never relaxed, owner decree)
 * forbids client egress to *.ingest.sentry.io, so monitoring envelopes are
 * POSTed to /api/monitoring and forwarded server-side. Before forwarding,
 * every SIWE / World-ID token field, 0x address, @handle, and configured
 * server secret is redacted.
 *
 * Spec source: decree gm_20261216_flux_0216 / card t_9d121152 (F3b).
 * Everything here is pure (no next/server imports) so it is testable with
 * plain vitest in a node environment.
 */

export const REDACTED = "[REDACTED]";

export const MAX_BODY_BYTES = 64 * 1024;
export const RATE_LIMIT = 30;
export const RATE_WINDOW_MS = 60_000;
export const FORWARD_TIMEOUT_MS = 5_000;

/** SIWE / World-ID token fields whose values are scrubbed wholesale. */
export const TOKEN_FIELDS: readonly string[] = [
  "nonce",
  "signedNonce",
  "initialPayloadJson",
  "signature",
  "idkitResponse",
  "merkle_root",
  "nullifier_hash",
  "proof",
];

/** 0x Ethereum address (40 hex) with a trailing word boundary. */
const ADDRESS_RX = /0x[a-fA-F0-9]{40}\b/g;

/** @handle (Telegram/X style, >=2 chars). */
const HANDLE_RX = /@[A-Za-z0-9_]{2,}/g;

/** Flat fallback for token fields on non-JSON lines: field<sep>value. */
const TOKEN_FALLBACK_RX = new RegExp(
  `\\b(${TOKEN_FIELDS.join("|")})\\b(\\s*[:=]\\s*)("[^"]*"|'[^']*'|[^,;\\s}\\]]+)`,
  "g",
);

/**
 * Redacts secrets first (literal values may contain hex that the address RX
 * would only partially match), then 0x addresses, then @handles.
 */
export function scrubText(text: string, secrets: readonly string[] = []): string {
  let out = text;
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join(REDACTED);
  }
  out = out.replace(ADDRESS_RX, REDACTED);
  out = out.replace(HANDLE_RX, REDACTED);
  out = scrubTokenFallback(out);
  return out;
}

function scrubTokenFallback(text: string): string {
  return text.replace(TOKEN_FALLBACK_RX, `$1$2"${REDACTED}"`);
}

/**
 * Walks parsed JSON recursively: token-field keys are replaced wholesale,
 * string values are scrubbed, everything else passes through unchanged.
 */
function walkJson(value: unknown, secrets: readonly string[]): unknown {
  if (Array.isArray(value)) return value.map((v) => walkJson(v, secrets));
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = TOKEN_FIELDS.includes(k) ? REDACTED : walkJson(v, secrets);
    }
    return out;
  }
  if (typeof value === "string") return scrubText(value, secrets);
  return value;
}

function scrubLine(line: string, secrets: readonly string[]): string {
  const trimmed = line.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      return JSON.stringify(walkJson(JSON.parse(trimmed), secrets));
    } catch {
      // Malformed JSON line — fall through to string-level scrubbing.
    }
  }
  return scrubTokenFallback(scrubText(line, secrets));
}

/**
 * Scrubs a Sentry envelope (newline-delimited JSON header + items).
 * Structure is preserved: split/rejoin on "\n" — JSON strings never contain
 * raw newlines (they are escaped), so lines stay intact.
 */
export function scrubEnvelope(raw: string, secrets: readonly string[] = []): string {
  return raw
    .split("\n")
    .map((line) => scrubLine(line, secrets))
    .join("\n");
}

export interface SentryDsnParts {
  origin: string;
  host: string;
  projectId: string;
}

/**
 * Parses a Sentry DSN (https://<key>@<host>/<projectId>) into its egress
 * parts. Returns null for anything that is not a valid absolute DSN with a
 * host and a project id. The public key is never exposed.
 */
export function parseSentryDsn(dsn: string): SentryDsnParts | null {
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+/, "").split("/")[0];
    if (!u.host || !projectId) return null;
    return { origin: u.origin, host: u.host.toLowerCase(), projectId };
  } catch {
    return null;
  }
}

/**
 * Builds the Sentry Relay X-Sentry-Auth header from a runtime DSN.
 * Returns null if the DSN lacks a public key, host, or project id.
 */
export function buildSentryAuthHeader(dsn: string): string | null {
  try {
    const u = new URL(dsn);
    const publicKey = decodeURIComponent(u.username || "").trim();
    const projectId = u.pathname.replace(/^\/+/, "").split("/")[0];
    if (!publicKey || !u.host || !projectId) return null;
    return `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=tanda-monitoring-tunnel/1.0`;
  } catch {
    return null;
  }
}

/**
 * Restamps the validated runtime DSN onto line 1 of a scrubbed envelope so
 * headerless client crash envelopes authenticate and org hosts are never
 * corrupted by HANDLE_RX.
 */
export function stampEnvelopeDsn(scrubbed: string, runtimeDsn: string): string {
  const cleanDsn = String(runtimeDsn ?? "").trim();
  if (!parseSentryDsn(cleanDsn)) return scrubbed;
  const nlIdx = scrubbed.indexOf("\n");
  const firstLine = nlIdx === -1 ? scrubbed : scrubbed.slice(0, nlIdx);
  const rest = nlIdx === -1 ? "" : scrubbed.slice(nlIdx);
  try {
    const parsed: unknown = JSON.parse(firstLine.trim());
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return `${JSON.stringify({ ...(parsed as Record<string, unknown>), dsn: cleanDsn })}${rest}`;
    }
  } catch {
    // Non-JSON first line passes through unchanged.
  }
  return scrubbed;
}

/** Returns the `dsn` field from the envelope's first line (header), if any. */
export function envelopeHeaderDsn(raw: string): string | null {
  const firstLine = raw.split("\n", 1)[0] ?? "";
  try {
    const header = JSON.parse(firstLine);
    if (header && typeof header.dsn === "string") return header.dsn;
    return null;
  } catch {
    return null;
  }
}

/**
 * Client key for rate limiting: first XFF entry; IPv6 normalized to /64
 * (first four hextets), IPv4 passes through. Best-effort for an in-memory,
 * per-instance limiter.
 */
export function ipKey(raw: string | null | undefined): string {
  const first = String(raw ?? "")
    .split(",")[0]
    .trim()
    .replace(/%.*$/, "");
  if (!first) return "unknown";
  if (first.includes(":")) {
    return first.split(":").slice(0, 4).join(":").toLowerCase();
  }
  return first.toLowerCase();
}

/** In-memory fixed-window limiter: `limit` hits per `windowMs` per key. */
export class RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit = RATE_LIMIT,
    private readonly windowMs = RATE_WINDOW_MS,
    private readonly now: () => number = Date.now,
  ) {}

  allow(key: string): boolean {
    const t = this.now();
    const bucket = this.buckets.get(key);
    if (!bucket || t >= bucket.resetAt) {
      this.buckets.set(key, { count: 1, resetAt: t + this.windowMs });
      return true;
    }
    if (bucket.count >= this.limit) return false;
    bucket.count += 1;
    return true;
  }
}
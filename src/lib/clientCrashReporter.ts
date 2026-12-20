import { scrubText } from "@/lib/sentryScrubber";

export type ClientCrashBoundary =
  | "app/error"
  | "app/global-error"
  | "app/(protected)/error";

const MAX_STACK_LINES = 12;
const MAX_STACK_CHARS = 2048;
const MAX_MESSAGE_CHARS = 300;
const INLINE_TOKEN_RX =
  /\b(nonce|signedNonce|initialPayloadJson|signature|idkitResponse|merkle_root|nullifier_hash|proof)\b(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;\]]+)/g;
const seenFingerprints = new Set<string>();

function sanitizeCrashText(raw: string): string {
  return scrubText(raw).replace(INLINE_TOKEN_RX, "$1$2[REDACTED]");
}

function randomEventId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
  } catch {
    /* fallback below */
  }
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
}

function detectMiniKit(): boolean {
  try {
    if (typeof window === "undefined") return false;
    const w = window as Window & {
      MiniKit?: { isInstalled?: () => boolean };
      WorldApp?: unknown;
    };
    if (typeof w.MiniKit?.isInstalled === "function") {
      return Boolean(w.MiniKit.isInstalled());
    }
    return Boolean(w.WorldApp);
  } catch {
    return false;
  }
}

export function buildSanitizedCrashEnvelope(
  error: Error & { digest?: string },
  boundary: ClientCrashBoundary,
): string {
  const safeName = sanitizeCrashText(String(error?.name || "Error")).slice(0, 64);
  const safeMessage = sanitizeCrashText(String(error?.message || "Unknown client error")).slice(
    0,
    MAX_MESSAGE_CHARS,
  );
  const rawStack = typeof error?.stack === "string" ? error.stack : "";
  const safeStack = sanitizeCrashText(rawStack.split("\n").slice(0, MAX_STACK_LINES).join("\n")).slice(
    0,
    MAX_STACK_CHARS,
  );
  const safeDigest = error?.digest ? sanitizeCrashText(String(error.digest)).slice(0, 64) : "";
  const safeRoute =
    typeof window !== "undefined" && window.location?.pathname
      ? sanitizeCrashText(window.location.pathname).slice(0, 128)
      : "/";
  const eventId = randomEventId();
  const sentAt = new Date().toISOString();

  const envelopeHeader = JSON.stringify({
    event_id: eventId,
    sent_at: sentAt,
    sdk: { name: "tanda.miniapp.boundary", version: "3.2.2" },
  });
  const itemHeader = JSON.stringify({
    type: "event",
    content_type: "application/json",
  });
  const eventPayload = JSON.stringify({
    event_id: eventId,
    timestamp: sentAt,
    platform: "javascript",
    level: "error",
    environment: process.env.NODE_ENV || "production",
    transaction: safeRoute,
    tags: {
      boundary,
      minikit: String(detectMiniKit()),
      ...(safeDigest ? { digest: safeDigest } : {}),
    },
    exception: {
      values: [{ type: safeName, value: safeMessage }],
    },
    extra: safeStack ? { stack: safeStack } : {},
  });

  return `${envelopeHeader}\n${itemHeader}\n${eventPayload}`;
}

export function reportClientBoundaryCrash(
  error: Error & { digest?: string },
  boundary: ClientCrashBoundary,
): void {
  if (typeof fetch !== "function") return;
  const fingerprint = `${boundary}:${error?.digest ?? ""}:${String(error?.message ?? "").slice(0, 120)}`;
  if (seenFingerprints.has(fingerprint)) return;
  seenFingerprints.add(fingerprint);

  try {
    const body = buildSanitizedCrashEnvelope(error, boundary);
    void fetch("/api/monitoring", {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* fail silently inside error boundaries */
  }
}

export function resetCrashReporterForTests(): void {
  seenFingerprints.clear();
}

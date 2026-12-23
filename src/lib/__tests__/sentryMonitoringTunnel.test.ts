/**
 * V1-D F3b gate — tunnel scrubber + route contract.
 * Pure lib tests (no next/server) + route contract tests that import the
 * real handler with fetch stubbed and the env DSN toggled.
 * Decree gm_20261216_flux_0216 / card t_9d121152.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_BODY_BYTES,
  RATE_LIMIT,
  REDACTED,
  RateLimiter,
  TOKEN_FIELDS,
  buildSentryAuthHeader,
  envelopeHeaderDsn,
  ipKey,
  parseSentryDsn,
  scrubEnvelope,
  scrubText,
  stampEnvelopeDsn,
} from "@/lib/sentryScrubber";

const ADDR = "0x1234567890abcdef1234567890abcdef12345678";
const ADDR2 = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd";

describe("scrubText", () => {
  it("redacts 0x addresses and @handles", () => {
    const out = scrubText(`tx from ${ADDR} to ${ADDR2} by @alice_wonder 0xdeadbeef`);
    expect(out).not.toContain(ADDR);
    expect(out).not.toContain(ADDR2);
    expect(out).not.toContain("@alice_wonder");
    expect(out).toContain("[REDACTED]");
    // Short non-address hex is untouched (spec: 0x ADDRESSES only).
    expect(out).toContain("0xdeadbeef");
  });

  it("redacts supplied server secrets", () => {
    const out = scrubText("token=supersecret123 end", ["supersecret123"]);
    expect(out).not.toContain("supersecret123");
    expect(out).toContain(REDACTED);
  });

  it("leaves benign text untouched", () => {
    expect(scrubText("fee-free everyday split · error rate 0.2%")).toBe(
      "fee-free everyday split · error rate 0.2%",
    );
  });
});

describe("scrubEnvelope", () => {
  const envelope = [
    JSON.stringify({
      event_id: "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6",
      sent_at: "2026-12-16T00:00:00.000Z",
      sdk: { name: "sentry.javascript.nextjs", version: "9.0.0" },
    }),
    JSON.stringify({
      type: "transaction",
      transaction: "/save",
      request: { url: "https://app.example/save", headers: { cookie: "session=***", authorization: "Bearer t" } },
    }),
    JSON.stringify({
      payload: {
        nonce: "n0nce-value",
        signedNonce: "sn-value",
        initialPayloadJson: "{\"chainId\":480}",
        signature: "0xdeadbeefcafe",
        idkitResponse: "{\"proof\":\"p\"}",
        merkle_root: "mr-value",
        nullifier_hash: "nh-value",
        proof: "p-value",
        wallet: ADDR,
      },
    }),
    `attachment:binary with @mallory and ${ADDR} proof=abc`,
  ].join("\n");

  const scrubbed = scrubEnvelope(envelope);
  const lines = scrubbed.split("\n");

  it("scrubs every SIWE/World-ID token field value", () => {
    for (const field of TOKEN_FIELDS) {
      expect(scrubbed).not.toMatch(new RegExp(`"${field}":"(?!\\[REDACTED\\])`));
    }
  });

  it("redacts addresses and handles inside JSON string values", () => {
    expect(scrubbed).not.toContain(ADDR);
    expect(scrubbed).not.toContain(ADDR2);
    expect(scrubbed).not.toContain("@mallory");
  });

  it("scrubs token fields on non-JSON lines via the fallback", () => {
    expect(lines[3]).toContain('proof="[REDACTED]"');
    expect(lines[3]).not.toContain("@mallory");
    expect(lines[3]).not.toContain(ADDR);
  });

  it("preserves envelope structure (4 newline-delimited lines, valid JSON)", () => {
    expect(lines).toHaveLength(4);
    expect(() => JSON.parse(lines[0] as string)).not.toThrow();
    expect(() => JSON.parse(lines[1] as string)).not.toThrow();
    expect(() => JSON.parse(lines[2] as string)).not.toThrow();
  });

  it("keeps non-secret metadata intact", () => {
    expect(lines[0]).toContain("sentry.javascript.nextjs");
    expect(scrubbed).toContain("/save");
  });
});

describe("parseSentryDsn / envelopeHeaderDsn", () => {
  it("parses a valid DSN into egress parts", () => {
    expect(parseSentryDsn("https://public@ingest.example.com/42")).toEqual({
      origin: "https://ingest.example.com",
      host: "ingest.example.com",
      projectId: "42",
    });
  });

  it("rejects garbage DSNs", () => {
    expect(parseSentryDsn("not-a-dsn")).toBeNull();
    expect(parseSentryDsn("https://public@host/")).toBeNull();
  });

  it("extracts a claimed dsn from the envelope header", () => {
    const raw = JSON.stringify({ event_id: "x", dsn: "https://k@host/1" }) + "\n{}";
    expect(envelopeHeaderDsn(raw)).toBe("https://k@host/1");
  });

  it("returns null when the header has no dsn or is malformed", () => {
    expect(envelopeHeaderDsn(JSON.stringify({ event_id: "x" }))).toBeNull();
    expect(envelopeHeaderDsn("garbage")).toBeNull();
  });

  it("builds X-Sentry-Auth and preserves org-subdomain DSN across scrubEnvelope", () => {
    const orgDsn = "https://pubkey123@o999999.ingest.us.sentry.io/42";
    expect(buildSentryAuthHeader(orgDsn)).toBe(
      "Sentry sentry_version=7, sentry_key=pubkey123, sentry_client=tanda-monitoring-tunnel/1.0",
    );
    expect(buildSentryAuthHeader("not-a-dsn")).toBeNull();
    expect(buildSentryAuthHeader("https://ingest.example.com/42")).toBeNull();

    const raw = [
      JSON.stringify({ event_id: "e1", dsn: orgDsn }),
      JSON.stringify({ type: "event" }),
      JSON.stringify({ message: `err ${ADDR} @mallory` }),
    ].join("\n");
    const scrubbed = scrubEnvelope(raw);
    expect(JSON.parse(scrubbed.split("\n")[0] as string).dsn).toContain(REDACTED);
    const stamped = stampEnvelopeDsn(scrubbed, orgDsn);
    expect(JSON.parse(stamped.split("\n")[0] as string).dsn).toBe(orgDsn);
    expect(stamped).not.toContain(ADDR);
    expect(stamped).not.toContain("@mallory");
    expect(stampEnvelopeDsn("not-json", orgDsn)).toBe("not-json");
  });
});

describe("ipKey / RateLimiter", () => {
  it("normalizes IPv6 to /64 and passes IPv4 through", () => {
    expect(ipKey("2001:db8:abcd:1234:5678:9abc:def0:1234")).toBe("2001:db8:abcd:1234");
    expect(ipKey("2001:db8:abcd:1234::1, 10.0.0.1")).toBe("2001:db8:abcd:1234");
    expect(ipKey("192.0.2.7")).toBe("192.0.2.7");
    expect(ipKey(null)).toBe("unknown");
  });

  it("allows RATE_LIMIT hits then trips, and resets after the window", () => {
    let now = 1_000;
    const limiter = new RateLimiter(3, 10_000, () => now);
    expect([limiter.allow("k"), limiter.allow("k"), limiter.allow("k")]).toEqual([true, true, true]);
    expect(limiter.allow("k")).toBe(false);
    now += 10_001;
    expect(limiter.allow("k")).toBe(true);
  });

  it("defaults to the decree limits (30/min)", () => {
    expect(RATE_LIMIT).toBe(30);
  });
});

describe("POST /api/monitoring route contract", () => {
  const ENV_DSN = "https://public@ingest.example.com/42";
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv("SENTRY_DSN", ENV_DSN);
    fetchMock = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function req(body: string, headers: Record<string, string> = {}) {
    return new Request("https://app.example/api/monitoring", {
      method: "POST",
      headers,
      body,
    });
  }

  it("405 on non-POST methods", async () => {
    const route = await import("@/app/api/monitoring/route");
    for (const m of [route.GET, route.PUT, route.PATCH, route.DELETE]) {
      const res = await m();
      expect(res.status).toBe(405);
    }
  });

  it("204 when SENTRY_DSN is unset/empty", async () => {
    vi.stubEnv("SENTRY_DSN", "");
    const { POST } = await import("@/app/api/monitoring/route");
    const res = await POST(req("anything"));
    expect(res.status).toBe(204);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("413 on bodies over 64 KiB", async () => {
    const { POST } = await import("@/app/api/monitoring/route");
    const res = await POST(req("x".repeat(MAX_BODY_BYTES + 1)));
    expect(res.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("403 when the envelope header claims a foreign host or projectId", async () => {
    const { POST } = await import("@/app/api/monitoring/route");
    const mk = (dsn: string) =>
      `${JSON.stringify({ event_id: "e1", dsn })}\n{"type":"transaction"}`;
    const resHost = await POST(req(mk("https://k@evil.example/42")));
    expect(resHost.status).toBe(403);
    const resProject = await POST(req(mk("https://k@ingest.example.com/99")));
    expect(resProject.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards the scrubbed envelope to the env-derived target with stripped headers", async () => {
    const { POST } = await import("@/app/api/monitoring/route");
    const body = [
      JSON.stringify({ event_id: "e1", dsn: ENV_DSN }),
      JSON.stringify({ type: "transaction", transaction: "/save" }),
      JSON.stringify({ payload: { nonce: "n0nce", wallet: ADDR } }),
    ].join("\n");
    const res = await POST(
      req(body, {
        "content-type": "application/x-sentry-envelope",
        cookie: "session=***",
        authorization: "Bearer t",
        "x-forwarded-for": "2001:db8:abcd:1234::9",
      }),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [target, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(target).toBe("https://ingest.example.com/api/42/envelope/");
    const forwarded = String(init.body);
    expect(JSON.parse(forwarded.split("\n")[0] as string).dsn).toBe(ENV_DSN);
    expect(forwarded).not.toContain("n0nce");
    expect(forwarded).not.toContain(ADDR);
    expect(forwarded).toContain(REDACTED);
    const fwdHeaders = new Headers(init.headers);
    expect(fwdHeaders.get("x-sentry-auth")).toBe(
      "Sentry sentry_version=7, sentry_key=public, sentry_client=tanda-monitoring-tunnel/1.0",
    );
    expect(fwdHeaders.get("cookie")).toBeNull();
    expect(fwdHeaders.get("authorization")).toBeNull();
    expect(fwdHeaders.get("x-forwarded-for")).toBeNull();
  });

  it("504 on forward timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const e = new DOMException("timed out", "TimeoutError");
        throw e;
      }),
    );
    const { POST } = await import("@/app/api/monitoring/route");
    const res = await POST(req("{}"));
    expect(res.status).toBe(504);
  });
});
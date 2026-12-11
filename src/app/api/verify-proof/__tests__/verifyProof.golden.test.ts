// @vitest-environment node
// S29E-VERIFY golden (t_c0534205 hygiene): /api/verify-proof must answer
// malformed JSON as a clean 400 with NO runtime error string in the payload,
// and must never leak the fetch error message on indexer degradation.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const RP = "app_test_rp";
process.env.RP_ID = RP;
process.env.INDEX_WRITE_KEY = "k";

beforeEach(() => {
  process.env.RP_ID = RP;
  process.env.INDEX_WRITE_KEY = "k";
});
afterEach(() => vi.unstubAllGlobals());

function post(body: string) {
  return new NextRequest("http://localhost/api/verify-proof", {
    method: "POST",
    body,
    headers: { "content-type": "application/json" },
  });
}

describe("POST /api/verify-proof", () => {
  it("malformed JSON body -> clean 400 with no error-string leakage", async () => {
    const { POST } = await import("../route.js");
    vi.stubGlobal("fetch", vi.fn());
    const res = await POST(post("{ not json"));
    expect(res.status).toBe(400);
    const j = await res.json();
    expect(j.error).toBe("invalid JSON body");
    // no leaked runtime detail in the served payload
    expect(JSON.stringify(j)).not.toMatch(/SyntaxError|Unexpected token|position \d+/);
  });

  it("indexer unreachable -> honest note with no error-string leak", async () => {
    const { POST } = await import("../route.js");
    const { keccak256, toBytes } = await import("viem");
    const bill = "0x" + "a".repeat(40);
    const wallet = "0x" + "b".repeat(40);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).startsWith("https://developer.world.org")) {
        return { ok: true, json: async () => ({}) } as Response;
      }
      throw new Error("connect ECONNREFUSED 127.0.0.1:8096"); // would leak if echoed
    }));
    const res = await POST(post(JSON.stringify({
      rp_id: RP,
      idkitResponse: { nonce: "n1", responses: [{ nullifier: "nullifier_1234567890abcdef", signal_hash: keccak256(toBytes(`${bill}:${wallet}`)) }] },
      bill, wallet,
    })));
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.granted).toBe(false);
    expect(j.note).toBe("indexer unreachable");
    expect(JSON.stringify(j)).not.toMatch(/ECONNREFUSED|127\.0\.0\.1/);
  });

  it("API-4: rejects off-list World ID action before calling upstream portal verify", async () => {
    const { POST } = await import("../route.js");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const res = await POST(post(JSON.stringify({
      rp_id: RP,
      idkitResponse: {
        nonce: "n1",
        action: "attacker:foreign_action",
        responses: [{ nullifier: "0x" + "1".repeat(64), signal_hash: "0x0" }],
      },
    })));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Invalid action");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("API-4: does not echo raw upstream portal error detail strings to clients", async () => {
    const { POST } = await import("../route.js");
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response('{"code":"internal_upstream_trace","detail":"secret_portal_diag"}', { status: 400 }),
    ));
    const res = await POST(post(JSON.stringify({
      rp_id: RP,
      idkitResponse: {
        nonce: "n1",
        action: "tanda_bill_settlement",
        responses: [{ nullifier: "0x" + "2".repeat(64), signal_hash: "0x0" }],
      },
    })));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({ error: "Verification failed" });
    expect(JSON.stringify(body)).not.toContain("secret_portal_diag");
  });

  it("API-4: VERCEL=1 skips local home-directory secret fallback and requires explicit allowed action", async () => {
    const { POST } = await import("../route.js");
    const { keccak256, toBytes } = await import("viem");
    process.env.VERCEL = "1";
    delete process.env.INDEX_WRITE_KEY;
    try {
      const bill = "0x" + "a".repeat(40);
      const wallet = "0x" + "b".repeat(40);
      const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchSpy);

      const missingAction = await POST(post(JSON.stringify({
        rp_id: RP,
        idkitResponse: { nonce: "n1", responses: [{ nullifier: "0x" + "3".repeat(64), signal_hash: keccak256(toBytes(`${bill}:${wallet}`)) }] },
        bill, wallet,
      })));
      expect(missingAction.status).toBe(400);
      expect(fetchSpy).not.toHaveBeenCalled();

      const validAction = await POST(post(JSON.stringify({
        rp_id: RP,
        idkitResponse: {
          nonce: "n1",
          action: "tanda_bill_settlement",
          responses: [{ nullifier: "0x" + "3".repeat(64), signal_hash: keccak256(toBytes(`${bill}:${wallet}`)) }],
        },
        bill, wallet,
      })));
      expect(validAction.status).toBe(200);
      const j = await validAction.json();
      expect(j.stateless).toBe(true);
      // Only developer.world.org was called — never local indexer write with a home-dir key
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      delete process.env.VERCEL;
    }
  });
});

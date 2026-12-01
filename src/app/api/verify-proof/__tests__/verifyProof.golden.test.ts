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
});

// @vitest-environment node
// CSO-P0-02a (card t_9d121251): /api/verify-proof fails closed — the World
// Developer Portal !ok duplicate-regex bypass is gone (any portal rejection is
// a clean 400), and a same-(bill, wallet) grant readback (indexer 409)
// requires a verified SIWE session matching the wallet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { keccak256, toBytes } from "viem";

const RP = "app_test_rp_sp0";
const BILL = "0x" + "a".repeat(40);
const WALLET = "0x" + "b".repeat(40);

process.env.RP_ID = RP;

beforeEach(() => {
  process.env.RP_ID = RP;
  process.env.INDEX_WRITE_KEY = "k";
  delete process.env.VERCEL;
});
afterEach(() => vi.unstubAllGlobals());

function post(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/api/verify-proof", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "content-type": "application/json", ...headers },
  });
}

function validProofBody() {
  return {
    rp_id: RP,
    idkitResponse: {
      nonce: "n1",
      responses: [
        {
          nullifier: "0x" + "9".repeat(64),
          signal_hash: keccak256(toBytes(`${BILL}:${WALLET}`)),
        },
      ],
    },
    bill: BILL,
    wallet: WALLET,
  };
}

describe("CSO-P0-02a verify-proof fail-closed", () => {
  it("portal !ok with a duplicate-matching body still fails closed 400 (no regex bypass)", async () => {
    const { POST } = await import("../route.js");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response('{"error":"nullifier already used","code":"duplicate_proof"}', {
          status: 400,
        }),
      ),
    );
    const res = await POST(post(validProofBody()));
    // Legacy bypass would have set alreadyVerified=true and continued to a 200.
    expect(res.status).toBe(400);
    const j = await res.json();
    expect(j).toEqual({ error: "Verification failed" });
    expect(JSON.stringify(j)).not.toContain("alreadyVerified");
  });

  it("indexer 409 same-(bill,wallet) readback without a verified SIWE session -> 403", async () => {
    const { POST } = await import("../route.js");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        if (u.startsWith("https://developer.world.org")) {
          return new Response("{}", { status: 200 });
        }
        if (u.includes("/grants")) {
          return new Response(JSON.stringify({ error: "already granted" }), { status: 409 });
        }
        throw new Error(`unexpected fetch ${u}`);
      }),
    );
    // No cookie header -> no session -> anonymous readback refused.
    const res = await POST(post(validProofBody()));
    expect(res.status).toBe(403);
    const j = await res.json();
    expect(j.error).toBe("verified session required for grant readback");
  });

  it("portal ok + fresh grant write (200) still succeeds without session", async () => {
    const { POST } = await import("../route.js");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        if (u.startsWith("https://developer.world.org")) {
          return new Response("{}", { status: 200 });
        }
        if (u.includes("/grants")) {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        throw new Error(`unexpected fetch ${u}`);
      }),
    );
    const res = await POST(post(validProofBody()));
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.granted).toBe(true);
    expect(j.alreadyGranted).toBe(false);
    expect(j).not.toHaveProperty("alreadyVerified");
  });
});
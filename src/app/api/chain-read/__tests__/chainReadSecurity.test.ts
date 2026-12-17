// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetStandingQuotaForTests } from "@/lib/standingQuota";
import { POST } from "../route";

const VALID_TARGET = "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1";

function makeRpcReq(
  body: unknown,
  headers: Record<string, string> = {},
) {
  return new NextRequest("https://app.tandabill.world/api/chain-read", {
    method: "POST",
    body: JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      origin: "https://app.tandabill.world",
      "sec-fetch-site": "same-origin",
      "x-vercel-forwarded-for": "2001:db8:c0de:1111::1",
      ...headers,
    },
  });
}

beforeEach(() => {
  resetStandingQuotaForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetStandingQuotaForTests();
});

describe("CSO-P0-05 /api/chain-read origin, batching, memoization & rate-limit security", () => {
  it("rejects cross-site Sec-Fetch-Site and untrusted Origin with 403", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const rCross = await POST(
      makeRpcReq(
        { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] },
        { "sec-fetch-site": "cross-site" },
      ),
    );
    expect(rCross.status).toBe(403);
    expect((await rCross.json()).error).toBe("cross_site_forbidden");

    const rOrigin = await POST(
      makeRpcReq(
        { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] },
        { origin: "https://attacker.invalid" },
      ),
    );
    expect(rOrigin.status).toBe(403);
    expect((await rOrigin.json()).error).toBe("origin_not_allowed");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects zero/precompile eth_call targets with 400", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const rPrecompile = await POST(
      makeRpcReq({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_call",
        params: [{ to: "0x0000000000000000000000000000000000000001", data: "0x" }, "latest"],
      }),
    );
    expect(rPrecompile.status).toBe(400);
    expect((await rPrecompile.json()).error).toBe("call_to_invalid");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("forwards a 10-call JSON-RPC batch as 1 single upstream HTTP request", async () => {
    const fetchSpy = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? "[]")) as Array<{ id: number }>;
      expect(Array.isArray(payload)).toBe(true);
      expect(payload).toHaveLength(10);
      return new Response(
        JSON.stringify(payload.map((entry) => ({ jsonrpc: "2.0", id: entry.id, result: `0x${entry.id}` }))),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    const batch = Array.from({ length: 10 }, (_, idx) => ({
      jsonrpc: "2.0",
      id: 100 + idx,
      method: "eth_call",
      params: [{ to: VALID_TARGET, data: "0x06fdde03" }, "latest"],
    }));

    const res = await POST(makeRpcReq(batch));
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = (await res.json()) as Array<{ id: number; result: string }>;
    expect(body).toHaveLength(10);
    expect(body[0].id).toBe(100);
    expect(body[9].id).toBe(109);
  });

  it("memoizes eth_blockNumber within 2s (2 calls -> 1 upstream fetch)", async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x123456" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);

    const r1 = await POST(makeRpcReq({ jsonrpc: "2.0", id: 7, method: "eth_blockNumber", params: [] }));
    const r2 = await POST(makeRpcReq({ jsonrpc: "2.0", id: 8, method: "eth_blockNumber", params: [] }));
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect((await r1.json()).id).toBe(7);
    expect((await r2.json()).id).toBe(8);
  });

  it("throttles >60 requests per minute per IPv6 /64 subnet with 429", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x1e0" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    for (let i = 1; i <= 60; i += 1) {
      const r = await POST(
        makeRpcReq(
          { jsonrpc: "2.0", id: i, method: "eth_chainId", params: [] },
          { "x-vercel-forwarded-for": `2001:db8:cafe:4800::${i.toString(16)}` },
        ),
      );
      expect(r.status).toBe(200);
    }
    const throttled = await POST(
      makeRpcReq(
        { jsonrpc: "2.0", id: 61, method: "eth_chainId", params: [] },
        { "x-vercel-forwarded-for": "2001:db8:cafe:4800::ff" },
      ),
    );
    expect(throttled.status).toBe(429);
  });
});

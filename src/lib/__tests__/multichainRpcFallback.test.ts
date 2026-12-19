import { afterEach, describe, expect, it, vi } from "vitest";
import { SCAN_CHAINS, scanAllChains } from "../multichainTrustEngine";

const VITALIK = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";

function okBatchResponse(): Response {
  return new Response(
    JSON.stringify([
      { jsonrpc: "2.0", id: 1, result: "0x5" },
      { jsonrpc: "2.0", id: 2, result: "0x" },
      { jsonrpc: "2.0", id: 3, result: "0x100" },
    ]),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

describe("SCAN_CHAINS keyless public RPC failover", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("falls back to secondary public RPCs across all 6 chains when primaries return 503", async () => {
    const primarySet = new Set(SCAN_CHAINS.map((c) => c.rpcUrl));
    const secondarySet = new Set(SCAN_CHAINS.map((c) => c.fallbackRpcUrls?.[0]).filter(Boolean));
    const called: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      called.push(url);
      if (primarySet.has(url)) {
        return new Response("upstream unavailable", { status: 503 });
      }
      if (secondarySet.has(url)) {
        return okBatchResponse();
      }
      throw new Error(`Unexpected RPC URL: ${url}`);
    });

    const networks = await scanAllChains(VITALIK);
    expect(networks).toHaveLength(6);
    expect(networks.every((n) => n.reachable)).toBe(true);
    expect(networks.every((n) => n.active)).toBe(true);
    expect(called.filter((u) => primarySet.has(u))).toHaveLength(6);
    expect(called.filter((u) => secondarySet.has(u))).toHaveLength(6);
  });

  it("does not fan out to fallback RPCs when primary endpoints succeed", async () => {
    const primarySet = new Set(SCAN_CHAINS.map((c) => c.rpcUrl));
    const called: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      called.push(url);
      if (primarySet.has(url)) {
        return okBatchResponse();
      }
      throw new Error(`Fallback should not be called when primary succeeds: ${url}`);
    });

    const networks = await scanAllChains(VITALIK);
    expect(networks).toHaveLength(6);
    expect(networks.every((n) => n.reachable)).toBe(true);
    expect(called).toHaveLength(6);
  });

  it("retries next candidate when primary throws or returns malformed JSON-RPC array", async () => {
    const primaryUrls = new Map(SCAN_CHAINS.map((c) => [c.rpcUrl, c]));
    const called: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      called.push(url);
      const chain = primaryUrls.get(url);
      if (chain) {
        if (chain.chainId % 2 === 0) {
          throw new Error("network timeout");
        }
        return new Response(JSON.stringify([{ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "busy" } }]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return okBatchResponse();
    });

    const networks = await scanAllChains(VITALIK);
    expect(networks.every((n) => n.reachable)).toBe(true);
    expect(called.length).toBe(12);
  });
});

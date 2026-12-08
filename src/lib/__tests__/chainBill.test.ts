import { afterEach, describe, expect, it, vi } from "vitest";
import { maskBits, readChainBill } from "../chainBill";
import { encodeAbiParameters, encodeFunctionResult } from "viem";
import { billAbi } from "../chainBill";

// UGLY-1 (t_b7c72897) goldens: the mask decoder is the entire trust surface
// of state-synthesized events - bits are exactly what the contract stores.
describe("chainBill.maskBits (Direct Truth mask decode)", () => {
  it("zero mask -> no seats", () => expect(maskBits(BigInt(0))).toEqual([]));
  it("LSB only -> seat 0", () => expect(maskBits(BigInt(1))).toEqual([0]));
  it("0b1010 -> seats 1 and 3", () =>
    expect(maskBits(BigInt(10))).toEqual([1, 3]));
  it("full 4-seat mask", () =>
    expect(maskBits(BigInt(0b1111))).toEqual([0, 1, 2, 3]));
  it("high bit (seat 129) stays precise past Number.MAX_SAFE_INTEGER", () => {
    const m = BigInt(1) << BigInt(129);
    expect(maskBits(m)).toEqual([129]);
  });
  it("MAX_SEATS-wide alternating mask keeps ordering ascending", () => {
    const bits = maskBits((BigInt(1) << BigInt(256)) - BigInt(1));
    expect(bits.length).toBe(256);
    expect(bits[0]).toBe(0);
    expect(bits[255]).toBe(255);
    expect(bits).toEqual([...bits].sort((a, b) => a - b));
  });
});

describe("chainBill P0 RPC timeout & chunking regressions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const BILL = "0xc0901cfd785c31dcb7c4f93620f46ead11910222";
  const ZERO = "0x0000000000000000000000000000000000000000";

  function mockBillRpc() {
    const rpcUrls: string[] = [];
    const getLogsRanges: Array<{ fromBlock: string; toBlock: string }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      rpcUrls.push(url);
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        id?: number;
        method?: string;
        params?: Array<{ to?: string; data?: string; fromBlock?: string; toBlock?: string }>;
      };
      const id = body.id ?? 1;
      if (body.method === "eth_blockNumber") {
        return Response.json({ jsonrpc: "2.0", id, result: "0x24e1000" });
      }
      if (body.method === "eth_getLogs") {
        const q = body.params?.[0];
        if (q?.fromBlock && q?.toBlock) {
          getLogsRanges.push({ fromBlock: q.fromBlock, toBlock: q.toBlock });
        }
        return Response.json({ jsonrpc: "2.0", id, result: [] });
      }
      const data = body.params?.[0]?.data ?? "";
      // owner(): 0x8da5cb5b
      if (data.startsWith("0x8da5cb5b")) {
        return Response.json({
          jsonrpc: "2.0",
          id,
          result: encodeFunctionResult({ abi: billAbi, functionName: "owner", result: BILL }),
        });
      }
      // token(): 0xfc0c546a
      if (data.startsWith("0xfc0c546a")) {
        return Response.json({
          jsonrpc: "2.0",
          id,
          result: encodeFunctionResult({ abi: billAbi, functionName: "token", result: ZERO }),
        });
      }
      // escrowBalance(): 0xc3656222 / activeSeatCount(): 0x208469f3 — return 0 for both
      if (data.startsWith("0x") && data.length === 10) {
        return Response.json({
          jsonrpc: "2.0",
          id,
          result: encodeAbiParameters([{ type: "uint256" }], [BigInt(0)]),
        });
      }
      // seats(0) / settlements(0) -> clean revert
      return Response.json({
        jsonrpc: "2.0",
        id,
        error: { code: 3, message: "execution reverted" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    return { rpcUrls, getLogsRanges };
  }

  it("includeLogs:false skips eth_getLogs completely and avoids thirdweb 429 trap", async () => {
    const { rpcUrls, getLogsRanges } = mockBillRpc();
    const res = await readChainBill(BILL, { includeLogs: false });
    expect(res.as_of_block).toBe(0x24e1000);
    expect(getLogsRanges).toEqual([]);
    expect(rpcUrls.some((u) => u.includes("thirdweb"))).toBe(false);
  });

  it("includeLogs:true chunks eth_getLogs into <= 100-block spans", async () => {
    const { getLogsRanges } = mockBillRpc();
    await readChainBill(BILL, { includeLogs: true });
    expect(getLogsRanges.length).toBeGreaterThan(0);
    expect(getLogsRanges.length).toBeLessThanOrEqual(5);
    for (const r of getLogsRanges) {
      const span = BigInt(r.toBlock) - BigInt(r.fromBlock) + BigInt(1);
      expect(span).toBeGreaterThan(BigInt(0));
      expect(span).toBeLessThanOrEqual(BigInt(100));
    }
  });
});

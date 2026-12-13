import { describe, expect, it } from "vitest";

import { BENCHMARK_HANDLE_MAP, resolveBenchmarkHandle } from "@/lib/benchmarkHandles";

describe("resolveBenchmarkHandle — U4 Gate-B A typed-handle fix", () => {
  it("resolves the typed benchmark handle with or without the leading @", () => {
    for (const q of ["vitalik.eth", "@vitalik.eth", "  @VITALIK.ETH  "]) {
      const r = resolveBenchmarkHandle(q);
      expect(r?.handle).toBe("vitalik.eth");
      expect(r?.lower).toBe(BENCHMARK_HANDLE_MAP["vitalik.eth"]);
      expect(r?.token).toBe("@vitalik.eth");
    }
  });

  it("returns null for non-benchmark handles, addresses and empties", () => {
    expect(resolveBenchmarkHandle("alice")).toBeNull();
    expect(resolveBenchmarkHandle("vitalik")).toBeNull();
    expect(resolveBenchmarkHandle("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045")).toBeNull();
    expect(resolveBenchmarkHandle("")).toBeNull();
  });
});

import { VITALIK_BENCHMARK_WALLET } from "@/components/WalletTrustShowcase";

describe("U4.8 P0 — char-35 typo fix: vitalik.eth resolves to the 64-Info benchmark wallet", () => {
  it("BENCHMARK_HANDLE_MAP['vitalik.eth'] === VITALIK_BENCHMARK_WALLET (case-insensitive)", () => {
    expect(BENCHMARK_HANDLE_MAP["vitalik.eth"].toLowerCase()).toBe(
      VITALIK_BENCHMARK_WALLET.toLowerCase(),
    );
  });
  it("resolveBenchmarkHandle('vitalik.eth').lower is the checksummed benchmark wallet lowercased", () => {
    expect(resolveBenchmarkHandle("vitalik.eth")?.lower).toBe(
      VITALIK_BENCHMARK_WALLET.toLowerCase(),
    );
  });
});

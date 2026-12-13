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

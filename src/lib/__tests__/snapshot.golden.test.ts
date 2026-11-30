// #152 golden guard — snapshot bridge-gap topic0 must equal the keccak of the
// canonical V2 ABI event BillInitialized(address,address). Hand-typed constants
// drift from the ABI; this pin makes a silent divergence impossible. Offline,
// no network: pure hash + shape assertions.
import { describe, expect, it } from "vitest";
import { keccak256, toBytes } from "viem";
import abi from "../../abi/TandaBillV2.json";

const EVENTS = (Array.isArray(abi) ? abi : (abi as { abi: unknown[] }).abi).filter(
  (e): e is { type: string; name: string; inputs: { type: string; indexed?: boolean }[] } =>
    typeof e === "object" && e !== null && (e as { type?: string }).type === "event",
);

const BILL_INIT = EVENTS.find((e) => e.name === "BillInitialized");
const SIG = "BillInitialized(address,address)";

describe("snapshot topic0 (#152)", () => {
  it("ABI carries BillInitialized(address,address), both indexed", () => {
    expect(BILL_INIT).toBeDefined();
    expect(BILL_INIT!.inputs.map((i) => i.type)).toEqual(["address", "address"]);
    expect(BILL_INIT!.inputs.every((i) => i.indexed)).toBe(true);
  });
  it("topic0 is the keccak of the canonical signature, byte-exact", () => {
    expect(keccak256(toBytes(SIG))).toBe(
      "0x24dc5ada2b726791fa145e2059c857f0f3aa97c5e7664e54cb7b9e3400e49bb4",
    );
  });
  it("snapshot.ts pins TOPIC0 to the ABI-derived value (no stale BillCreated hex)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../snapshot.ts", import.meta.url), "utf-8");
    expect(src).toContain(
      'const TOPIC0 = "24dc5ada2b726791fa145e2059c857f0f3aa97c5e7664e54cb7b9e3400e49bb4"',
    );
    expect(src).not.toContain("b6216d646e5d618b749776ebeba03f10245718ba2872d5b57ce0ebac8d3beae9");
  });
});

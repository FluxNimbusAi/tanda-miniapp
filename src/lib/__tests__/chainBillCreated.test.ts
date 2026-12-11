// S-29B-2 (D3) — chain-rung decode goldens. topic0 is COMPUTED with viem
// keccak256 and pinned against the LIVE value confirmed on 4801 (run 673
// receipt probe) — hand-typed hex is banned, drift fails the suite.
import { describe, expect, it } from "vitest";
import { keccak256, toBytes } from "viem";
import {
  BILLCREATED_SIG,
  BILLCREATED_TOPIC0,
  billCreatedFromReceipt,
} from "@/lib/chainBillCreated";
import factoryAbi from "@/abi/TandaBillFactory.json";

const FACTORY = "0x010872d47bd7bb001037577a15d090556bfd24c3";
const BILL_LOWER = "0xaa008477ef17c1229cbf7be003455ba9172816c3";
const BILL_EIP55 = "0xAA008477Ef17C1229CBf7be003455ba9172816C3"; // viem getAddress

const topicFor = (addr: string) =>
  "0x" + "0".repeat(24) + addr.replace(/^0x/, "").toLowerCase();

describe("chainBillCreated (S-29B-2 D3)", () => {
  it("pins topic0 to the live-verified keccak of the ABI event signature", () => {
    expect(BILLCREATED_TOPIC0).toBe(keccak256(toBytes(BILLCREATED_SIG)));
    expect(BILLCREATED_TOPIC0).toBe(
      "0xb6216d646e5d618b749776ebeba03f10245718ba2872d5b57ce0ebac8d3beae9",
    );
    // the signature string must match the ABI item (no drift from src/abi)
    const ev = (factoryAbi as { type: string; name?: string }[]).find(
      (e) => e.type === "event" && e.name === "BillCreated",
    ) as unknown as { name: string; inputs: { type: string; indexed?: boolean }[] };
    const sig = `${ev.name}(${ev.inputs.map((i) => i.type).join(",")})`;
    expect(sig).toBe(BILLCREATED_SIG);
  });

  it("decodes a mined createBill receipt to the checksummed bill", () => {
    const out = billCreatedFromReceipt(
      {
        status: "0x1",
        to: FACTORY,
        logs: [
          { address: "0xdead000000000000000000000000000000000000", topics: [] },
          {
            address: FACTORY.toUpperCase().replace("0X", "0x"),
            topics: [
              BILLCREATED_TOPIC0,
              topicFor(BILL_LOWER),
              topicFor(FACTORY),
              topicFor("0x66145f38cbac35ca6f1dfb4914df98f1614aea88"),
            ],
          },
        ],
      },
      FACTORY as `0x${string}`,
    );
    expect(out).toEqual({ status: "success", bill_address: BILL_EIP55 });
  });

  it("null receipt is pending, not a fake terminal", () => {
    expect(billCreatedFromReceipt(null, FACTORY as `0x${string}`)).toEqual({
      status: "pending",
    });
  });

  it("wrong target, reverted tx or missing event -> no_event", () => {
    expect(
      billCreatedFromReceipt(
        { status: "0x1", to: "0x" + "11".repeat(20), logs: [] },
        FACTORY as `0x${string}`,
      ).status,
    ).toBe("no_event");
    expect(
      billCreatedFromReceipt(
        { status: "0x0", to: FACTORY, logs: [] },
        FACTORY as `0x${string}`,
      ).status,
    ).toBe("no_event");
    expect(
      billCreatedFromReceipt(
        {
          status: "0x1",
          to: FACTORY,
          logs: [
            { address: FACTORY, topics: ["0x" + "ff".repeat(32), topicFor(BILL_LOWER)] },
          ],
        },
        FACTORY as `0x${string}`,
      ).status,
    ).toBe("no_event");
  });

  it("decodes TandaRouter and ERC-4337 EntryPoint outer receipt.to when factory emits BillCreated", () => {
    const TANDA_ROUTER = "0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6";
    const ENTRYPOINT = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";
    const factoryLog = {
      address: FACTORY,
      topics: [
        BILLCREATED_TOPIC0,
        topicFor(BILL_LOWER),
        topicFor(TANDA_ROUTER),
        topicFor("0x79A02482A880bCE3F13e09Da970dC34db4CD24d1"),
      ],
    };

    expect(
      billCreatedFromReceipt(
        { status: "0x1", to: TANDA_ROUTER, logs: [factoryLog] },
        FACTORY as `0x${string}`,
      ),
    ).toEqual({ status: "success", bill_address: BILL_EIP55 });

    expect(
      billCreatedFromReceipt(
        { status: "0x1", to: ENTRYPOINT, logs: [factoryLog] },
        FACTORY as `0x${string}`,
      ),
    ).toEqual({ status: "success", bill_address: BILL_EIP55 });
  });

  it("rejects spoofed BillCreated topic0 logs emitted by non-factory addresses", () => {
    const out = billCreatedFromReceipt(
      {
        status: "0x1",
        to: "0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6",
        logs: [
          {
            address: "0xdead000000000000000000000000000000000000",
            topics: [BILLCREATED_TOPIC0, topicFor(BILL_LOWER)],
          },
        ],
      },
      FACTORY as `0x${string}`,
    );
    expect(out).toEqual({ status: "no_event" });
  });
});

// ENGINE-102 golden matrix (t_f64fd929): fundEscrowBatch PERMIT2 leg shape.
// Anchored to the anvil fork rehearsal of LIVE 4801 state @37705728 — tanda-sync
// proofs/ENGINE101_FORK_REHEARSAL_20261129.json (sha256_LF a045357f680cf2ae08a12b46ed7b85e5
// fc1c116037119643255ad90ae0ea6...). The #108 bundle (erc20 approve + callBill only)
// reverts AllowanceExpired(0) 0xd81b2f2e on the fork: permit2.transferFrom consumes its
// internal [payer][token][spender=bill] allowance, which is PER BILL, never standing.
// SELECTOR CORRECTION (this tick, live probe): the proof's label "ec0c6c45" is a
// transcription error — keccak("approve(address,address,uint160,uint48)") = 0x87517c45,
// and the LIVE permit2 dispatcher @0x000000000022D473030F116dDEE9F6B43aC78BA3 (9152 B,
// 4801, probed 2026-11-29) contains PUSH4 87517c45 and NOT ec0c6c45. The fork leg3 landed
// (status 0x1) precisely because the rehearsal encoder used the real signature hash.
// These goldens pin the fork-proven 3-leg shape so a leg can never silently disappear again.
import { describe, it, expect, vi, afterEach } from "vitest";
import { toFunctionSelector } from "viem";

vi.mock("@worldcoin/minikit-js", () => ({ MiniKit: { sendTransaction: vi.fn() } }));

import {
  fundEscrowBatch,
  FACTORY,
  USDC,
  PERMIT2,
  addrArg,
  uintArg,
} from "@/lib/world/hooks";
import { DEPLOY_STATE } from "@/config/deployState";

const MAX_UINT160 = BigInt("1461501637330902918203684832716283019655932542975");

// Fork receipt values (ENGINE101 proof — real bill clone deployed on the fork state):
const FORK_BILL = "0xc2a4e25dfe8c6443d71bdb7c3a1e59748c86fdf5";
const FORK_AMOUNT = BigInt(5000000); // 5.00 USDC
const FORK_EXP = 1798551025; // fork_ts 1795959025 + 30d
// Exact calldata broadcast successfully on the fork (proof /exact_callbill_calldata):
const FORK_CALLBILL_CALLDATA =
  "0x7396c6bd000000000000000000000000c2a4e25dfe8c6443d71bdb7c3a1e59748c86fdf5" +
  "0000000000000000000000000000000000000000000000000000000000000040" +
  "0000000000000000000000000000000000000000000000000000000000000024" +
  "1e0d5429" +
  "00000000000000000000000000000000000000000000000000000000004c4b40" +
  "00000000000000000000000000000000000000000000000000000000";

afterEach(() => vi.useRealTimers());

describe("pins (fork-coordinate cross-check)", () => {
  it("deployState pins == ENGINE-101 live 4801 probes", () => {
    expect(USDC.toLowerCase()).toBe("0x66145f38cbac35ca6f1dfb4914df98f1614aea88");
    expect(PERMIT2.toLowerCase()).toBe("0x000000000022d473030f116ddee9f6b43ac78ba3");
    expect(FACTORY.toLowerCase()).toBe(DEPLOY_STATE.factory.toLowerCase());
  });
  it("permit2 approve selector == live bytecode dispatch 0x87517c45", () => {
    expect(toFunctionSelector("approve(address,address,uint160,uint48)")).toBe("0x87517c45");
  });
});

describe("fundEscrowBatch — default bundle (first funding of a bill)", () => {
  const legs = fundEscrowBatch(FORK_BILL, FORK_AMOUNT, { permit2Expiration: FORK_EXP });
  it("ships 3 legs targeting USDC -> PERMIT2 -> FACTORY (allowlist-safe)", () => {
    expect(legs.map((l) => l.to)).toEqual([USDC, PERMIT2, FACTORY]);
  });
  it("leg1 = standing ERC-20 approve(PERMIT2, MAX_UINT160) on USDC", () => {
    expect(legs[0].data).toBe(
      `0x095ea7b3${addrArg(PERMIT2)}${uintArg(MAX_UINT160)}` as `0x${string}`,
    );
  });
  it("leg2 = PER-BILL PERMIT2.approve(USDC, bill, MAX_UINT160, exp) — the ENGINE-101 fix", () => {
    expect(legs[1].data).toBe(
      `0x87517c45${addrArg(USDC)}${addrArg(FORK_BILL)}${uintArg(MAX_UINT160)}${uintArg(FORK_EXP)}` as `0x${string}`,
    );
  });
  it("leg3 == fork-broadcast callBill calldata byte-for-byte", () => {
    expect(legs[2].data).toBe(FORK_CALLBILL_CALLDATA as `0x${string}`);
  });
});

describe("fundEscrowBatch — skipPermit2Approve (repeat funding)", () => {
  const legs = fundEscrowBatch(FORK_BILL, FORK_AMOUNT, {
    skipPermit2Approve: true,
    permit2Expiration: FORK_EXP,
  });
  it("ships 2 legs: the PER-BILL permit2 leg NEVER disappears with the standing leg", () => {
    expect(legs.map((l) => l.to)).toEqual([PERMIT2, FACTORY]);
  });
  it("permit2 leg identical to the default-bundle leg2", () => {
    const full = fundEscrowBatch(FORK_BILL, FORK_AMOUNT, { permit2Expiration: FORK_EXP });
    expect(legs[0].data).toBe(full[1].data);
  });
});

describe("fundEscrowBatch — default expiration", () => {
  it("now + 30d under a frozen clock", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(1795959025 * 1000)); // fork_ts from the proof
    const legs = fundEscrowBatch(FORK_BILL, BigInt(1));
    const expWord = legs[1].data.slice(10 + 64 * 3);
    expect(expWord).toBe(uintArg(FORK_EXP)); // == 1798551025
  });
});

describe("fundEscrowBatch — uint160 bound", () => {
  it("throws RangeError above MAX_UINT160 (V2 L325 mirror)", () => {
    expect(() => fundEscrowBatch(FORK_BILL, MAX_UINT160 + BigInt(1))).toThrow(RangeError);
  });
});

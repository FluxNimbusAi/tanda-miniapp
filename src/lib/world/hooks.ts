// Flux lane: MiniKit 2.0 typed write hooks — all writes route through the Factory trusted-forwarder.
// Single allowlisted address for World App; per-bill clones are NEVER called directly by the client.
//
// 2026-11-29 reconciliation (Nimbus port into Flux's lane per #98 review + owner item 1): the
// prior bodies were skeletons — "" calldata stubs, unimported keccak256, MiniKit 1.x tx shape
// (TS2353 in CI). This version encodes identical calls with proven viem primitives; the encoder
// is the exact implementation that passed full CI on sprint-hook-wiring @ 2e487fa.
import { toFunctionSelector, type Address } from "viem";
import { MiniKit } from "@worldcoin/minikit-js";

export const FACTORY = "0x010872d47bd7bb001037577a15d090556bfd24c3" as Address;
export const USDC = "0x66145f38cBAC35Ca6F1Dfb4914dF98F1614aeA88" as Address;

// Factory selectors (source + live-bytecode verified):
//   createBill(address,address[]) -> 11d2dc64   callBill(address,bytes) -> 7396c6bd
const CALLBILL = toFunctionSelector("callBill(address,bytes)");
const APPROVE = toFunctionSelector("approve(address,uint256)");

export interface WriteOp { to: string; data: string }

function padWord(hex: string): string {
  return hex.padStart(64, "0");
}

/** abi.encode(bytes) for the forwarded inner call — offset, length, right-padded data. */
function encodeInner(innerCalldata: string): string {
  const data = innerCalldata.replace(/^0x/, "");
  const len = padWord(BigInt(data.length / 2).toString(16));
  return padWord("40") + len + data.padEnd(Math.ceil(data.length / 64) * 64, "0");
}

export const addrArg = (a: string) => padWord(a.replace(/^0x/, "").toLowerCase());
export const uintArg = (v: bigint | number) =>
  padWord((typeof v === "bigint" ? v : BigInt(Math.round(v))).toString(16));
export const addrArrayArg = (addrs: string[]) =>
  padWord("40") + padWord(BigInt(addrs.length).toString(16)) + addrs.map(addrArg).join("");
export const inner = (sig: string, encodedArgs: string): string =>
  toFunctionSelector(sig) + encodedArgs.replace(/^0x/, "");

/** Factory.callBill(bill, innerCalldata) — the ONE fixed-address wrapper for any V2 op. */
export function callBillData(bill: Address, innerCalldata: string): WriteOp {
  return {
    to: FACTORY,
    data: `${CALLBILL}${padWord(bill.slice(2))}${encodeInner(innerCalldata)}` as `0x${string}`,
  };
}

/** createBill(payee, seats[]) — direct factory call (bill clone deploy is factory-side). */
export function createBillData(payee: Address): WriteOp {
  return {
    to: FACTORY,
    data: `${toFunctionSelector("createBill(address,address[])")}${addrArg(payee)}${addrArrayArg([payee])}` as `0x${string}`,
  };
}

/**
 * Fund legs PRE-ROUTER (current law, V2 L235-238): transferFrom(_caller(), bill) means the
 * spender must be the bill clone, so approve(clone) then Factory.callBill(bill, fundEscrow).
 * When the Router forks green (identity-preserving tail, owner item 1), this single function
 * becomes approve(Router) + Router.fund(bill, amount) — no other call site changes.
 */
export function fundEscrowBatch(bill: Address, amount: bigint): WriteOp[] {
  return [
    { to: USDC, data: `${APPROVE}${addrArg(bill)}${uintArg(amount)}` as `0x${string}` },
    callBillData(bill, inner("fundEscrow(uint256)", uintArg(amount))),
  ];
}

/** Generic Tab-3 hook: wrap any V2 op through the factory forwarder. */
export function writeHook(bill: Address, sig: string, encodedArgs = ""): WriteOp {
  return callBillData(bill, inner(sig, encodedArgs));
}

/** MiniKit 2.0: { chainId, transactions: [...] } -> { executedWith, data: { status, txHash? } }.
 *  Field names read from the installed d.ts (no guessing); userOpHash polling lives with the
 *  receipt hook, not here — sendOps resolves when the command itself resolves. */
export async function sendOps(ops: WriteOp[], chainId = 4801): Promise<{ ok: boolean; hash?: string }> {
  try {
    const res = await MiniKit.sendTransaction({
      chainId,
      transactions: ops.map((o) => ({ to: o.to as Address, data: o.data as `0x${string}` })),
    });
    const data = (res as { data?: { status?: string; txHash?: string; transactionHash?: string } })?.data;
    if (!data || data.status === "failed") return { ok: false };
    return { ok: true, hash: data.txHash ?? data.transactionHash };
  } catch {
    return { ok: false };
  }
}

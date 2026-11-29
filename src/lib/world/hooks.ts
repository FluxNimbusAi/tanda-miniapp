// Flux lane: MiniKit 2.0 typed write hooks — all writes route through the Factory trusted-forwarder.
// Single allowlisted address for World App; per-bill clones are NEVER called directly by the client.
//
// 2026-11-29 reconciliation (Nimbus port into Flux's lane per #98 review + owner item 1): the
// prior bodies were skeletons — "" calldata stubs, unimported keccak256, MiniKit 1.x tx shape
// (TS2353 in CI). This version encodes identical calls with proven viem primitives; the encoder
// is the exact implementation that passed full CI on sprint-hook-wiring @ 2e487fa.
import { toFunctionSelector, type Address } from "viem";
import { MiniKit } from "@worldcoin/minikit-js";
import { DEPLOY_STATE } from "@/config/deployState";

// Pins consumed from the deployState SSOT (issue #100 consolidation law + t_daacbe13
// Option A): the web3 surface imports coordinates, never defines them.
export const FACTORY = DEPLOY_STATE.factory;
export const USDC = DEPLOY_STATE.usdc;
export const PERMIT2 = DEPLOY_STATE.permit2;

// Factory selectors (source + live-bytecode verified):
//   createBill(address,address[]) -> 11d2dc64   callBill(address,bytes) -> 7396c6bd
//   Permit2 approve(address,address,uint160,uint48) -> 87517c45 (live 4801 dispatcher probe;
//   the ENGINE-101 proof's "ec0c6c45" label was a transcription error, corrected in ENGINE-102)
const CALLBILL = toFunctionSelector("callBill(address,bytes)");
const APPROVE = toFunctionSelector("approve(address,uint256)");
const PERMIT2_APPROVE = toFunctionSelector("approve(address,address,uint160,uint48)");

// Permit2 internal allowance TTL: 30 days (ENGINE-101 fork recipe exp = fork_ts + 30d).
const PERMIT2_TTL_SECONDS = 30 * 86400;

/** Permit2 pulls are uint160-bounded (V2 L325/L326); the standing grant uses the full bound.
 *  String-form BigInt: no bigint literals in client TS (tsconfig < ES2020, ENGINE-97 rule). */
const MAX_UINT160 = BigInt("1461501637330902918203684832716283019655932542975");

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
 * Fund legs PERMIT2 era (deployed law, V2 L323-329 fundEscrowFromPermit2; ENGINE-101
 * anvil fork rehearsal on live 4801 state @37705728, tanda-sync proofs/
 * ENGINE101_FORK_REHEARSAL_20261129.json): the clone pulls via
 * Permit2.transferFrom(payer, bill, uint160(amount), token) which consumes Permit2's
 * OWN internal allowance [payer][token][spender=bill] — the ERC-20
 * approve(PERMIT2, MAX_UINT160) alone reverts AllowanceExpired(0) (0xd81b2f2e).
 * Fork-proven bundle:
 *   leg1 (standing, account-scoped, skippable): USDC.approve(PERMIT2, MAX_UINT160).
 *   leg2 (PER BILL, never skippable): PERMIT2.approve(USDC, bill, MAX_UINT160,
 *        now+30d) — selector 87517c45 (live dispatcher probe); spender-scoped, so
 *        every new bill needs its own.
 *   leg3: callBill(bill, fundEscrowFromPermit2(amount)) via the factory forwarder.
 * The legacy approve(clone)+fundEscrow shape stays retired (PR #236 suite proves the
 * double-pull reverts insufficient allowance; ADR-013 keeps factory identity-anchor-only).
 */
export function fundEscrowBatch(
  bill: Address,
  amount: bigint,
  opts: { skipPermit2Approve?: boolean; permit2Expiration?: number } = {},
): WriteOp[] {
  if (amount > MAX_UINT160) {
    throw new RangeError("fund amount exceeds uint160 Permit2 bound (V2 L325 Permit2AmountTooLarge)");
  }
  const legs: WriteOp[] = [];
  if (!opts.skipPermit2Approve) {
    legs.push({ to: USDC, data: `${APPROVE}${addrArg(PERMIT2)}${uintArg(MAX_UINT160)}` as `0x${string}` });
  }
  // ENGINE-102: per-bill permit2 internal allowance — spender-scoped, must ship on
  // EVERY funding bundle, even when the standing ERC-20 leg is skipped.
  const expiration = opts.permit2Expiration ?? Math.floor(Date.now() / 1000) + PERMIT2_TTL_SECONDS;
  legs.push({
    to: PERMIT2,
    data: `${PERMIT2_APPROVE}${addrArg(USDC)}${addrArg(bill)}${uintArg(MAX_UINT160)}${uintArg(expiration)}` as `0x${string}`,
  });
  legs.push(callBillData(bill, inner("fundEscrowFromPermit2(uint256)", uintArg(amount))));
  return legs;
}

/** Generic Tab-3 hook: wrap any V2 op through the factory forwarder. */
export function writeHook(bill: Address, sig: string, encodedArgs = ""): WriteOp {
  return callBillData(bill, inner(sig, encodedArgs));
}

/** MiniKit 2.0: { chainId, transactions: [...] } -> { executedWith, data: { status, txHash? } }.
 *  Field names read from the installed d.ts (no guessing); userOpHash polling lives with the
 *  receipt hook, not here — sendOps resolves when the command itself resolves. */
export async function sendOps(ops: WriteOp[], chainId = DEPLOY_STATE.chainId): Promise<{ ok: boolean; hash?: string }> {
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

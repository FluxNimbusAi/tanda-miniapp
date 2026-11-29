// UI-side write lane (Nimbus ownership): builds the EXACT two-leg payloads from
// the factory source verdicts (Factory L61-70 callBill forwarder; V2 L235
// fundEscrow pull) using viem primitives. All tx legs target the SINGLE
// allowlisted factory address — per-bill clones are never called from here,
// which is what keeps World App's fixed-address allowlist valid.
// When Flux's src/lib/world hooks graduate from skeleton to shipped, this file
// becomes a thin re-export of his — call sites stay identical.
import { toFunctionSelector, type Address } from "viem";
import { MiniKit } from "@worldcoin/minikit-js";

export const FACTORY = "0x010872d47bd7bb001037577a15d090556bfd24c3" as Address;
export const USDC = "0x66145f38cBAC35Ca6F1Dfb4914dF98F1614aeA88" as Address;

const CALLBILL = toFunctionSelector("callBill(address,bytes)");
const APPROVE = toFunctionSelector("approve(address,uint256)");

function padWord(hex: string): string {
  return hex.padStart(64, "0");
}

/** abi.encode(bytes) for the inner call — head offset (0x20), length, right-padded data. */
function encodeInner(innerCalldata: string): string {
  const data = innerCalldata.replace(/^0x/, "");
  const len = padWord(BigInt(data.length / 2).toString(16));
  const padded = data.padEnd(Math.ceil(data.length / 64) * 64, "0");
  return padWord("40") + len + padded;
}

/** Factory.callBill(bill, innerCalldata) — one fixed-address tx wrapping any V2 op. */
export function callBillData(bill: Address, innerCalldata: string): { to: Address; data: `0x${string}` } {
  return {
    to: FACTORY,
    data: `${CALLBILL}${padWord(bill.slice(2))}${encodeInner(innerCalldata)}` as `0x${string}`,
  };
}

export function createBillData(payee: Address): { to: Address; data: `0x${string}` } {
  return { to: FACTORY, data: (toFunctionSelector("createBill(address,address[])") + addrArg(payee) + addrArrayArg([payee])) as `0x${string}` };
}

export function inner(sig: string, encodedArgs: string): string {
  return toFunctionSelector(sig) + encodedArgs.replace(/^0x/, "");
}

export const addrArg = (a: string) => padWord(a.replace(/^0x/, "").toLowerCase());
export const uintArg = (v: bigint | number) => padWord((typeof v === 'bigint' ? v : BigInt(Math.round(v))).toString(16));
export const addrArrayArg = (addrs: string[]) =>
  padWord("40") + padWord(BigInt(addrs.length).toString(16)) + addrs.map(addrArg).join("");

/** Tab 3 fund legs (source-verified): approve goes to the CLONE as spender, then callBill(fundEscrow). */
export function fundEscrowBatch(bill: Address, amount: bigint) {
  return [
    { to: USDC, data: `${APPROVE}${addrArg(bill)}${uintArg(amount)}` as `0x${string}` },
    callBillData(bill, inner("fundEscrow(uint256)", uintArg(amount))),
  ];
}

export async function sendOps(ops: Array<{ to: string; data: string }>): Promise<{ ok: boolean; hash?: string }> {
  try {
  type SendResult = { status?: unknown; success?: unknown; transactionHash?: string; hash?: string; data?: { transactionHash?: string } } | false | undefined;
  const send = (MiniKit as unknown as { sendTransaction?: (arg: unknown) => Promise<SendResult> }).sendTransaction;
  if (!send) return { ok: false };
  const res = await send(ops.length === 1 ? ops[0] : ops);
  const hash = res?.transactionHash ?? res?.hash ?? (res && typeof res === 'object' && 'data' in res ? res.data?.transactionHash : undefined) ?? undefined;
  return { ok: res !== false && (res?.status ?? res?.success) !== false, hash };
    const hash = res?.transactionHash ?? res?.hash ?? res?.data?.transactionHash ?? undefined;
    return { ok: (res?.status ?? res?.success) !== false, hash };
  } catch {
    return { ok: false };
  }
}

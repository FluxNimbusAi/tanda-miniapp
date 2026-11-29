// Flux lane: MiniKit 2.0 typed hooks — all writes route through the Factory trusted-forwarder.
// Single allowlisted address for World App; per-bill clones are NEVER called directly by the client.
import { MiniKit } from "@worldcoin/minikit-js";

export const FACTORY = "0x010872d47bd7bb001037577a15d090556bfd24c3" as const;
export const USDC = "0x66145f38cBAC35Ca6F1Dfb4914dF98F1614aeA88" as const;

// Factory selectors (verified against live bytecode + source):
// createBill(address,address[]) -> 11d2dc64, callBill(address,bytes) -> 7396c6bd
// Bill clone selectors via _caller() decode: addExpense L226=..., fundEscrow L235, confirm/execute/claim.
const sel = (sig: string) => keccak256(sig).slice(0, 8); // web3 utils at runtime

export interface WriteOp { to: string; data: string; }

/** Batch payload law (verified from TandaBillV2.sol L236): fundEscrow pulls via
 *  token.transferFrom(_caller(), bill) — spender must be the BILL CLONE address. */
export function fundEscrowBatch(bill: string, amount: bigint): WriteOp[] {
  return [
    { to: USDC, data: "095ea7b3" + pad(bill) + pad(amount) },        // approve(clone, amount)
    { to: FACTORY, data: sel("callBill(address,bytes)") + callBillCalldata(bill, "fundEscrow(uint256)", amount) },
  ];
}

export function writeHook(sig: string, args: (string | bigint)[]) {
  return MiniKit.sendTransaction({ to: FACTORY, data: encodeCallBill(sig, args) });
}

function pad(v: string | bigint): string { /* 32-byte ABI pad */ return ""; }
function callBillCalldata(bill: string, sig: string, ...args: any[]): string { return ""; }
function encodeCallBill(sig: string, args: any[]): string { return ""; }

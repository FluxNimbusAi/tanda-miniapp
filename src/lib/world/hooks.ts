// Flux lane: MiniKit 2.0 typed write hooks — all writes route through the Factory trusted-forwarder.
// Single allowlisted address for World App; per-bill clones are NEVER called directly by the client.
//
// 2026-11-29 reconciliation (Nimbus port into Flux's lane per #98 review + owner item 1): the
// prior bodies were skeletons — "" calldata stubs, unimported keccak256, MiniKit 1.x tx shape
// (TS2353 in CI). This version encodes identical calls with proven viem primitives; the encoder
// is the exact implementation that passed full CI on sprint-hook-wiring @ 2e487fa.
import { toFunctionSelector, type Address } from "viem";
import { MiniKit } from "@worldcoin/minikit-js";
import { CHAIN, CHAIN_SUPPORTED } from "@/config/chainProfile";
import { DEPLOY_STATE, DEPLOY_STATE_480 } from "@/config/deployState";
import { sendBrowserOps } from "@/lib/browserWrite";
import { probeCapability } from "@/lib/capability";
import { classifySendOpsError, type OpsFailReason } from "@/lib/deadEnds";
import { readPreferredRdns } from "@/lib/preferredWallet";
import { normalizeRelayerPoll } from "@/lib/userOpStatus";

// Pins consumed from the deployState SSOT (issue #100 consolidation law + t_daacbe13
// Option A): the web3 surface imports coordinates, never defines them.
// #241 DEPLOY STAMP: the write plane follows the profile — rehearsal pair by
// default (every merged golden byte-identical), LIVE stamped 480 coordinates
// on mainnet builds. An unstamped/garbage profile can never reach mainnet
// values: the guard keeps rehearsal dark.
const WRITE_LANE = CHAIN_SUPPORTED && CHAIN.isMainnet ? DEPLOY_STATE_480 : DEPLOY_STATE;
export const FACTORY = WRITE_LANE.factory;
export const USDC = WRITE_LANE.usdc;
export const PERMIT2 = WRITE_LANE.permit2;
// SHIP 3a (owner directive 2026-12-13): every post-create write leg routes through
// the WHITELISTED Router (Portal entrypoint) on MAINNET. FACTORY stays direct ONLY
// for createBill (clone deploy — Router exposes no create path) and on the 4801
// rehearsal lane (no router deployed there); one-line owner alert filed per directive.
const ROUTER_MAIN: Address = DEPLOY_STATE_480.router;
export const ROUTER: Address = ROUTER_MAIN;
const R_CONFIRM = toFunctionSelector("confirm(address,uint256)");
const R_EXECUTE = toFunctionSelector("execute(address,uint256)");
const R_CLAIM = toFunctionSelector("claim(address,uint256)");
const R_REFUND = toFunctionSelector("refund(address,uint256)");
const R_ADD_EXPENSE = toFunctionSelector("addExpense(address,uint256)");
const R_INITIATE = toFunctionSelector("initiateSettlement(address)");
const R_REFUND_EXPIRED = toFunctionSelector("refundExpired(address)");
export const R_FUND_FROM = toFunctionSelector("fundFrom(address,address,uint256)");
/** Inner-sig -> Router pass-through selector (TandaRouterV2 L92-120, each _requireVerifiedClone). */
const ROUTER_BY_SIG: Record<string, string> = {
  "confirmSettlement(uint256)": R_CONFIRM,
  "executeSettlement(uint256)": R_EXECUTE,
  "claimSettlement(uint256)": R_CLAIM,
  "refundSettlement(uint256)": R_REFUND,
  "addExpense(uint256)": R_ADD_EXPENSE,
  "initiateSettlement()": R_INITIATE,
  "refundExpired()": R_REFUND_EXPIRED,
};

// Factory selectors (source + live-bytecode verified):
//   createBill(address,address[]) -> 11d2dc64   callBill(address,bytes) -> 7396c6bd
const CALLBILL = toFunctionSelector("callBill(address,bytes)");
const APPROVE = toFunctionSelector("approve(address,uint256)");
// Permit2 IAllowanceTransfer.approve(token,spender,uint160,uint48) -> 0x87517c45
// (viem-computed AND found in LIVE Permit2 dispatch bytecode; the ENGINE-101 proof-file
// label "0xec0c6c45" was an annotation slip — that value is absent from live code, and
// the fork's leg-3 tx succeeded because its script encoded the signature correctly.)
const PERMIT2_APPROVE = toFunctionSelector("approve(address,address,uint160,uint48)");

/** Permit2 pulls are uint160-bounded (SC2/SC3); client leg 1 never uses MAX_UINT160.
 *  String-form BigInt: no bigint literals in client TS (tsconfig < ES2020, ENGINE-97 rule). */
const MAX_UINT160 = BigInt("1461501637330902918203684832716283019655932542975");
export const MAX_TTL = DEPLOY_STATE_480.maxTtl;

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

/**
 * createBill(token, seats[]) — direct factory call (bill clone deploy is
 * factory-side). S-29B-2 rank-5 fix: the ABI (src/abi/TandaBillFactory.json)
 * is createBill(address token, address[] seats) — the FIRST arg is the escrow
 * TOKEN, not the payee. The pre-fix body passed the payee as token, so every
 * /create bill deployed with an EOA as its escrow token and all later
 * funding/claim legs were invalid (two classes of bill in production).
 * Canonical token = USDC from the deployState SSOT; payee enters as seat 0,
 * identical to the TandaBill home path (encodeFunctionData [usdc, seatsList]).
 */
export function createBillData(payee: Address, seats: Address[] = [payee]): WriteOp {
  return {
    to: FACTORY,
    data: `${toFunctionSelector("createBill(address,address[])")}${addrArg(USDC)}${addrArrayArg(seats)}` as `0x${string}`,
  };
}

/**
 * S29B-3-FIX (P0-1): the LIVE 4801 write surface, source-verdict signatures.
 * The pre-fix BillScreen hand-rolled addExpense(string)/confirmSettlement()/
 * executeSettlement()/claimPayout() — selectors that exist in NO contract version,
 * so every Tab-3 action reverted on-chain while the UI claimed 'sent'. These keys
 * are the only names Tab 3 may encode; tab3Encoders.golden pins each against
 * src/abi/TandaBillV2.json AND the pinned live-selector hexes.
 * NOTE: registerSeat(bytes32,address,bytes) is deliberately ABSENT — it is
 * post-0e3966dc9 (#182) and not live on 4801 (impl keccak 3683cfe0). Burn lanes
 * gate through src/lib/implSurface.ts instead.
 */
export const LIVE_SIGS = {
  addExpense: "addExpense(uint256)",
  initiateSettlement: "initiateSettlement()",
  confirmSettlement: "confirmSettlement(uint256)",
  executeSettlement: "executeSettlement(uint256)",
  claimSettlement: "claimSettlement(uint256)",
  refundSettlement: "refundSettlement(uint256)",
  fundEscrowFromPermit2: "fundEscrowFromPermit2(uint256)",
} as const;

export type LiveFn = keyof typeof LIVE_SIGS;

/** Tab-3 bill action: factory.callBill(bill, fn(settlementId|amount)) through the
 *  ONE allowlisted forwarder. settlementId/amount is REQUIRED for uint256-arg fns
 *  (live ABI); initiateSettlement takes none. */
export function billActionData(bill: Address, fn: LiveFn, arg?: bigint): WriteOp {
  const sig = LIVE_SIGS[fn];
  const takesArg = sig.includes("(uint256)");
  if (takesArg && arg === undefined) {
    throw new RangeError(`${fn} requires a uint256 argument on the live ABI`);
  }
  return callBillData(bill, inner(sig, takesArg ? uintArg(arg as bigint) : ""));
}

/**
 * Fund legs PERMIT2 batch — ENGINE-102 corrected shape (fork-proven @
 * proofs/ENGINE101_FORK_REHEARSAL_20261129.json; the #108 two-leg doc-comment was WRONG:
 * Permit2.transferFrom consumes its OWN internal allowance [payer][token][spender=bill],
 * so the ERC-20 approve alone reverts AllowanceExpired(0) 0xd81b2f2e).
 * Batch per docs.world.org/mini-apps/commands/send-transaction (MiniKit v2):
 *   1. ERC20.approve(PERMIT2, exactAmount)         — token-level exact bound (CSO-P1-03);
 *      World App forbids raw ERC20 approvals inside sendTransaction (pass skipTokenApprove: true),
 *      kept exact-bound for browser wallets (never MAX_UINT160).
 *   2. PERMIT2.approve(token, bill, amount, exp)   — internal allowance for the clone as
 *      spender; defaults to `0` (World App same-tx requirement to prevent
 *      `permit_deadline_too_long`; Uniswap Permit2 converts expiration=0 to a same-block
 *      `uint48(block.timestamp)` fuse where `block.timestamp > expiration` is false).
 *   3. Factory.callBill(bill, fundEscrowFromPermit2(amount))  — V2 L323-329 pull
 * Portal allowlist: PERMIT2 is called DIRECTLY in leg 2 -> must be a Contract Entrypoint
 * alongside factory, else invalid_contract. Legacy approve(clone)+fundEscrow stays retired
 * (PR #236 contradiction suite).
 */
export function fundEscrowBatch(
  bill: Address,
  amount: bigint,
  opts: { skipTokenApprove?: boolean; expiration?: number; nowSec?: number; token?: Address; includeClearLeg?: boolean } = {},
): WriteOp[] {
  // S29B-3-FIX (P0-1): a zero-amount fund batch is ALWAYS a bug — Permit2 leg 2
  // grants nothing and fundEscrowFromPermit2(0) reverts EscrowEmpty. The pre-fix
  // BillScreen shipped fundEscrowBatch(bill, BigInt(0)) with no amount input
  // Tab-3-wide: 'fund sent 0x…' while funding zero. Fail loudly, never silently.
  if (amount <= BigInt(0)) {
    throw new RangeError("fund amount must be > 0 (6-decimal USDC units)");
  }
  if (amount >= MAX_UINT160) {
    throw new RangeError("fund amount violates exact uint160 Permit2 bound (SC2 infinite approval banned)");
  }
  const expiration = opts.expiration ?? 0;
  if (expiration !== 0) {
    if (!Number.isInteger(expiration) || expiration <= 0) {
      throw new RangeError("Permit2 expiration must be 0 or positive unix seconds");
    }
    const refNow = opts.nowSec ?? Math.floor(Date.now() / 1000);
    if (expiration <= refNow || expiration > refNow + MAX_TTL) {
      throw new RangeError(`Permit2 expiration must be strictly inside (nowSec, nowSec + ${MAX_TTL}s] (SC1)`);
    }
  }
  const tok = opts.token ?? USDC;
  const legs: WriteOp[] = [];
  if (!opts.skipTokenApprove) {
    legs.push({ to: tok, data: `${APPROVE}${addrArg(PERMIT2)}${uintArg(amount)}` as `0x${string}` });
  }
  // SHIP 3a: mainnet Router._fundFrom reads allowance(msg.sender, token, ROUTER) —
  // the permit2 spender must be the Router, not the clone. Rehearsal lane keeps the
  // clone spender (factory pull path).
  const spender = CHAIN.isMainnet ? ROUTER_MAIN : bill;
  legs.push({
    to: PERMIT2,
    data: `${PERMIT2_APPROVE}${addrArg(tok)}${addrArg(spender)}${uintArg(amount)}${uintArg(expiration)}` as `0x${string}`,
  });
  if (CHAIN.isMainnet) {
    legs.push({
      to: ROUTER_MAIN,
      data: `${R_FUND_FROM}${addrArg(bill)}${addrArg(tok)}${uintArg(amount)}` as `0x${string}`,
    });
  } else {
    legs.push(callBillData(bill, inner("fundEscrowFromPermit2(uint256)", uintArg(amount))));
  }
  if (opts.includeClearLeg) {
    legs.push({
      to: PERMIT2,
      data: `${PERMIT2_APPROVE}${addrArg(tok)}${addrArg(spender)}${uintArg(BigInt(0))}${uintArg(0)}` as `0x${string}`,
    });
  }
  return legs;
}

/** Generic Tab-3 hook: mainnet routes every V2 op through the whitelisted Router
 *  pass-through (TandaRouterV2 L92-120); rehearsal lane keeps the factory forwarder. */
export function routerOpData(
  bill: Address,
  sig: string,
  encodedArgs = "",
  mainnet: boolean = CHAIN.isMainnet,
): WriteOp | null {
  const rSel = mainnet ? ROUTER_BY_SIG[sig] : undefined;
  if (!rSel) return null;
  return {
    to: ROUTER_MAIN,
    data: `${rSel}${padWord(bill.slice(2))}${encodedArgs.replace(/^0x/, "")}` as `0x${string}`,
  };
}

export function writeHook(bill: Address, sig: string, encodedArgs = ""): WriteOp {
  return routerOpData(bill, sig, encodedArgs) ?? callBillData(bill, inner(sig, encodedArgs));
}

/** MiniKit 2.0.3: { chainId, transactions } -> { executedWith, data: { userOpHash,
 *  status: 'success', from, timestamp } }; every failure THROWS a
 *  SendTransactionError with one of 13 codes (read from the installed build,
 *  chunk-AH3WTRZY.js). S29B-4 (t_64696f38) rank 11: the outcome is STRUCTURED —
 *  user cancel / wrong network / daily limit / allowlist miss each carry their
 *  own reason instead of collapsing into one boolean — and the pollable
 *  userOpHash is RETURNED (the old txHash field does not exist in the v2
 *  payload, so this function previously could never hand callers anything
 *  trackable; the rank-6 shape fix is folded in because recovery without a
 *  hash is impossible). Receipt polling lives with useUserOpStatus, not here. */
export type OpsResult =
  | { ok: true; hash?: string; lane?: "eip1193" | "minikit" }
  | { ok: false; reason: OpsFailReason; detail: string };

export async function sendOps(
  ops: WriteOp[],
  chainId = WRITE_LANE.chainId,
): Promise<OpsResult> {
  if (typeof window !== "undefined") {
    let inWorldApp = (window as { WorldApp?: unknown }).WorldApp != null;
    if (!inWorldApp) {
      try {
        inWorldApp = typeof MiniKit?.isInstalled === "function" && MiniKit.isInstalled();
      } catch {
        inWorldApp = false;
      }
    }
    if (!inWorldApp && (probeCapability(window) === "eip1193" || readPreferredRdns() !== null)) {
      return sendBrowserOps(ops, chainId);
    }
  }
  try {
    const res = await MiniKit.sendTransaction({
      chainId,
      transactions: ops.map((o) => ({ to: o.to as Address, data: o.data as `0x${string}` })),
    });
    const data = (res as {
      data?: { status?: string; userOpHash?: string };
    })?.data;
    if (!data)
      return { ok: false, reason: "not_ready", detail: "MiniKit answered with no result payload" };
    if (data.status && data.status !== "success")
      return { ok: false, reason: "failed", detail: `MiniKit status=${data.status}` };
    // rank-6 fail-closed (t_64696f38 CI reds @97b6457): the ONLY trackable
    // success in the MiniKit 2.0.3 payload is userOpHash — legacy txHash/
    // transactionHash fields do not exist there, so accepting them as success
    // hands callers an id useUserOpStatus can never poll. Untrackable success
    // is NOT success.
    if (!data.userOpHash)
      return { ok: false, reason: "not_ready", detail: "success payload carried no userOpHash" };
    return { ok: true, hash: data.userOpHash };
  } catch (err) {
    const c = classifySendOpsError(err);
    return { ok: false, reason: c.reason, detail: c.detail || c.code };
  }
}

export type WriteConfirmationResult = {
  confirmed: boolean;
  txHash?: string;
  via: "minikit_relayer" | "chain_receipt";
  error?: string;
};

export async function pollWriteConfirmation(
  result: OpsResult,
  opts: {
    txStatusPath?: string;
    rpcUrl?: string;
    intervalMs?: number;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<WriteConfirmationResult> {
  if (!result.ok || !result.hash) {
    return {
      confirmed: false,
      via: "minikit_relayer",
      error: !result.ok ? result.detail : "missing_hash",
    };
  }
  const fetchFn = opts.fetchImpl ?? fetch;
  const intervalMs = opts.intervalMs ?? 1500;
  const timeoutMs = opts.timeoutMs ?? 60000;
  const deadline = Date.now() + timeoutMs;

  if (result.lane === "eip1193") {
    const rpcUrl = opts.rpcUrl ?? CHAIN.rpcUrl;
    for (;;) {
      try {
        const res = await fetchFn(rpcUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "eth_getTransactionReceipt",
            params: [result.hash],
          }),
          cache: "no-store",
        });
        if (res.ok) {
          const payload = (await res.json().catch(() => null)) as {
            result?: { status?: string; transactionHash?: string } | null;
          } | null;
          const receipt = payload?.result;
          if (receipt) {
            if (receipt.status === "0x1") {
              return {
                confirmed: true,
                txHash: receipt.transactionHash ?? result.hash,
                via: "chain_receipt",
              };
            }
            if (receipt.status === "0x0") {
              return {
                confirmed: false,
                txHash: receipt.transactionHash ?? result.hash,
                via: "chain_receipt",
                error: "transaction_reverted",
              };
            }
          }
        }
      } catch {
        // transient RPC failure; keep polling until timeoutMs
      }
      if (Date.now() >= deadline) {
        return {
          confirmed: false,
          txHash: result.hash,
          via: "chain_receipt",
          error: "confirmation_timeout",
        };
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  const base = (opts.txStatusPath ?? "/api/v2/minikit/transaction").replace(/\/+$/, "");
  for (;;) {
    try {
      const res = await fetchFn(`${base}/${result.hash}`, { cache: "no-store" });
      if (res.ok) {
        const body = await res.json().catch(() => null);
        const poll = normalizeRelayerPoll(body);
        if (poll.relayer === "completed") {
          return { confirmed: true, txHash: poll.txHash, via: "minikit_relayer" };
        }
        if (poll.relayer === "failed") {
          return { confirmed: false, via: "minikit_relayer", error: poll.detail };
        }
      }
    } catch {
      // transient relayer error; keep polling until timeoutMs
    }
    if (Date.now() >= deadline) {
      return { confirmed: false, via: "minikit_relayer", error: "confirmation_timeout" };
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

export function refundExpiredCallBillData(bill: Address): WriteOp {
  return callBillData(bill, inner("refundExpired()", ""));
}

export function addSeatCallBillData(bill: Address, seatWallet: Address): WriteOp {
  return callBillData(bill, inner("addSeat(address)", addrArg(seatWallet)));
}

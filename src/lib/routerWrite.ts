// PHASE 2A write-lane facade — the SINGLE switch point between the merged
// factory lane (V3 pair, callBill forwarder) and the TandaRouter lane
// (static router + Permit2 bundles, PR #263 §3.1/§3.5). Every component
// build goes through here, so flipping NEXT_PUBLIC_TANDA_ROUTER_480 moves the
// whole write surface at once and nothing else has to change.
//
// Lane-dark guarantee: while TANDA_ROUTER is null (pre-deploy-stamp, and the
// whole of 4801 today), every branch below delegates byte-for-byte to the
// existing factory encoders — the merged goldens keep pinning live behavior.
import { type Address } from 'viem';

import { DEPLOY_STATE } from '@/config/deployState';
import { TANDA_ROUTER } from '@/config/router2a';
import {
  buildDepositBundle,
  refundExpiredLeg,
  routedActionLeg,
  routerCreateBillLeg,
  shouldIncludeTokenApprove,
  type BundleLeg,
  type RoutedAction,
} from '@/lib/routerBundle';
import {
  billActionData,
  createBillData,
  fundEscrowBatch,
  refundExpiredCallBillData,
  type LiveFn,
  type WriteOp,
} from '@/lib/world/hooks';

export type Lane = 'router' | 'factory';

/** Which lane a write rides right now. */
export function activeLane(): Lane {
  return TANDA_ROUTER !== null ? 'router' : 'factory';
}

/**
 * createBill(token, seats). Router lane: single leg to the static router.
 * Factory lane: the legacy USDC-only factory encoding — a WLD bill cannot
 * exist there (the deployed V3 pair is USDC-only), so null = caller must
 * block the action with honest copy (zero-dead-button law).
 */
export function laneCreateBill(
  token: Address,
  seats: Address[],
): { lane: Lane; ops: WriteOp[] } | { lane: Lane; ops: null; error: string } {
  if (TANDA_ROUTER) {
    return { lane: 'router', ops: [routerCreateBillLeg(TANDA_ROUTER, token, seats)] };
  }
  if (token.toLowerCase() !== DEPLOY_STATE.usdc.toLowerCase()) {
    return {
      lane: 'factory',
      ops: null,
      // #247 DEFECT-3 (owner phone catch 12-03): plain user-facing sentence.
      // The old copy named the internal router component ("TandaRouter") —
      // dev jargon in a shipped string (L2 forbidden-string gate). A
      // mainnet-480 build never reaches this branch: the router lane is live
      // there and WLD rides it immediately.
      error: 'WLD bills settle on World Chain mainnet — USDC works here.',
    };
  }
  return { lane: 'factory', ops: [createBillData(seats[0], seats)] };
}

/**
 * Deposit bundle. Router lane: conditional 3/4-leg Permit2 bundle (arm +
 * fundFrom + SC2 clear, plus the token-approve leg when the pre-check says
 * the wallet is virgin to Permit2 for this token). Factory lane: the frozen
 * fundEscrowBatch — same bytes as every merged golden pins today.
 */
export function laneDeposit(args: {
  bill: Address;
  token: Address;
  amount: bigint;
  /** ERC-20 allowance(user -> PERMIT2) read; null = unknown = include leg 1. */
  permit2Allowance: bigint | null;
  /** Best-known chain clock (block timestamp; wall clock fallback). */
  nowSec: number;
  ttlSeconds?: number;
}): { lane: Lane; ops: WriteOp[] } {
  if (TANDA_ROUTER) {
    const bundle = buildDepositBundle({
      router: TANDA_ROUTER,
      bill: args.bill,
      token: args.token,
      amount: args.amount,
      needsTokenApprove: shouldIncludeTokenApprove(args.permit2Allowance, args.amount),
      ttlSeconds: args.ttlSeconds,
      nowSec: args.nowSec,
    });
    return { lane: 'router', ops: bundle.legs };
  }
  return { lane: 'factory', ops: fundEscrowBatch(args.bill, args.amount) };
}

/** Router verbs the merged router actually routes (PR #263 surface). */
const ROUTED: Partial<Record<LiveFn, RoutedAction>> = {
  confirmSettlement: 'confirm',
  executeSettlement: 'execute',
  claimSettlement: 'claim',
  refundSettlement: 'refund',
};

/**
 * Lifecycle action. Router lane: static-router verb. For the two clone ops
 * the merged router does NOT route yet (initiateSettlement, addExpense) the
 * factory lane keeps serving them — on the router chain that is a hard null
 * with honest copy, flagged to the contract lane (PR #263 follow-up), never
 * a silently dead button.
 */
export function laneAction(
  bill: Address,
  fn: LiveFn,
  arg?: bigint,
): { lane: Lane; ops: WriteOp[] } | { lane: Lane; ops: null; error: string } {
  if (TANDA_ROUTER) {
    const routed = ROUTED[fn];
    if (routed) {
      return { lane: 'router', ops: [routedActionLeg(TANDA_ROUTER, bill, routed, arg ?? BigInt(0))] };
    }
    return {
      lane: 'router',
      ops: null,
      // #247 (L2 gate): no internal component names in user copy — the old
      // sentence shipped the word "TandaRouter" into served chunks.
      error: `${fn} is not available on this network yet.`,
    };
  }
  return { lane: 'factory', ops: [billActionData(bill, fn, arg)] };
}

/** Permissionless post-MAX_HOLD rescue (A10). Router lane: routed leg; Factory
 *  lane: wraps bill.refundExpired() through the allowlisted factory.callBill
 *  forwarder so D1 post-expiry rescue remains live without a router stamp. */
export function laneRefundExpired(bill: Address): BundleLeg {
  if (TANDA_ROUTER) return refundExpiredLeg(TANDA_ROUTER, bill);
  const op = refundExpiredCallBillData(bill);
  return { to: op.to as Address, data: op.data as `0x${string}` };
}

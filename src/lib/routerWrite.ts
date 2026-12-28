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
import { DEFAULT_DEPOSIT_TTL, TANDA_ROUTER } from '@/config/router2a';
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
  addSeatCallBillData,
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
 * Clone-level routing check: only forward lifecycle/deposit legs through
 * TandaRouter when the clone itself is bound to TANDA_ROUTER. Clones deployed
 * directly by TandaBillFactory have router() == address(0) (or revert), so
 * routing them through TandaRouter hits ForeignRouter() (0x6366073a); they must
 * use the factory.callBill / direct escrow lane instead. If `billRouter` is
 * omitted (`undefined`), keep router preference when TANDA_ROUTER is active.
 */
export function cloneUsesRouter(billRouter?: string | null): boolean {
  if (!TANDA_ROUTER) return false;
  if (billRouter === undefined) return true;
  if (!billRouter || /^0x0+$/i.test(billRouter)) return false;
  return billRouter.toLowerCase() === TANDA_ROUTER.toLowerCase();
}

/**
 * Deposit bundle. Inside World App (`inWorldApp === true`), World App validates
 * every Permit2 approval and requires `expiration = 0` (same-transaction fuse)
 * while auto-approving ERC-20 tokens to Permit2, so all clones — both legacy
 * and router-bound — deposit via the 2-leg factory escrow batch (`expiration=0`,
 * `skipTokenApprove=true`). Outside World App, router-bound clones ride the
 * conditional 3/4-leg Permit2 bundle and factory clones use `fundEscrowBatch`
 * with a bounded Permit2 TTL so sequential EOA legs stay valid across blocks.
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
  /** Clone's bound bill.router() address, if known from bill-status oracle. */
  billRouter?: string | null;
  /** True when executing inside World App MiniKit (120s Permit2 TTL + trailing SC2 clear, no raw ERC20 approve). */
  inWorldApp?: boolean;
}): { lane: Lane; ops: WriteOp[] } {
  if (args.inWorldApp) {
    const ttl = args.ttlSeconds ?? DEFAULT_DEPOSIT_TTL;
    const nowFloor = Math.floor(args.nowSec);
    if (TANDA_ROUTER && cloneUsesRouter(args.billRouter)) {
      const bundle = buildDepositBundle({
        router: TANDA_ROUTER,
        bill: args.bill,
        token: args.token,
        amount: args.amount,
        needsTokenApprove: false,
        ttlSeconds: ttl,
        nowSec: nowFloor,
      });
      return { lane: 'router', ops: bundle.legs };
    }
    return {
      lane: 'factory',
      ops: fundEscrowBatch(args.bill, args.amount, {
        token: args.token,
        expiration: nowFloor + ttl,
        nowSec: nowFloor,
        skipTokenApprove: true,
        includeClearLeg: true,
      }),
    };
  }
  if (TANDA_ROUTER && cloneUsesRouter(args.billRouter)) {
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
  const browserTtl =
    args.inWorldApp === false
      ? Math.floor(args.nowSec) + (args.ttlSeconds ?? DEFAULT_DEPOSIT_TTL)
      : 0;
  return {
    lane: 'factory',
    ops: fundEscrowBatch(args.bill, args.amount, {
      token: args.token,
      expiration: browserTtl,
      nowSec: Math.floor(args.nowSec),
      skipTokenApprove:
        args.permit2Allowance !== null &&
        !shouldIncludeTokenApprove(args.permit2Allowance, args.amount),
    }),
  };
}

/** Router verbs the merged router actually routes (PR #263 surface). */
const ROUTED: Partial<Record<LiveFn, RoutedAction>> = {
  confirmSettlement: 'confirm',
  executeSettlement: 'execute',
  claimSettlement: 'claim',
  refundSettlement: 'refund',
};

/**
 * Lifecycle action. Router lane: static-router verb for settlement lifecycle
 * operations (confirm/execute/claim/refund) on router-bound clones, and static
 * factory.callBill forwarder for factory-era clones and the two owner-only clone
 * verbs (initiateSettlement, addExpense).
 */
export function laneAction(
  bill: Address,
  fn: LiveFn,
  arg?: bigint,
  billRouter?: string | null,
): { lane: Lane; ops: WriteOp[] } | { lane: Lane; ops: null; error: string } {
  // billRouter is the API-symmetric hint consumed by cloneUsesRouter(); the
  // lane decision here is governed by TANDA_ROUTER under the Portal whitelist law.
  void billRouter;
  if (TANDA_ROUTER) {
    // Owner Portal law (2026-12-13): the whitelisted static Router accepts ANY
    // verified clone (_requireVerifiedClone), so factory-era clones ride it too —
    // factory.callBill stays direct ONLY where the Router has no verb (createBill).
    const routed = ROUTED[fn];
    if (routed) {
      return { lane: 'router', ops: [routedActionLeg(TANDA_ROUTER, bill, routed, arg ?? BigInt(0))] };
    }
  }
  return { lane: 'factory', ops: [billActionData(bill, fn, arg)] };
}

/** Permissionless post-MAX_HOLD rescue (A10). Router lane: routed leg on
 *  router-bound clones; Factory lane: wraps bill.refundExpired() through the
 *  allowlisted factory.callBill forwarder for factory-era clones and rehearsal. */
export function laneRefundExpired(bill: Address, billRouter?: string | null): BundleLeg {
  void billRouter; // API-symmetric hint (see cloneUsesRouter); routing is TANDA_ROUTER-governed
  if (TANDA_ROUTER) return refundExpiredLeg(TANDA_ROUTER, bill);
  const op = refundExpiredCallBillData(bill);
  return { to: op.to as Address, data: op.data as `0x${string}` };
}

export function laneAddSeat(
  bill: Address,
  seatWallet: Address,
  billRouter?: string | null,
): { lane: Lane; ops: WriteOp[] } {
  void billRouter;
  return {
    lane: activeLane(),
    ops: [addSeatCallBillData(bill, seatWallet)],
  };
}

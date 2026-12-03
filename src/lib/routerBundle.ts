// PHASE 2A (§3.1, PR #263 TandaRouter) — client Permit2 bundle builders.
// The MiniKit sendTransaction batch this produces is the locked leg-shape the
// router's tests mirror (test/TandaRouterPhase2A.t.sol SmartAccount.deposit +
// test/Mainnet480Fork.t.sol _arm/_fund):
//
//   Leg 1 (CONDITIONAL, virgin wallet only):
//       ERC20(token).approve(PERMIT2, amount)            -> to: token
//     Included iff the pre-check proves allowance(user -> PERMIT2) < amount.
//   Leg 2 (arm):
//       PERMIT2.approve(token, ROUTER, uint160(amount), uint48(exp))
//                                                          -> to: PERMIT2
//     exp = now + ttl, ttl in [1, MAX_TTL=300] (SC1). NEVER 0 — the router
//     rejects an unarmed slot (ZeroFuseRejected) and a real Permit2 rewrites
//     expiration==0 into a same-block fuse (PR #263 flag 2).
//   Leg 3 (action):
//       TandaRouter.fundFrom(billClone, token, amount)    -> to: router
//   Leg 4 (FINAL, SC2 lockdown/clear leg):
//       PERMIT2.approve(token, ROUTER, 0, 0)              -> to: PERMIT2
//     The directive's literal clear leg: zero standing allowance survives,
//     pinned by test_SC2_consume_and_clear_lockdown_leg.
//
// Repeat wallet = legs 2-4 (the "2-leg" action bundle + clear);
// virgin wallet = legs 1-4 (the "3-leg" action bundle + clear).
//
// SC1/SC2/SC3 invariants are mirrored CLIENT-SIDE here — a bundle that the
// router would revert is never built (fail loudly at encode, not at the sheet).
import { encodeFunctionData, type Abi, type Address } from 'viem';

import RouterABI from '@/abi/TandaRouter.json';
import Permit2ABI from '@/abi/IPermit2.json';
import {
  DEFAULT_DEPOSIT_TTL,
  MAX_TTL,
  PERMIT2,
  usableAddress,
} from '@/config/router2a';

/** Minimal ERC-20 approve fragment (same shape billActions inlines). */
const ERC20_APPROVE_ABI = [
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
] as const;

export type BundleLeg = { to: Address; data: `0x${string}` };

/** Permit2 pulls are uint160-bounded (SC3); string-form BigInt — no bigint
 *  literals in client TS (tsconfig target, ENGINE-97 rule). */
const MAX_UINT160 = BigInt('1461501637330902918203684832716283019655932542975');
const UINT48_MAX = BigInt('281474976710655');

// Loose Abi casts (repo convention, billActions.ts): artifact JSON is not
// const-inferred; name-keyed lookup keeps runtime behavior identical to the
// forge-side encodings pinned by test/TandaRouterPhase2A.t.sol.
const abi = RouterABI as unknown as Abi;
const p2abi = Permit2ABI as unknown as Abi;

/** SC1 mirror: positive integer seconds inside the router's MAX_TTL. */
export function assertTtl(ttl: number): void {
  if (!Number.isInteger(ttl) || ttl <= 0) {
    throw new RangeError(`permit2 ttl must be a positive whole number of seconds, got ${ttl}`);
  }
  if (ttl > MAX_TTL) {
    throw new RangeError(`permit2 ttl ${ttl}s exceeds the router MAX_TTL of ${MAX_TTL}s (SC1)`);
  }
}

/** SC2/SC3 mirror: the armed slot is exact, finite, never the infinity sentinel. */
export function assertFundAmount(amount: bigint): void {
  if (amount <= BigInt(0)) throw new RangeError('fund amount must be > 0 (token base units)');
  if (amount > MAX_UINT160) throw new RangeError('fund amount exceeds the uint160 Permit2 bound');
  if (amount === MAX_UINT160) throw new RangeError('uint160.max is the infinite-approval sentinel (SC2)');
}

/** Leg 1: ERC20 approve(spender -> amount). to: the TOKEN itself. */
export function erc20ApproveLeg(token: Address, spender: Address, amount: bigint): BundleLeg {
  return {
    to: token,
    data: encodeFunctionData({
      abi: ERC20_APPROVE_ABI,
      functionName: 'approve',
      args: [spender, amount],
    }),
  };
}

/** Leg 2 / leg 4: PERMIT2.approve(token, spender, uint160, uint48). to: PERMIT2. */
export function permit2ApproveLeg(
  token: Address,
  spender: Address,
  amount: bigint,
  expiration: number,
): BundleLeg {
  if (!Number.isInteger(expiration) || expiration < 0) {
    throw new RangeError(`permit2 expiration must be a non-negative whole second count, got ${expiration}`);
  }
  if (BigInt(expiration) > UINT48_MAX) throw new RangeError('permit2 expiration exceeds uint48');
  if (amount < BigInt(0) || amount > MAX_UINT160) {
    throw new RangeError('permit2 amount must fit uint160 (SC3)');
  }
  return {
    to: PERMIT2,
    data: encodeFunctionData({
      abi: p2abi,
      functionName: 'approve',
      args: [token, spender, amount, expiration],
    }),
  };
}

/**
 * The deposit bundle. `nowSec` is the best-known chain clock (block
 * timestamp from the oracle, or a wall-clock floor) — expiration is armed
 * from it, and SC1's on-chain check is `exp <= now+300`, so 120 s default
 * absorbs skew in both directions.
 */
export function buildDepositBundle(opts: {
  router: Address;
  bill: Address;
  token: Address;
  amount: bigint;
  /** Leg 1 inclusion decision (pre-check result). Default: include (virgin-safe). */
  needsTokenApprove?: boolean;
  ttlSeconds?: number;
  nowSec: number;
}): { legs: BundleLeg[]; expiration: number; ttlSeconds: number; tokenApproveIncluded: boolean } {
  const { router, bill, token, amount } = opts;
  if (!usableAddress(router)) throw new RangeError('deposit bundle requires a deployed router address');
  if (!usableAddress(bill)) throw new RangeError('deposit bundle requires a real bill clone address');
  if (!usableAddress(token)) throw new RangeError('deposit bundle requires a real token address');
  assertFundAmount(amount);
  const ttl = opts.ttlSeconds ?? DEFAULT_DEPOSIT_TTL;
  assertTtl(ttl);
  const now = Math.floor(opts.nowSec);
  if (!Number.isFinite(now) || now <= 0) throw new RangeError('deposit bundle needs a positive chain clock');
  const expiration = now + ttl;
  if (expiration <= 0 || BigInt(expiration) > UINT48_MAX) {
    throw new RangeError('permit2 expiration overflows uint48 (SC1 window is 300 s)');
  }

  const includeLeg1 = opts.needsTokenApprove ?? true;
  const legs: BundleLeg[] = [];
  if (includeLeg1) legs.push(erc20ApproveLeg(token, PERMIT2, amount));
  legs.push(permit2ApproveLeg(token, router, amount, expiration));
  legs.push({
    to: router,
    data: encodeFunctionData({
      abi,
      functionName: 'fundFrom',
      args: [bill, token, amount],
    }),
  });
  // SC2 clear leg stays LAST — every standing allowance for this spender is
  // zeroed in the same bundle, whatever the router's in-tx consume-and-clear
  // left behind.
  legs.push(permit2ApproveLeg(token, router, BigInt(0), 0));
  return { legs, expiration, ttlSeconds: ttl, tokenApproveIncluded: includeLeg1 };
}

/** §3.1 pre-check decision: include leg 1 when the standing ERC-20 allowance
 *  toward PERMIT2 cannot already cover this deposit; an unreadable allowance
 *  fails CLOSED toward including it (idempotent, virgin-safe). */
export function shouldIncludeTokenApprove(allowance: bigint | null, amount: bigint): boolean {
  if (allowance === null) return true;
  return allowance < amount;
}

/** Routed lifecycle legs — every one targets the STATIC router, never a clone. */
export type RoutedAction = 'confirm' | 'execute' | 'claim' | 'refund';

export function routedActionLeg(
  router: Address,
  bill: Address,
  action: RoutedAction,
  settlementId: bigint,
): BundleLeg {
  if (!usableAddress(router)) throw new RangeError('routed action needs a deployed router address');
  if (!usableAddress(bill)) throw new RangeError('routed action needs a real bill clone address');
  if (settlementId < BigInt(0)) throw new RangeError('settlementId must be >= 0');
  return {
    to: router,
    data: encodeFunctionData({ abi, functionName: action, args: [bill, settlementId] }),
  };
}

/** Permissionless post-MAX_HOLD rescue, router-fronted (the same rescue runs
 *  directly on the clone — A10 — this is the convenience route). */
export function refundExpiredLeg(router: Address, bill: Address): BundleLeg {
  if (!usableAddress(router)) throw new RangeError('refundExpired needs a deployed router address');
  if (!usableAddress(bill)) throw new RangeError('refundExpired needs a real bill clone address');
  return {
    to: router,
    data: encodeFunctionData({ abi, functionName: 'refundExpired', args: [bill] }),
  };
}

/** Router-lane createBill(token, seats[]) — single leg, static target. */
export function routerCreateBillLeg(router: Address, token: Address, seats: Address[]): BundleLeg {
  if (!usableAddress(router)) throw new RangeError('createBill needs a deployed router address');
  if (!usableAddress(token)) throw new RangeError('createBill needs a real token address');
  if (seats.length === 0) throw new RangeError('createBill needs at least one seat');
  return {
    to: router,
    data: encodeFunctionData({ abi, functionName: 'createBill', args: [token, seats] }),
  };
}

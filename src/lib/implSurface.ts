// S29B-3-FIX (P1) — implementation-surface gate for post-pin selectors.
// Ground truth (t_a2dc02c1 audit, eth_getCode 4801): the live implementation
// 0xd0cc…0e6a carries runtime keccak 0x3683cfe0… == tanda-sync source
// 0e3966dc9, which PREDATES PR #182 — registerSeat(bytes32,address,bytes) is
// in src/abi/TandaBillV2.json but NOT in the deployed dispatch table. A burn
// userOp today hits the fallback and reverts (selector-not-found), yet the UI
// had said "sent". Fix doctrine: gate the burn lane on a LIVE check of the
// impl runtime hash against an explicit ready-pin list, and label honestly
// until the upgrade lands. When #182's impl is deployed, append its keccak
// (and nothing else) to REGISTER_SEAT_READY_IMPLS.
import { keccak256 } from 'viem';
import { DEPLOY_STATE } from '@/config/deployState';
import { chainClient } from '@/lib/chainBill';

/** Impl runtime-code keccasts on which registerSeat is dispatchable.
 *  EMPTY BY TRUTH as of 2026-11-29: 0x3683cfe0… (current live) is pre-#182.
 *  implSurface.golden pins that the live DEPLOY_STATE keccak stays OUT. */
export const REGISTER_SEAT_READY_IMPLS: readonly string[] = [];

/** Pure membership check (lowercase-normalized), golden-testable. */
export function isRegisterSeatReady(runtimeKeccak: string): boolean {
  const k = runtimeKeccak.toLowerCase();
  return REGISTER_SEAT_READY_IMPLS.some((p) => p.toLowerCase() === k);
}

/** Resolve 'ready' | 'stale' | 'unknown' from live bytecode. Never throws:
 *  unreachable RPC degrades to 'unknown' (burn stays hidden, no lie). */
export async function registerSeatSurface(
  fetchCode?: (addr: string) => Promise<`0x${string}`>,
): Promise<'ready' | 'stale' | 'unknown'> {
  try {
    const code = fetchCode
      ? await fetchCode(DEPLOY_STATE.implementation)
      : await chainClient().getCode({ address: DEPLOY_STATE.implementation });
    if (!code || code === '0x') return 'unknown';
    return isRegisterSeatReady(keccak256(code)) ? 'ready' : 'stale';
  } catch {
    return 'unknown';
  }
}

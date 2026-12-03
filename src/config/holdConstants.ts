// P2A-DEVICE-4 (owner phone catch 12-15): SINGLE SOURCE for the settlement
// hold wording on /create. The UI must never hand-write a duration literal —
// these values mirror the on-chain uint64 constants of the deployed bill
// implementation, the same functions /api/bill-status reads live per bill:
//   FastTandaBillV2.sol L101: uint64 public constant SETTLEMENT_WINDOW = 60 seconds;
//   FastTandaBillV2.sol L102: uint64 public constant MAX_HOLD = 120 seconds;
//   TandaBillV2.sol (chain 480 GA lineage): SETTLEMENT_WINDOW = 3600 s (1 h),
//                                            MAX_HOLD = 259200 s (72 h);
// (era-specific truth for an EXISTING bill always rides the oracle fields
// initiated_at/max_hold via lib/plane.ts — this module only answers
// "what does a brand-new bill behave like" for copy written before any bill
// address exists, i.e. /create.)
// Mirror discipline: same law as the pinned PERMIT2 address + MAX_TTL=300 in
// config/router2a.ts — change the contract, change this file, one PR.
//
// #241 CHAIN-AWARE STAMP (Owner GURU STEP 4 ruling 2026-12-03, Flux
// tightening 12-03 on #241): Mainnet 480 deploys TandaBillV2 (1 h / 72 h),
// NOT the Fast twin, so /create copy must resolve by the NUMERIC connected
// chainId already carried in state (chainProfile CHAIN.chainId). This module
// NEVER reads NEXT_PUBLIC_* env itself; the rehearsal key is sourced from the
// frozen DEPLOY_STATE.chainId single source (same doctrine as USDC_REHEARSAL in
// config/router2a.ts). The legacy module-level exports below stay Fast-valued
// (60 s / 120 s): that is the correct dark/rehearsal default, and every
// existing consumer symbol keeps compiling unchanged.
import { DEPLOY_STATE } from './deployState';

/** One chain's brand-new-bill hold behavior, mirroring the deployed uint64s. */
export type HoldConstants = {
  /** Hold after every seat confirms, before payout unlocks (s). */
  SETTLEMENT_WINDOW_SEC: number;
  /** Refund escape — initiated but never fully confirmed (s). */
  MAX_HOLD_SEC: number;
};

/** SETTLEMENT_WINDOW: hold after every seat confirms, before payout unlocks.
 *  Legacy global shape — Fast rehearsal value, kept for dark posture. */
export const SETTLEMENT_WINDOW_SEC = 60 as const;

/** MAX_HOLD: refund escape — initiated but never fully confirmed.
 *  Legacy global shape — Fast rehearsal value, kept for dark posture. */
export const MAX_HOLD_SEC = 120 as const;

// Canonical numeric chainId -> constants map (Flux tightening 12-03 rule 1,
// ONE module, numeric keys only): chain 480 -> TandaBillV2 (3600 / 259200 per
// the 2026-12-03 GURU STEP 4 ruling); rehearsal chain -> FastTandaBillV2
// (60 / 120, verified on contract repo commit ae7bee67, unchanged).
const HOLD_BY_CHAIN: Record<number, Readonly<HoldConstants>> = {
  480: { SETTLEMENT_WINDOW_SEC: 3600, MAX_HOLD_SEC: 259200 },
  [DEPLOY_STATE.chainId]: { SETTLEMENT_WINDOW_SEC: 60, MAX_HOLD_SEC: 120 },
};

/** Chain-aware hold constants for a NUMERIC connected chainId (never an env
 *  string — callers pass chain.id / CHAIN.chainId from state). Unknown chains
 *  fall back to the conservative Fast rehearsal pair: copy must never promise
 *  mainnet-length patience that an unstamped chain cannot prove. */
export function holdConstantsFor(chainId: number): Readonly<HoldConstants> {
  return HOLD_BY_CHAIN[chainId] ?? HOLD_BY_CHAIN[DEPLOY_STATE.chainId];
}

/** "7200" -> "2 hours", "3600" -> "1 hour", "120" -> "2 minutes",
 *  "45" -> "45 seconds" — plain-English duration for UI copy.
 *  #241: hour band added so the 480 lane reads "1 hour" / "72 hours";
 *  every pre-existing sub-hour output is byte-identical. */
export function humanSeconds(sec: number): string {
  if (sec >= 3600 && sec % 3600 === 0) {
    const h = sec / 3600;
    return `${h} hour${h === 1 ? "" : "s"}`;
  }
  if (sec >= 60 && sec % 60 === 0) {
    const m = sec / 60;
    return `${m} minute${m === 1 ? "" : "s"}`;
  }
  return `${sec} second${sec === 1 ? "" : "s"}`;
}

/** Adjectival window form used mid-sentence, chain-aware:
 *  480 -> "1-hour safety window", rehearsal -> "60-second safety window". */
export function safetyWindowCopyFor(chainId: number): string {
  const w = holdConstantsFor(chainId).SETTLEMENT_WINDOW_SEC;
  if (w >= 3600 && w % 3600 === 0) return `${w / 3600}-hour safety window`;
  if (w >= 120 && w % 60 === 0) return `${w / 60}-minute safety window`;
  return `${w}-second safety window`;
}

/** Chain-aware refund line: "after 72 hours" on 480, "after 2 minutes" on the
 *  rehearsal twin — derived, never hardcoded (P2A-DEVICE-4 law + #241). */
export function refundAfterCopyFor(chainId: number): string {
  return `after ${humanSeconds(holdConstantsFor(chainId).MAX_HOLD_SEC)}`;
}

/** Global rehearsal-default form: "60-second safety window". Render paths that
 *  know the connected chain must prefer safetyWindowCopyFor(chainId) (#241). */
export const SAFETY_WINDOW_COPY = `${SETTLEMENT_WINDOW_SEC}-second safety window`;

/** Global rehearsal-default "after 2 minutes" — derived, never hardcoded
 *  (P2A-DEVICE-4 law). Render paths that know the connected chain must prefer
 *  refundAfterCopyFor(chainId) (#241). */
export const REFUND_AFTER_COPY = `after ${humanSeconds(MAX_HOLD_SEC)}`;

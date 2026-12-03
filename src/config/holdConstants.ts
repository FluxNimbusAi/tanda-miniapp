// P2A-DEVICE-4 (owner phone catch 12-15): SINGLE SOURCE for the settlement
// hold wording on /create. The UI must never hand-write a duration literal —
// these values mirror the on-chain uint64 constants of the deployed bill
// implementation, the same functions /api/bill-status reads live per bill:
//   FastTandaBillV2.sol L101: uint64 public constant SETTLEMENT_WINDOW = 60 seconds;
//   FastTandaBillV2.sol L102: uint64 public constant MAX_HOLD = 120 seconds;
// (TandaBillV2 lineage is 1h/72h; era-specific truth for an EXISTING bill
// always rides the oracle fields initiated_at/max_hold via lib/plane.ts —
// this module only answers "what does a brand-new bill behave like" for copy
// written before any bill address exists, i.e. /create.)
// Mirror discipline: same law as the pinned PERMIT2 address + MAX_TTL=300 in
// config/router2a.ts — change the contract, change this file, one PR.

/** SETTLEMENT_WINDOW: hold after every seat confirms, before payout unlocks. */
export const SETTLEMENT_WINDOW_SEC = 60 as const;

/** MAX_HOLD: refund escape — initiated but never fully confirmed. */
export const MAX_HOLD_SEC = 120 as const;

/** "120" -> "2 minutes", "45" -> "45 seconds" — plain-English duration for UI copy. */
export function humanSeconds(sec: number): string {
  if (sec >= 60 && sec % 60 === 0) {
    const m = sec / 60;
    return `${m} minute${m === 1 ? "" : "s"}`;
  }
  return `${sec} second${sec === 1 ? "" : "s"}`;
}

/** Adjectival window form used mid-sentence: "60-second safety window". */
export const SAFETY_WINDOW_COPY = `${SETTLEMENT_WINDOW_SEC}-second safety window`;

/** "after 2 minutes" — derived, never hardcoded (P2A-DEVICE-4 law). */
export const REFUND_AFTER_COPY = `after ${humanSeconds(MAX_HOLD_SEC)}`;

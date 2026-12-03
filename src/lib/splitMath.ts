// M6-CREATE-QUICK-CHIPS-SPLIT-MATH (t_c7f2e3a5) G3 — one pure split preview,
// byte-for-byte the SAME integer law the frozen contract runs:
//   TandaBillV2.initiateSettlement L243-264 (mirrored in lib/settlementVector):
//     base      = totalUnits / participantCount
//     remainder = totalUnits % participantCount
//     payout[i] = base + (i < remainder ? 1 : 0)   // leftovers -> LOWEST ranks
// The preview therefore equals the settled vector EXACTLY (cent-exact — in
// fact micro-USDC-exact), never a float `about` figure.
//
// DENOMINATOR LAW (G3): participantCount MUST be the ON-CHAIN participant
// count at confirm time — the seat array actually sent to the factory
// (CreateBillForm.seatAddrs), not the local chip display count. A chip that
// was toggled off / a circle that hasn't locked the creator seat yet does
// NOT feed this number; m6SplitMathDraft.golden pins the source.
// bigint-only, zero deps beyond viem parse, no locale/clock: deterministic.
import { parseUnits } from "viem";
import { formatUnits6 } from "./settlementVector";
import { AMOUNT_RE } from "./inviteLink";

export type SplitPreview = {
  /** integer micro-USDC total */
  totalUnits: bigint;
  /** on-chain participant count — the denominator (>= 1) */
  seats: number;
  base: bigint;
  remainder: bigint;
  /** per-rank payouts, ascending rank; sums EXACTLY to totalUnits */
  payouts: bigint[];
  /** true when the split is exact (remainder === 0) */
  exact: boolean;
};

/** USDC decimal string -> micro units, fail-closed on any shape AMOUNT_RE
 *  rejects (same wire gate as inviteLink). Returns null, never throws. */
export function usdcToUnits(usdc: string): bigint | null {
  if (typeof usdc !== "string" || !AMOUNT_RE.test(usdc.trim())) return null;
  try {
    const units = parseUnits(usdc.trim(), 6);
    return units > BigInt(0) ? units : null;
  } catch {
    return null;
  }
}

/** Equal-split preview across `seats` on-chain participants, contract law.
 *  null for empty/absent roster or unusable amount — the UI must then show
 *  NO split figure (never a guess). */
export function splitEvenly(
  usdc: string | null | undefined,
  seats: number | null | undefined,
): SplitPreview | null {
  if (usdc == null || !Number.isInteger(seats) || (seats as number) < 1)
    return null;
  const totalUnits = usdcToUnits(usdc);
  const n = seats as number;
  if (totalUnits === null) return null;
  const base = totalUnits / BigInt(n);
  const remainder = totalUnits % BigInt(n);
  const ONE = BigInt(1);
  const payouts: bigint[] = [];
  for (let i = 0; i < n; i++)
    payouts.push(base + (i < Number(remainder) ? ONE : BigInt(0)));
  return {
    totalUnits,
    seats: n,
    base,
    remainder,
    payouts,
    exact: remainder === BigInt(0),
  };
}

/** Deterministic display sentence fragment for the preview. Same inputs ->
 *  same bytes (no toLocaleString). Odd splits name BOTH exact figures so the
 *  preview can never disagree with the settled vector to the cent. */
export function splitPreviewLine(p: SplitPreview): string {
  const first = formatUnits6(p.payouts[0]);
  if (p.exact)
    return `each of the ${p.seats} seats is paid ${first} USDC — exact split, nothing left over`;
  const last = formatUnits6(p.payouts[p.payouts.length - 1]);
  const r = Number(p.remainder);
  return (
    `the first ${r} seat${r === 1 ? "" : "s"} ${r === 1 ? "is" : "are"} paid ` +
    `${first} USDC and the other ${p.seats - r} are paid ${last} USDC — ` +
    `leftover micro units go to the earliest seats`
  );
}

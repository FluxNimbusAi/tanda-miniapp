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
import { formatUnits, parseUnits } from "viem";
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

/** Decimal-string -> token base units, fail-closed on any shape the token's
 *  gate rejects. PHASE 2A §3.5: decimals default 6 (micro-USDC, the frozen
 *  legacy lane); the dual-token rail passes the BILL's decimals. Returns
 *  null, never throws. */
export function usdcToUnits(usdc: string, decimals = 6): bigint | null {
  if (typeof usdc !== "string") return null;
  // Same wire gate as inviteLink for the 6-dec default; a built pattern for
  // other tokens (18-dec $WLD needs 1-18 fraction digits, not 1-6).
  const gate = decimals === 6 ? AMOUNT_RE : new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`);
  if (!gate.test(usdc.trim())) return null;
  try {
    const units = parseUnits(usdc.trim(), decimals);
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
  decimals = 6,
): SplitPreview | null {
  if (usdc == null || !Number.isInteger(seats) || (seats as number) < 1)
    return null;
  const totalUnits = usdcToUnits(usdc, decimals);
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
 *  preview can never disagree with the settled vector to the cent.
 *  PHASE 2A §3.5: the 6-dec USDC lane keeps its frozen micro-USDC wording
 *  byte-for-byte (merged goldens pin it); a non-6 token names its own unit. */
export function splitPreviewLine(
  p: SplitPreview,
  opts: { decimals?: number; label?: string } = {},
): string {
  const dec = opts.decimals ?? 6;
  if (dec === 6) {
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
  const label = opts.label ?? 'WLD';
  const at = (v: bigint) => {
    const s = formatUnits(v, dec);
    return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
  };
  const first = at(p.payouts[0]);
  if (p.exact)
    return `each of the ${p.seats} seats is paid ${first} ${label} — exact split, nothing left over`;
  const last = at(p.payouts[p.payouts.length - 1]);
  const r = Number(p.remainder);
  return (
    `the first ${r} seat${r === 1 ? "" : "s"} ${r === 1 ? "is" : "are"} paid ` +
    `${first} ${label} and the other ${p.seats - r} are paid ${last} ${label} — ` +
    `leftover base units go to the earliest seats`
  );
}

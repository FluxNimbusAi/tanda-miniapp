// dp2 (#89): pure view-model for BillsDashboard — grouping + stat summary live
// here (no React) so both the dashboard and StatChips derive one truth and the
// totals are unit-goldenable in the node env too. PHASE 2A §3.5: amount math
// stays Number-based for SUMMING (repo TS target rejects BigInt literals) but
// the DISPLAY routes through the single canonical formatUnits formatter at
// bill.decimals — never a hardcoded /1e6. Cross-token totals are a deferred
// money claim (zero fiat-oracle law §3.5): rows share one decimal space today.
import { getAddress, isAddress } from 'viem';
import { billDecimals, fixedAmount } from '@/lib/tokenFormat';

export type BillRow = {
  bill_id?: string;
  status?: string;
  amount_units?: string | null;
  counterparty?: string;
  counterparty_name?: string;
  tx_hash?: string;
  block?: number;
  created_at?: string | null;
  settled_at?: string | number | null;
  // PHASE 2A §3.5: token identity rides the row (bills-for join) so display
  // formats at bill.decimals; absent = legacy USDC assumption.
  token?: string | null;
  decimals?: number | null;
};

export function groupOf(status: string | undefined): string {
  const s = (status ?? "").toLowerCase();
  if (s.includes("claim")) return "claimable";
  if (s.includes("confirm") || s.includes("await") || s.includes("pending"))
    return "pending";
  if (
    s.includes("execut") ||
    s.includes("settl") ||
    s.includes("paid") ||
    s.includes("refund") ||
    s.includes("closed") ||
    s.includes("expir")
  )
    return "settled";
  return "active";
}

export function humanStatusLabel(
  status?: string,
  amountUnits?: string | number | null,
): string {
  const s = (status ?? "").toLowerCase();
  const hasAmt = amountUnits != null && Number(amountUnits) > 0;
  if (s.includes("execut") || s.includes("settl")) {
    return hasAmt ? "Paid out ✓" : "Settled";
  }
  if (s.includes("refund")) {
    return "72h self-rescue";
  }
  if (s === "expired_unfunded" || s === "expired") {
    return "Expired draft";
  }
  if ((s === "joined" || s === "created" || s === "open") && !hasAmt) {
    return "Waiting on funding";
  }
  return status ?? "—";
}

export function short(addr: string): string {
  const c = isAddress(addr) ? getAddress(addr) : addr;
  return c.length > 12 ? `${c.slice(0, 6)}…${c.slice(-4)}` : c;
}

export function summarize(bills: BillRow[]): {
  active: number;
  claimable: number;
  totalUsdc: string;
} {
  let active = 0;
  let claimable = 0;
  let units = 0;
  let dec: number | null = null;
  for (const b of bills) {
    const g = groupOf(b.status);
    if (g === 'active') active += 1;
    else if (g === 'claimable') claimable += 1;
    const u = Number(b.amount_units);
    if (Number.isFinite(u)) {
      units += u;
      // one decimal space per fleet (mixed-token sums are the deferred lane);
      // the first row carrying truth sets the display decimals.
      if (dec === null) dec = billDecimals(b);
    }
  }
  return { active, claimable, totalUsdc: fixedAmount(units, dec ?? 6, 2, '0.00') };
}

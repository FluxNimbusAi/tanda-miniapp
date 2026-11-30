// dp2 (#89): pure view-model for BillsDashboard — grouping + stat summary live
// here (no React) so both the dashboard and StatChips derive one truth and the
// totals are unit-goldenable in the node env too. Amount math stays Number-based
// (repo TS target rejects BigInt literals); 6-decimal USDC display rounding is
// cosmetic, never a ledger value.
export type BillRow = {
  bill_id?: string;
  status?: string;
  amount_units?: string | null;
  counterparty?: string;
  counterparty_name?: string;
  tx_hash?: string;
};

export function groupOf(status: string | undefined): string {
  const s = (status ?? "").toLowerCase();
  if (s.includes("claim")) return "claimable";
  if (s.includes("confirm") || s.includes("await") || s.includes("pending"))
    return "pending";
  return "active";
}

export function short(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function summarize(bills: BillRow[]): {
  active: number;
  claimable: number;
  totalUsdc: string;
} {
  let active = 0;
  let claimable = 0;
  let units = 0;
  for (const b of bills) {
    const g = groupOf(b.status);
    if (g === "active") active += 1;
    else if (g === "claimable") claimable += 1;
    const u = Number(b.amount_units);
    if (Number.isFinite(u)) units += u;
  }
  return { active, claimable, totalUsdc: (units / 1e6).toFixed(2) };
}

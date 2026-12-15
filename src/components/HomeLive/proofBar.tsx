/* M5.5 proof bar, re-sited by owner phone catch 2026-12-03: BELOW the hero on
   both signed-out (ModeGate browser branch) and signed-in zero-bill Home, so no
   dead voids up top and the live lane owns the header slot when bills exist.
   Rows: the app snapshot lane; no rows / no amount -> bar omitted (law). */
import Link from "next/link";
import { loadSnapshot } from "@/lib/snapshot";
import { settlementRows } from "@/lib/snapshot-view";
import { newestFirst } from "@/lib/feedSelector";
// PHASE 2A §3.5: canonical formatter — formatUnits(amt, bill.decimals), no /1e6.
import { billDecimals, billTokenLabel, fixedAmount } from "@/lib/tokenFormat";

export const HomeProofBar = async () => {
  const snap = await loadSnapshot().catch(() => null);
  if (!snap) return null;
  const settled = newestFirst(settlementRows(snap));
  const top = settled[0] as { total_amount?: number; amount_units?: number; bill_id?: string; claimed_amount?: number } | undefined;
  const amt = top?.total_amount ?? top?.amount_units;
  // #321 truth law (t_3922e413): the terminal claim gates on CLAIM, not
  // settlement execution — fail-closed: missing claimed_amount -> false.
  const paidOut = !!top && top.claimed_amount != null && top.claimed_amount > 0 && top.claimed_amount >= (amt ?? 0);
  if (top && amt) {
    // Token identity rides the parent bill row of the snapshot lane.
    const bill = top.bill_id
      ? snap.bills.find((b) => b.bill_address.toLowerCase() === String(top.bill_id).toLowerCase()) ?? null
      : null;
    const dec = billDecimals(bill);
    const sym = billTokenLabel(bill);
    return (
      <Link href="/proofs" data-testid="home-proof-bar"
        className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-emerald-500/60 bg-emerald-500/5 px-4 text-sm text-emerald-400/90 active:bg-emerald-500/10">
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#10B981]/40 bg-[#10B981]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#10B981]">Live · Chain-480</span>
        <span className="min-w-0 flex-1 truncate font-medium">Proof · {sym === "USDC" ? "$" : ""}{fixedAmount(amt, dec, 2, "0.00")} {sym} · {paidOut ? "Split Paid Out ✓" : "Escrow Executed ✓"}</span>
        <span className="shrink-0 text-xs font-semibold">View Receipt →</span>
      </Link>
    );
  }
  return null; // omission is behavior, not luck (Flux press-gate law)
};

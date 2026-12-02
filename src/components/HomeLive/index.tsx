/* M5.5 (owner directive 2026-12-02): Home is state-aware, not a brochure.
   1+ open bills -> live status bar ($X yours in escrow · N need your confirm ·
                     + New split) + up to two 1-tap open/action cards.
   0 bills (or signed out) -> one compact live proof bar from the newest REAL
                     settlement (amount + Paid out ✓ -> /proofs). No rows, no bar.
   Data: the app's own snapshot lane (lib/snapshot + snapshot-view), the same
   source /bills reads — never fixtures, never fabricated dollars. */
import Link from "next/link";
import { auth } from "@/auth";
import { loadSnapshot, type Snapshot } from "@/lib/snapshot";
import { billsForPayee, settlementRows } from "@/lib/snapshot-view";
import { groupOf, short } from "@/components/BillsDashboard/model";
import { newestFirst } from "@/lib/feedSelector";

const usdc = (units: number) => (units / 1_000_000).toFixed(2);

export const HomeLive = async () => {
  const session = await auth();
  const address = (session?.user as { walletAddress?: string } | undefined)?.walletAddress ?? null;
  const snap: Snapshot | null = await loadSnapshot().catch(() => null);

  if (address && snap) {
    const rows = billsForPayee(snap, address);
    const open = rows.filter(r => r.status !== "executed" && r.status !== "settled");
    if (open.length > 0) {
      const openIds = new Set(open.map(r => r.bill_id.toLowerCase()));
      const yours = snap.bills
        .filter(b => openIds.has(b.bill_address.toLowerCase()))
        .flatMap(b => b.legs.filter(l => l.who.toLowerCase() === address.toLowerCase() && l.amount_units != null))
        .reduce((s, l) => s + (l.amount_units ?? 0), 0);
      const needsConfirm = open.filter(r => groupOf(r.status) === "pending").length;
      const hasDollars = yours > 0;
      return (
        <div className="w-full rounded-xl border border-neutral-800 bg-neutral-900/70 p-4" data-testid="home-status">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            {hasDollars ? (
              <span className="font-semibold" data-testid="home-escrow-total">${usdc(yours)} yours in escrow</span>
            ) : (
              <span className="font-semibold" data-testid="home-open-count">{open.length} open split{open.length === 1 ? "" : "s"}</span>
            )}
            {needsConfirm > 0 && (
              <span className="rounded-full bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-400" data-testid="home-needs-confirm">
                {needsConfirm} need{needsConfirm === 1 ? "s" : ""} your confirm
              </span>
            )}
            <Link href="/create" data-testid="home-new-split" className="ml-auto inline-flex min-h-[44px] items-center rounded-full bg-rose-500 px-3.5 text-xs font-bold text-white active:bg-rose-600">
              + New split
            </Link>
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {open.slice(0, 2).map(r => {
              const bill = snap.bills.find(b => b.bill_address.toLowerCase() === r.bill_id.toLowerCase());
              const withWho = bill && bill.creator.toLowerCase() !== address.toLowerCase() ? `with ${short(bill.creator)}` : short(r.bill_id);
              return (
                <Link key={r.bill_id} href={`/bills/${r.bill_id}`} data-testid="home-bill-card"
                  className="flex min-h-[44px] items-center justify-between rounded-lg border border-neutral-800 bg-neutral-800/50 px-3 py-2 text-sm active:bg-neutral-700/50">
                  <span className="truncate text-slate-200">{withWho}</span>
                  <span className="ml-2 shrink-0 text-xs font-semibold text-sky-400">{r.status} →</span>
                </Link>
              );
            })}
            <Link href="/bills" data-testid="home-all-bills" className="self-center py-1 text-xs text-slate-500 underline-offset-2 active:underline">All bills →</Link>
          </div>
        </div>
      );
    }
  }

  // zero / signed-out state: live proof bar from the newest real settlement
  if (snap) {
    const settled = newestFirst(settlementRows(snap));
    const top = settled[0] as { total_amount?: number; amount_units?: number } | undefined;
    const amt = top?.total_amount ?? top?.amount_units;
    if (top && amt) {
      return (
        <Link href="/proofs" data-testid="home-proof-bar"
          className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 text-sm text-emerald-400/90 active:bg-emerald-500/10">
          <span className="font-medium">Latest settled · ${usdc(amt)} USDC · Paid out ✓</span>
          <span aria-hidden>→</span>
        </Link>
      );
    }
  }
  return null;
};

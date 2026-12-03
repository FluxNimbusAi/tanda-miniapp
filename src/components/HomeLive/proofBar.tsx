/* M5.5 proof bar, re-sited by owner phone catch 2026-12-03: BELOW the hero on
   both signed-out (ModeGate browser branch) and signed-in zero-bill Home, so no
   dead voids up top and the live lane owns the header slot when bills exist.
   Rows: the app snapshot lane; no rows / no amount -> bar omitted (law). */
import Link from "next/link";
import { loadSnapshot } from "@/lib/snapshot";
import { settlementRows } from "@/lib/snapshot-view";
import { newestFirst } from "@/lib/feedSelector";

const usdc = (units: number) => (units / 1_000_000).toFixed(2);

export const HomeProofBar = async () => {
  const snap = await loadSnapshot().catch(() => null);
  if (!snap) return null;
  const settled = newestFirst(settlementRows(snap));
  const top = settled[0] as { total_amount?: number; amount_units?: number } | undefined;
  const amt = top?.total_amount ?? top?.amount_units;
  if (top && amt) {
    return (
      <Link href="/proofs" data-testid="home-proof-bar"
        className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-emerald-500/60 bg-emerald-500/5 px-4 text-sm text-emerald-400/90 active:bg-emerald-500/10">
        <span className="font-medium">Latest settled · ${usdc(amt)} USDC · Paid out ✓</span>
        <span aria-hidden>→</span>
      </Link>
    );
  }
  return null; // omission is behavior, not luck (Flux press-gate law)
};

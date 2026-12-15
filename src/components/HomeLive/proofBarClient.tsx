"use client";
/* Client-safe proof bar for the ModeGate browser lane (P0 2026-12-03): the
   async server HomeProofBar must not be imported into a client boundary —
   that mount pinned the whole signed-out home to the loading fallback on
   prod. Same copy, same omission law (no data -> render nothing), fetched
   from /api/latest-settled after mount. */
import Link from "next/link";
import { useEffect, useState } from "react";
// PHASE 2A §3.5: canonical formatter — formatUnits(amt, bill.decimals), no /1e6.
import { billDecimals, billTokenLabel, fixedAmount } from "@/lib/tokenFormat";

export const ProofBarClient = () => {
  const [amt, setAmt] = useState<number | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [paidOut, setPaidOut] = useState(false);
  const [probed, setProbed] = useState(false);
  useEffect(() => {
    fetch("/api/latest-settled", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setAmt(typeof d?.top?.amount_units === "number" ? d.top.amount_units : null);
        setToken(typeof d?.top?.token === "string" ? d.top.token : null);
        // #321 truth law (t_3922e413): fail-closed — anything but an explicit
        // paid_out:true reads 'Escrow Executed ✓' (route owns the claim state).
        setPaidOut(d?.top?.paid_out === true);
      })
      .catch(() => setAmt(null))
      .finally(() => setProbed(true));
  }, []);
  if (!probed || amt === null) return null; // no rows -> no bar: behavior, not luck
  return (
    <Link
      href="/proofs"
      data-testid="home-proof-bar"
      className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-emerald-500/60 bg-emerald-500/5 px-4 text-sm text-emerald-400/90 active:bg-emerald-500/10"
    >
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#10B981]/40 bg-[#10B981]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#10B981]">Live · Chain-480</span>
      <span className="min-w-0 flex-1 truncate font-medium">Proof · {billTokenLabel({ token }) === "USDC" ? "$" : ""}{fixedAmount(amt, billDecimals({ token }), 2, "0.00")} {billTokenLabel({ token })} · {paidOut ? "Split Paid Out ✓" : "Escrow Executed ✓"}</span>
      <span className="shrink-0 text-xs font-semibold">View Receipt →</span>
    </Link>
  );
};

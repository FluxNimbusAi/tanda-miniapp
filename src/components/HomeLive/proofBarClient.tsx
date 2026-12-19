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
      className="flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl bg-[#171E2C] px-3 py-2 text-sm text-emerald-400/90 active:bg-[#242E42]"
    >
      <span className="min-w-0 flex-1 whitespace-normal break-words text-xs font-medium leading-snug">Chain-480 Proof · {`${billTokenLabel({ token }) === "USDC" ? "$" : ""}${fixedAmount(amt, billDecimals({ token }), 2, "0.00")} ${billTokenLabel({ token })}`} · {paidOut ? "Split Paid Out ✓" : "Escrow Executed ✓"}</span>
      <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#38BDF8]">Receipt →</span>
    </Link>
  );
};

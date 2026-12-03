"use client";
/* Client-safe proof bar for the ModeGate browser lane (P0 2026-12-03): the
   async server HomeProofBar must not be imported into a client boundary —
   that mount pinned the whole signed-out home to the loading fallback on
   prod. Same copy, same omission law (no data -> render nothing), fetched
   from /api/latest-settled after mount. */
import Link from "next/link";
import { useEffect, useState } from "react";

const usdc = (units: number) => (units / 1_000_000).toFixed(2);

export const ProofBarClient = () => {
  const [amt, setAmt] = useState<number | null>(null);
  const [probed, setProbed] = useState(false);
  useEffect(() => {
    fetch("/api/latest-settled", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAmt(typeof d?.top?.amount_units === "number" ? d.top.amount_units : null))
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
      <span className="font-medium">Latest settled · ${usdc(amt)} USDC · Paid out ✓</span>
      <span aria-hidden>→</span>
    </Link>
  );
};

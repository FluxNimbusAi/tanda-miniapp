"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

// U7A (owner 12-14): the global signed-in HBS pill — brand pink #FF3B9A,
// mounted in every protected TopBar corner via endAdornment. Shows the
// live TandaHBS standing score when the API answers; degrades to a quiet
// "HBS" chip on any failure (never blocks, never guesses).
export function HeaderAccountPill() {
  const { data: session, status } = useSession();
  const wallet = (session?.user as { walletAddress?: string } | undefined)?.walletAddress;
  const [score, setScore] = useState<number | null>(null);
  const [band, setBand] = useState<string | null>(null);

  useEffect(() => {
    if (!wallet) return;
    let alive = true;
    fetch(`/api/hbs-standing?address=${encodeURIComponent(wallet)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        if (typeof d?.trustScore?.score100 === "number") setScore(d.trustScore.score100);
        if (typeof d?.band?.label === "string") setBand(d.band.label);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [wallet]);

  if (!session || status !== "authenticated" || !wallet) return null;

  return (
    <span
      data-testid="hbs-header-pill"
      className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#FF3B9A]/15 px-3 text-xs font-bold text-[#FF3B9A] ring-1 ring-inset ring-[#FF3B9A]/50"
    >
      HBS
      {score !== null ? ` ${score}/100` : ""}
      {band ? ` · ${band}` : ""}
    </span>
  );
}

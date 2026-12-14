"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

// U7A (owner 12-14) + VPGPS v5: the global signed-in HBS pill — brand pink
// #FF3B9A, mounted in every protected TopBar corner via endAdornment. Links
// directly to the Personal TandaHBS Standing Statement (/profile#standing-statement)
// with Fitts >=44px tap height, while degrading to a quiet "HBS" chip on any error.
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

  const ariaLabel =
    score !== null
      ? `Open Personal TandaHBS Passport (${score} out of 100${band ? `, ${band}` : ""})`
      : "Open Personal TandaHBS Passport standing statement";

  return (
    <Link
      href="/profile#standing-statement"
      data-testid="hbs-header-pill"
      aria-label={ariaLabel}
      className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-[#FF3B9A]/15 px-3 text-xs font-bold text-[#FF3B9A] ring-1 ring-inset ring-[#FF3B9A]/50 transition-colors hover:bg-[#FF3B9A]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      HBS
      {score !== null ? ` ${score}/100` : ""}
      {band ? ` · ${band}` : ""}
    </Link>
  );
}

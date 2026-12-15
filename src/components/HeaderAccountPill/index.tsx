"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";

// U7A (owner 12-14) + VPGPS v5: the global signed-in HBS pill — brand pink
// #FF3B9A, mounted in every protected TopBar corner via endAdornment. Links
// directly to the Personal TandaHBS Standing Statement (/profile#standing-statement)
// with Fitts >=44px tap height, while degrading to a quiet "HBS" chip on any error.
// VPGVD (owner 12-14): optional @username display + Sign Out control.
// WAVE V1-C (owner 12-14, t_9d121051): 28px single-row identity lock —
// Pink-rimmed HBS pill + Neutral Slate Sign out chip, both data-tap-tight
// so the 44px base floor never inflates them into ovals.
export function HeaderAccountPill({ hideUsername = true }: { hideUsername?: boolean } = {}) {
  const { data: session, status } = useSession();
  const wallet = (session?.user as { walletAddress?: string } | undefined)?.walletAddress;
  const [score, setScore] = useState<number | null>(null);
  const [band, setBand] = useState<string | null>(null);

  // M-2 (owner 12-15, t_9d121112): listen for the card's own-standing broadcast so
  // the header hydrates without a second throttled /api/hbs-standing call. No
  // module-state persistence (passportHciCraft:115-117 re-mounts with throwing fetch).
  useEffect(() => {
    if (!wallet) return;
    const onSelfStanding = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as
        | { address?: string; score100?: number; bandId?: string }
        | undefined;
      if (!detail?.address || detail.address.toLowerCase() !== wallet.toLowerCase()) return;
      if (typeof detail.score100 === "number") setScore(detail.score100);
      if (typeof detail.bandId === "string" && detail.bandId.trim()) setBand(detail.bandId);
    };
    window.addEventListener("tandahbs:self-standing", onSelfStanding);
    return () => window.removeEventListener("tandahbs:self-standing", onSelfStanding);
  }, [wallet]);

  useEffect(() => {
    if (!wallet) return;
    let alive = true;
    fetch(`/api/hbs-standing?address=${encodeURIComponent(wallet)}&verified=1&requester=${encodeURIComponent(wallet)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        if (typeof d?.trustScore?.score100 === "number") setScore(d.trustScore.score100);
        const nextBand =
          typeof d?.band?.id === "string" && d.band.id.trim()
            ? d.band.id.trim()
            : typeof d?.band?.label === "string" && d.band.label.trim()
              ? d.band.label.trim()
              : null;
        if (nextBand) setBand(nextBand);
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
  const username = (session.user as { username?: string | null } | undefined)?.username;
  const cleanHandle = username ? `@${username.replace(/^@/, "")}` : null;

  return (
    <div
      data-testid="header-account-controls"
      className="inline-flex flex-nowrap items-center gap-1.5"
    >
      {!hideUsername && cleanHandle && (
        <span
          data-testid="header-account-username"
          className="max-w-[76px] truncate text-xs font-semibold text-slate-200"
        >
          {cleanHandle}
        </span>
      )}
      <Link
        href="/profile#standing-statement"
        data-testid="hbs-header-pill"
        data-tap-tight="true"
        aria-label={ariaLabel}
        className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full bg-[#FF3B9A]/15 !px-2 text-[11px] font-bold text-[#FF3B9A] ring-1 ring-inset ring-[#FF3B9A]/60 transition-colors hover:bg-[#FF3B9A]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        HBS
        {score !== null ? ` ${score}/100` : ""}
        {band ? ` · ${band}` : ""}
      </Link>
      <button
        type="button"
        data-tap-tight="true"
        data-testid="header-sign-out"
        onClick={() => {
          void signOut({ callbackUrl: "/" });
        }}
        className="inline-flex h-6 items-center whitespace-nowrap rounded-full border border-slate-700 bg-slate-900/80 !px-2 text-[11px] font-semibold text-slate-300 transition hover:bg-slate-800"
      >
        Sign Out
      </button>
    </div>
  );
}

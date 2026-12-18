"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { getMiniKitUsername, useMiniKitWebView } from "@/lib/minikitWebView";

// U7A (owner 12-14) + VPGPS v5: the global signed-in HBS pill, Zima Blue
// #38BDF8 (O2-F1a 3-intent: the standing pill is an in-app jump, not a
// wallet/commit action), mounted in every protected TopBar corner via
// endAdornment. Links
// directly to the Personal TandaHBS Standing Statement (/profile#standing-statement)
// with Fitts >=44px tap height, while degrading to a quiet "HBS" chip on any error.
// VPGVD (owner 12-14): optional @username display + Sign Out control.
// WAVE V1-C (owner 12-14, t_9d121051): 28px single-row identity lock,
// Zima-rimmed HBS pill + Neutral Slate Sign out chip, both data-tap-tight
// so the 44px base floor never inflates them into ovals.
export function HeaderAccountPill({ hideUsername = true }: { hideUsername?: boolean } = {}) {
  const { data: session, status } = useSession();
  const inMiniKitWebView = useMiniKitWebView();
  const wallet = (session?.user as { walletAddress?: string } | undefined)?.walletAddress;
  const [score, setScore] = useState<number | null>(null);
  const [band, setBand] = useState<string | null>(null);

  // Wave V1-D P1-F1 (order gm_20261215_flux_2123): sessionStorage pill cache
  // ({score, band, ts}, 10m TTL) so a tab hop paints the HBS pill instantly.
  const persistPill = (pillScore: number, pillBand: string | null) => {
    if (!wallet) return;
    try {
      window.sessionStorage.setItem(
        `tandahbs:pill:${wallet.toLowerCase()}`,
        JSON.stringify({ score: pillScore, band: pillBand, ts: Date.now() }),
      );
    } catch { /* storage unavailable: degrade silently */ }
  };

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
      if (typeof detail.score100 === "number") {
        setScore(detail.score100);
        persistPill(
          detail.score100,
          typeof detail.bandId === "string" && detail.bandId.trim() ? detail.bandId.trim() : null,
        );
      }
      if (typeof detail.bandId === "string" && detail.bandId.trim()) setBand(detail.bandId);
    };
    window.addEventListener("tandahbs:self-standing", onSelfStanding);
    return () => window.removeEventListener("tandahbs:self-standing", onSelfStanding);
  }, [wallet]);

  useEffect(() => {
    if (!wallet) return;
    let alive = true;
    // Macrotask hydration (order gm_20261215_flux_2123): fires only while `settled`
    // is false. The fetch .catch is a microtask (always drains before timers), so a
    // rejecting fetch settles first and keeps passportHciCraft.test.tsx:108-118 green.
    const pillKey = `tandahbs:pill:${wallet.toLowerCase()}`;
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      try {
        const raw = window.sessionStorage.getItem(pillKey);
        if (!raw) return;
        const cached = JSON.parse(raw) as { score?: unknown; band?: unknown; ts?: unknown };
        if (typeof cached?.score !== "number" || typeof cached?.ts !== "number" || Date.now() - cached.ts > 10 * 60 * 1000) {
          window.sessionStorage.removeItem(pillKey);
          return;
        }
        setScore(cached.score);
        if (typeof cached.band === "string" && cached.band.trim()) setBand(cached.band.trim());
      } catch { /* malformed cache: ignore; the network refresh will settle */ }
    }, 0);
    fetch(`/api/hbs-standing?address=${encodeURIComponent(wallet)}&verified=1&requester=${encodeURIComponent(wallet)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        settled = true;
        window.clearTimeout(timer);
        if (typeof d?.trustScore?.score100 === "number") setScore(d.trustScore.score100);
        const nextBand =
          typeof d?.band?.id === "string" && d.band.id.trim()
            ? d.band.id.trim()
            : typeof d?.band?.label === "string" && d.band.label.trim()
              ? d.band.label.trim()
              : null;
        if (nextBand) setBand(nextBand);
        if (typeof d?.trustScore?.score100 === "number") persistPill(d.trustScore.score100, nextBand);
      })
      .catch(() => {
        settled = true;
        window.clearTimeout(timer);
        try { window.sessionStorage.removeItem(pillKey); } catch { /* ignore */ }
        setScore(null);
        setBand(null);
      });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [wallet]);

  if (!session || status !== "authenticated" || !wallet) return null;

  const ariaLabel =
    score !== null
      ? `Open Personal TandaHBS Passport (${score} out of 100${band ? `, ${band}` : ""})`
      : "Open Personal TandaHBS Passport standing statement";
  const rawUsername =
    (session.user as { username?: string | null } | undefined)?.username ||
    getMiniKitUsername();
  const cleanHandle = rawUsername ? `@${rawUsername.replace(/^@/, "")}` : null;
  const effectiveHideUsername = inMiniKitWebView ? false : hideUsername;

  return (
    <div
      data-testid="header-account-controls"
      className="inline-flex flex-nowrap items-center gap-1"
    >
      {!effectiveHideUsername && cleanHandle && (
        <span
          data-testid="header-account-username"
          className="max-w-[96px] truncate text-xs font-semibold text-slate-200"
        >
          {cleanHandle}
        </span>
      )}
      <Link
        href="/profile#standing-statement"
        data-testid="hbs-header-pill"
        data-tap-tight="true"
        aria-label={ariaLabel}
        className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full bg-[#38BDF8]/15 !px-2 text-[11px] font-bold tabular-nums text-[#38BDF8] ring-1 ring-inset ring-[#38BDF8]/60 transition-colors hover:bg-[#38BDF8]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        {score !== null ? `${band ? `${band} · ` : "HBS · "}${score}` : "HBS"}
      </Link>
      <button
        type="button"
        data-tap-tight="true"
        data-testid="header-sign-out"
        onClick={() => {
          void signOut({ callbackUrl: "/" });
        }}
        className="inline-flex h-6 items-center whitespace-nowrap rounded-full border border-slate-700 bg-slate-900/80 !px-2 text-[10px] font-semibold text-slate-300 transition hover:bg-slate-800"
      >
        Sign Out
      </button>
    </div>
  );
}

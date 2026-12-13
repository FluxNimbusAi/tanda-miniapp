"use client";

// Wave U1 (#415, Card T2/D1): live Bureau Card standing island.
// The SHIP #402 card was static — subject + ungated CTA. CTA law (owner
// 2026-12-13): a quarantined subject (TandaHBS score 0) must NEVER be
// offered "Start a Protected Split". The CTA renders ONLY after a live
// standing lookup resolves a score > 0; loading/error/unknown stay
// CTA-less (honest, safe). Nothing is cached — same endpoint the
// Welcome Concierge and Trust Dossier Studio already use.
import { useEffect, useState } from "react";
import Link from "next/link";

type Standing = {
  address?: string;
  worldHandle?: string | null;
  bandId?: string | null;
  bandLabel?: string | null;
  band?: { id?: string; label?: string } | null;
  trustScore100?: number | null;
  trustScore?: { score100?: number | null } | null;
};

export function LiveStanding({ wallet }: { wallet: string }) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [standing, setStanding] = useState<Standing | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [bandId, setBandId] = useState<string | null>(null);
  const [bandLabel, setBandLabel] = useState<string | null>(null);
  const [asOf, setAsOf] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    (async () => {
      try {
        const res = await fetch(
          `/api/hbs-standing?q=${encodeURIComponent(wallet)}`,
          { signal: ctrl.signal },
        );
        if (!res.ok) throw new Error(`status ${res.status}`);
        const data = (await res.json()) as Standing;
        if (cancelled) return;
        const s =
          typeof data.trustScore100 === "number"
            ? data.trustScore100
            : typeof data.trustScore?.score100 === "number"
              ? data.trustScore.score100
              : null;
        setStanding(data);
        setScore(s);
        setBandId(data.bandId ?? data.band?.id ?? null);
        setBandLabel(data.bandLabel ?? data.band?.label ?? null);
        setAsOf(new Date().toISOString());
        setState("ok");
      } catch {
        if (!cancelled) setState("error");
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [wallet]);

  if (state === "loading") {
    return (
      <div className="mt-1" data-testid="trust-bureau-loading">
        <p className="text-xs text-slate-400">Loading live standing…</p>
      </div>
    );
  }
  if (state === "error") {
    return (
      <div className="mt-1" data-testid="trust-bureau-error">
        <p role="alert" className="text-xs text-rose-300">
          Live standing unavailable. Open TandaBill and run the scan to
          refresh this card.
        </p>
      </div>
    );
  }
  const quarantined = score !== null && score === 0;
  return (
    <div className="mt-1 flex w-full flex-col items-start gap-2">
      {standing?.worldHandle ? (
        <p className="text-xs text-slate-400">
          World ID:{" "}
          <span className="font-semibold text-slate-200">
            {standing.worldHandle}
          </span>
        </p>
      ) : null}
      {score !== null ? (
        <p
          className="text-sm text-slate-300"
          data-testid="trust-bureau-score"
        >
          TandaHBS Wallet Trust Score:{" "}
          <span
            className={
              quarantined ? "font-bold text-rose-300" : "font-bold text-sky-300"
            }
          >
            {score}/100
          </span>
          {quarantined ? (
            <span className="text-xs font-semibold text-rose-300">
              {" "}
              · Quarantined ($0 Cap)
            </span>
          ) : bandId || bandLabel ? (
            <span className="text-xs text-slate-400">
              {" "}
              · {bandId ?? ""}
              {bandLabel ? ` ${bandLabel}` : ""}
            </span>
          ) : null}
        </p>
      ) : (
        <p className="text-xs text-slate-400">
          TandaHBS score not published for this subject yet.
        </p>
      )}
      {asOf && state === "ok" ? (
        <p className="text-[10px] text-slate-500" data-testid="trust-bureau-asof">
          Live standing as of {asOf}
        </p>
      ) : null}
      {quarantined ? (
        <div
          className="rounded-xl border border-rose-500/50 bg-rose-500/15 p-3"
          data-testid="trust-bureau-quarantine"
        >
          <p className="text-sm font-bold text-rose-300">Blocked $0 Cap</p>
          <p className="mt-1 text-xs text-slate-300">
            Registry veto — TandaHBS score is 0. Split CTAs are disabled for
            this subject.
          </p>
        </div>
      ) : score !== null ? (
        <Link
          href={`/create?to=${encodeURIComponent(wallet)}`}
          data-testid="trust-bureau-cta"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-sky-500 px-4 text-sm font-semibold text-white"
        >
          Start a Protected Split -&gt;
        </Link>
      ) : null}
    </div>
  );
}

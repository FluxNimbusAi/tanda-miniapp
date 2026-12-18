"use client";
// QUALITY WAVE 1 (I1c) + KAIZEN K1 (crown gate fix): route-level loading gate
// with graceful degradation. A 20s timeout flips the bare "loading live state"
// gate into an error state with retry + an "Open in World App" CTA, instead of
// an infinite silent dead-end outside the World App webview. Read-only hint
// shown while pending so SSR content is never silently hidden.
// CTA resolves through the ONE canonical launch surface (OpenInWorldApp over
// lib/worldAppLaunch, universal world.org/mini-app link); never a re-cooked
// href (portalAnchors single-source law). Inside World App the component
// self-hides, since a launch link is a no-op there.
// P0-A COLD-LOAD FIX (2026-12-18, Flux command): the named exit is also
// pre-rendered hidden (tb-exit-hidden) so the root-layout ColdLoadGateWatchdog
// can reveal it via the html.tb-cold-timeout class on initial-load streaming,
// where this fallback's own useEffect never arms because the fallback ships
// as static HTML. Warm path (effect armed) unmounts the gate at the timeout.
import { useEffect, useState } from "react";
import OpenInWorldApp from "@/components/OpenInWorldApp";

export default function Loading() {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    // #379 fix content (CoS redirect 2026-12-13): 10s named exit: a cold
    // visitor never waits 20s in a silent gate before the exit names itself.
    const t = setTimeout(() => setTimedOut(true), 10000);
    return () => clearTimeout(t);
  }, []);

  const namedExit = (extraClass: string) => (
    <main
      className={"flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6" + (extraClass ? " " + extraClass : "")}
      data-testid="route-loading-timeout"
    >
      <p className="text-sm text-slate-300">World App connection timed out. Viewing read-only preview.</p>
      <p className="text-xs opacity-60">
        Your bill data may still be updating. Retry, or open inside the World App for a live bridge.
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-xl border border-slate-500/40 px-4 py-2 text-sm font-medium text-slate-200"
        >
          Retry
        </button>
        <OpenInWorldApp
          path="/"
          testId="route-loading-timeout-cta"
          className="rounded-xl px-4"
        />
      </div>
    </main>
  );

  if (timedOut) {
    return namedExit("");
  }

  return (
    <>
      <main
        className="mx-auto flex min-h-[60vh] w-full max-w-[1080px] flex-col gap-4 px-5 pt-4"
        aria-busy="true"
        data-testid="route-loading"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-[#F7931A]">World Chain · 480</p>
            <p className="text-lg font-bold tracking-tight text-foreground">TandaBill</p>
          </div>
          <span
            role="status"
            data-testid="route-syncing-pill"
            className="obsidian-tonal-well inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-[10px] text-sky-300"
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" aria-hidden="true" />
            Syncing live chain...
          </span>
        </div>
        <div className="tb-instrument-card grid gap-3 p-4">
          <div className="h-5 w-44 animate-pulse rounded bg-white/10" />
          <div className="h-4 w-full max-w-md animate-pulse rounded bg-white/10" />
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div className="h-16 animate-pulse rounded-xl bg-white/5" />
            <div className="h-16 animate-pulse rounded-xl bg-white/5" />
          </div>
        </div>
      </main>
      {namedExit("tb-exit-hidden")}
    </>
  );
}
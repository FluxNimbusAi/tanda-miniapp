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
import { useEffect, useState } from "react";
import OpenInWorldApp from "@/components/OpenInWorldApp";

export default function Loading() {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    // #379 fix content (CoS redirect 2026-12-13): 10s named exit — a cold
    // visitor never waits 20s in a silent gate before the exit names itself.
    const t = setTimeout(() => setTimedOut(true), 10000);
    return () => clearTimeout(t);
  }, []);

  if (timedOut) {
    return (
      <main
        className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6"
        data-testid="route-loading-timeout"
      >
        <p className="text-sm text-slate-300">World App connection timed out — viewing read-only preview.</p>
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
  }

  return (
    <main
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6"
      aria-busy="true"
      data-testid="route-loading"
    >
      <div className="h-4 w-40 animate-pulse rounded bg-white/10" />
      <div className="h-4 w-64 animate-pulse rounded bg-white/10" />
      <div className="h-4 w-52 animate-pulse rounded bg-white/10" />
      <p className="text-xs opacity-60">loading live state...</p>
      <p className="text-[10px] opacity-40">live update pending — read-only until the bridge connects</p>
    </main>
  );
}

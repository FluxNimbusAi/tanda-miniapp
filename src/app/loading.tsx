"use client";
// QUALITY WAVE 1 (I1c) + KAIZEN K1 (crown gate fix): route-level loading gate
// with graceful degradation. #379 ruled fix (Flux dogfood 12-11): gate timeout
// tightened 20s -> 10s — a cold visitor outside the World App sees a named exit
// (retry + Open-in-World-App CTA) within 10s, never a silent infinite loader.
// Pending state carries a deterministic signed-out baseline: public copy that
// explains the surface + the crown honesty marker, so SSR content is never
// silently hidden behind a bare spinner.
// CTA resolves through the ONE canonical launch surface (OpenInWorldApp over
// lib/worldAppLaunch, universal world.org/mini-app link); never a re-cooked
// href (portalAnchors single-source law). Inside World App the component
// self-hides, since a launch link is a no-op there.
import { useEffect, useState } from "react";
import OpenInWorldApp from "@/components/OpenInWorldApp";

export default function Loading() {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    // #379 spec item 2: ~10s gate timeout, never silent infinite loading.
    const t = setTimeout(() => setTimedOut(true), 10000);
    return () => clearTimeout(t);
  }, []);

  if (timedOut) {
    return (
      <main
        className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6"
        data-testid="route-loading-timeout"
      >
        <p className="text-sm text-slate-300">Live state is taking longer than expected.</p>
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
      {/* #379 spec item 1 (deterministic signed-out baseline slice): public copy
          rendered while the live gate is pending — the visitor always knows what
          this surface is and that nothing is invented while it loads. */}
      <p className="max-w-sm px-4 text-center text-xs leading-relaxed text-slate-400">
        Live bill state is loading. Outside the World App this can take a moment —
        your data is never invented while it loads.
      </p>
      <p className="text-[10px] opacity-40">live update pending — read-only until the bridge connects</p>
    </main>
  );
}

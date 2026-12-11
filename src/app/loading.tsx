"use client";
// QUALITY WAVE 1 (I1c) + KAIZEN K1 (crown gate fix): route-level loading gate
// with graceful degradation. A 10s timeout flips the bare "loading live state"
// gate into an error state with retry + an "Open in World App" CTA, instead of
// an infinite silent dead-end outside the World App webview. Read-only hint
// shown while pending so SSR content is never silently hidden.
import { useEffect, useState } from "react";

export default function Loading() {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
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
            className="rounded-xl bg-rose-500 px-4 py-2 text-sm font-bold text-white"
          >
            Retry
          </button>
          <a
            href="https://app.tandabill.world"
            className="rounded-xl border border-sky-500/30 px-4 py-2 text-sm font-medium text-sky-400"
          >
            Open in World App &#8599;
          </a>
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

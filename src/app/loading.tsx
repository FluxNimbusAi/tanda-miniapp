"use client";
// Route-level loading gate with calm persistent #070A10 shell and graceful
// 10s named exit (no bright skeleton flash or popup jump on warm transitions).
// Pre-rendered hidden exit (tb-exit-hidden) allows root-layout ColdLoadGateWatchdog
// to reveal it on stalled initial streaming loads.
import { useEffect, useState } from "react";
import OpenInWorldApp from "@/components/OpenInWorldApp";

export default function Loading() {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), 10000);
    return () => clearTimeout(t);
  }, []);

  const namedExit = (extraClass: string) => (
    <main
      className={
        "mx-auto flex min-h-[100dvh] w-full max-w-[480px] flex-col items-center justify-center gap-4 bg-[#070A10] px-6 text-[#F1F5F9]" +
        (extraClass ? " " + extraClass : "")
      }
      data-testid="route-loading-timeout"
    >
      <p className="text-sm text-[#F1F5F9]">
        Web &amp; Agent Live Explorer · Open in World App for 1-Tap Escrow
      </p>
      <p className="text-xs text-[#94A3B8]">
        Inspect live World Chain 480 standing and non-custodial escrow on web. Retry, or open inside the World App to settle.
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="v3-well-btn rounded-xl px-4 text-sm font-medium"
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
        className="mx-auto min-h-[100dvh] w-full max-w-[480px] bg-[#070A10]"
        aria-busy="true"
        data-testid="route-loading"
      >
        <span className="sr-only">Loading route</span>
      </main>
      {namedExit("tb-exit-hidden")}
    </>
  );
}
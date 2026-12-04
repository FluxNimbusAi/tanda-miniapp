"use client";

import { useEffect, useState } from "react";
import { probeCapability } from "@/lib/capability";

/**
 * M6B (t_9d4e6a12): brand credit relocated OUT of the global strip. Inside
 * the World App webview the FooterTagline self-suppresses (store overlay
 * compliance), so /profile carries the credit as ordinary page content
 * (UX-TRUST: /guide folded into the Home scroll, it renders no HTML).
 *
 * #247 DEFECT-6 (owner phone walkthrough 12-03): a standard browser already
 * renders the credit in the global bottom strip — this in-page line was a
 * visible DUPLICATE there. Posture now MIRRORS FooterTagline through the same
 * probeCapability() worldapp read (window.WorldApp / MiniKit.isInstalled —
 * the capability surface the app already trusts, not UA guessing):
 * World App WebView -> the line stays (the strip is gone); plain browser ->
 * the line removes itself after mount and the strip owns the credit.
 * SSR renders it (same no-hydration-race law as FooterTagline), the client
 * decides. NOT a <footer> element — DEF-4 bans it. Golden: m6bWorldNative.
 */
export const CreditLine = ({ className = "" }: { className?: string }) => {
  const [suppressed, setSuppressed] = useState(false);
  useEffect(() => {
    setSuppressed(probeCapability() !== "worldapp");
  }, []);
  if (suppressed) return null;
  return (
    <p
      data-testid="brand-credit"
      className={`py-1 text-center text-[11px] tracking-wide ${className}`}
      style={{ color: "rgba(0, 174, 239, 0.48)" }}
    >
      {/* P2A-DEVICE-3 (owner phone catch 12-15): this JSX text child carried a
          literal backslash-u escape, so the phone rendered "\u2014" as text —
          JSX children are not JS strings, no escape processing. Real em-dash now. */}
      TandaBill — brought to life by{" "}
      <a
        href="https://fluxnimbusai.com"
        target="_blank"
        rel="noreferrer"
        className="underline-offset-2 hover:underline"
        data-testid="brand-credit-link"
      >
        FluxNimbusAi.com
      </a>
    </p>
  );
};

"use client";

import { useEffect, useState } from "react";
import { probeCapability } from "@/lib/capability";

/**
 * M5 (owner directive 2026-12-02): global tagline on every page, centered
 * inside the bottom-nav strip so it can NEVER be clipped by the nav — it
 * rides above the tab cluster within the same fixed-safe container.
 * NOT a footer element: DEF-4 (World mini-app rule) bans the footer tag.
 * Zumba blue (WCAG AA contrast): #00AEEF @ 86%.
 */
export const FooterTagline = () => {
  // M6B (t_9d4e6a12): inside the World App webview the strip tagline
  // self-suppresses (store compliance) — ONE probeCapability() read after
  // mount, SSR stays visible (no hydration race), plain browsers unchanged.
  // The credit relocates to /profile via components/CreditLine.
  const [suppressed, setSuppressed] = useState(false);
  useEffect(() => {
    setSuppressed(probeCapability() === "worldapp");
  }, []);
  if (suppressed) return null;
  return (
    <p
    data-testid="fn-tagline"
    className="py-1 text-center text-[11px] tracking-wide"
    style={{ color: "rgba(0, 174, 239, 0.86)" }}
  >
    brought to life by{" "}
    <a
      href="https://fluxnimbusai.com"
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-[44px] items-center justify-center underline-offset-2 hover:underline"
      data-testid="fn-tagline-link"
    >
      FluxNimbusAi.com
    </a>
  </p>
);
};

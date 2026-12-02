"use client";

/**
 * M5 (owner directive 2026-12-02): global tagline on every page, centered
 * inside the bottom-nav strip so it can NEVER be clipped by the nav — it
 * rides above the tab cluster within the same fixed-safe container.
 * NOT a footer element: DEF-4 (World mini-app rule) bans the footer tag.
 * Faint Zumba blue: #00AEEF @ 48%.
 */
export const FooterTagline = () => (
  <p
    data-testid="fn-tagline"
    className="py-1 text-center text-[11px] tracking-wide"
    style={{ color: "rgba(0, 174, 239, 0.48)" }}
  >
    brought to life by{" "}
    <a
      href="https://fluxnimbusai.com"
      target="_blank"
      rel="noreferrer"
      className="underline-offset-2 hover:underline"
      data-testid="fn-tagline-link"
    >
      FluxNimbusAi.com
    </a>
  </p>
);

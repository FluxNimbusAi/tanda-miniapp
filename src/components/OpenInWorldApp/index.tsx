"use client";

// C-13 (t_5bad92b7): the WALLET GATE "Open in World App" fallback button.
// Renders ONLY when mounted outside World App (MiniKit.isInWorldApp() ===
// false — the vendored predicate over window.WorldApp) — inside WA a launch
// link is a no-op, so nothing shows. The mount-time gate (state set in an
// effect) keeps SSR and client-first-render identical (null), avoiding the
// hydration mismatch a server-evaluated window check would cause inside WA.
//
// href is the UNIVERSAL launch form from buildWorldAppLaunch (world.org/
// mini-app): opens WA on {path} when installed, degrades to the app-store
// page when not — see lib/worldAppLaunch.ts header for the schema citation
// and why the worldapp:// scheme form is not the button href.
//
// Tap-target law (C-3/C-4/C-5 geometry floor): the component OWNS the box —
// C-17 (t_c16e6a05) proved that a caller-declared min-h-[44px] is a no-op on
// the default display:inline anchor box (min-height does not apply to
// non-replaced inline elements), so the 44px floor was declared, never
// computed. The anchor now always carries inline-flex + items-center +
// justify-center + min-h-[44px] itself, so the floor holds regardless of what
// the caller passes; caller className layers on top (spacing, colors, width).
import { useEffect, useState } from "react";
import { MiniKit } from "@worldcoin/minikit-js";
import { buildWorldAppLaunch } from "@/lib/worldAppLaunch";

export function OpenInWorldApp({
  path,
  testId,
  className,
}: {
  /** in-mini-app landing path, e.g. "/home" or "/create" */
  path: string;
  /** golden/sweep selector handle */
  testId: string;
  /** token-styled layers (spacing/colors/width); the 44px box lives on the component now */
  className: string;
}) {
  const [href, setHref] = useState<string | null>(null);

  useEffect(() => {
    if (MiniKit.isInWorldApp()) return; // already inside — no fallback needed
    setHref(buildWorldAppLaunch(path)?.universal ?? null);
  }, [path]);

  if (!href) return null;
  return (
    <a
      href={href}
      data-cta
      data-testid={testId}
      className={`flex min-h-[44px] items-center justify-center bg-rose-500 text-background hover:bg-rose-600 ${className}`}
    >
      Open in World App ↗
    </a>
  );
}

export default OpenInWorldApp;

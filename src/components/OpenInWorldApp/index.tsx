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
// Tap-target law (C-3/C-4/C-5 geometry floor): caller-passed className must
// carry min-h-[44px] — both shipped call sites do; goldens pin it.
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
  /** token-styled classes; must include the 44px tap target */
  className: string;
}) {
  const [href, setHref] = useState<string | null>(null);

  useEffect(() => {
    if (MiniKit.isInWorldApp()) return; // already inside — no fallback needed
    setHref(buildWorldAppLaunch(path)?.universal ?? null);
  }, [path]);

  if (!href) return null;
  return (
    <a href={href} data-testid={testId} className={className}>
      Open in World App ↗
    </a>
  );
}

export default OpenInWorldApp;

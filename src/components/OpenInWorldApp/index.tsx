"use client";
// C-13 (t_5bad92b7): the WALLET GATE "Open in World App" fallback button.
// Renders ONLY when mounted outside World App (MiniKit.isInWorldApp() ===
// false — the vendored predicate over window.WorldApp). Inside WA a launch
// link is a no-op, so nothing shows. The mount-time gate (state set in an
// effect) keeps SSR and client-first-render identical (null), avoiding a
// hydration mismatch.
//
// href is the UNIVERSAL launch form from buildWorldAppLaunch (world.org/
// mini-app): opens WA on {path} when installed, degrades to the app-store
// page when not — see lib/worldAppLaunch.ts header for the schema citation
// and why the worldapp:// scheme form is not the button href. app_id is
// resolved from config (NEXT_PUBLIC_APP_ID env when well-formed, else the
// canonical PORTAL_APP_ID) — never a hardcoded literal (the app_e691f6
// RETIRED vs app_d3f03e8b conflict stays resolved at the single source).
//
// Tap-target law (C-3/C-4/C-5 geometry floor): the component OWNS the box —
// C-17 (t_c16e6a05) proved that a caller-declared min-h-[44px] is a no-op on
// the default display:inline anchor box, so the floor is declared on the
// component itself; caller className layers on top (spacing, colors, width).
//
// U6-A (owner 12-14, item 3): optional `label` prop — the default label is
// UNCHANGED ("Open in World App ↗") so every pinned golden keeps passing;
// the Profile surface passes the owner's "Open TandaBill in World App →".
import { useEffect, useState } from "react";
import { MiniKit } from "@worldcoin/minikit-js";
import { buildWorldAppLaunch } from "@/lib/worldAppLaunch";
import { isDesktopBrowser, PhoneLaunchQrDialog } from "@/components/UnifiedAuthDock";

export function OpenInWorldApp({
  path,
  testId,
  className,
  label = "Open in World App ↗",
  variant = "primary",
  appId,
}: {
  path: string;
  testId: string;
  className: string;
  /** U6-A (owner 12-14): copy override; default keeps the ↗ label for pinned goldens. */
  label?: string;
  variant?: "primary" | "quiet";
  appId?: `app_${string}`;
}) {
  const [href, setHref] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    if (MiniKit.isInWorldApp()) return; // already inside — no fallback needed
    setHref(
      buildWorldAppLaunch(path, appId ? { NEXT_PUBLIC_APP_ID: appId } : undefined)
        ?.universal ?? null,
    );
  }, [path, appId]);

  if (!href) return null;
  const isQuiet = variant === "quiet";
  return (
    <>
      <a
        href={href}
        data-cta={isQuiet ? undefined : ""}
        data-testid={testId}
        onClick={(e) => {
          if (isDesktopBrowser()) {
            e.preventDefault();
            setQrOpen(true);
          }
        }}
        className={`flex min-h-[44px] items-center justify-center ${
          isQuiet
            ? "obsidian-btn-quiet text-slate-200"
            : "bg-rose-500 text-background hover:bg-rose-600"
        } ${className}`}
      >
        {label}
      </a>
      {qrOpen && (
        <PhoneLaunchQrDialog
          open={qrOpen}
          url={href}
          onClose={() => setQrOpen(false)}
        />
      )}
    </>
  );
}

export default OpenInWorldApp;

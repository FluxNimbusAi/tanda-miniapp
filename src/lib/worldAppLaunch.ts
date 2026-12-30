// C-13 (t_5bad92b7): "Open in World App" launch-link builder for browsers
// OUTSIDE World App. The WALLET GATE polish spec requires a deeplink fallback
// wherever the UI tells the user "signing happens inside World App" — until
// now that copy was dead text (WalletConnect card + BillsDashboard empty
// state), so an outside browser had EIP-6963/viem only, never a way into WA.
//
// Link forms, both pinned goldens in __tests__/worldAppLaunch.test.ts:
//   universal: https://world.org/mini-app?app_id={app}&path={url-encoded path}
//     — canonical Quick-Action schema, live-verified 2026-11-19 @
//     docs.world.org/mini-apps/sharing/quick-actions (same form inviteLink.ts
//     ships for invites). With World App installed the OS opens the mini app
//     on {path}; without it the link degrades to the app-store page — the
//     exact fallback this gate needs from a plain browser.
//   scheme: worldapp://mini-app?app_id={app}&path={url-encoded path}
//     — the native form /api/notify keeps for push payloads. Exposed here so
//     every future in-frontend launch surface resolves from ONE builder
//     instead of re-cooking literals (the #27 drift the portalAnchors
//     single-source law exists to prevent).
//
// The UI button uses the universal form: custom schemes are unreliable from
// external mobile browsers (Safari blocks unowned-scheme navigation, Android
// Chrome shows a dead-end sheet), universal links degrade gracefully.
//
// Fail-closed law (InvitePanel precedent): a malformed app_id env or an
// unsafe path (anything safeRedirect rejects) returns null — a broken
// config must never ship a half-built launch link into a share/tap surface.
import { PORTAL_APP_ID } from "./portalAnchors";
import { safeRedirect, WORLD_APP_ID_RE } from "./inviteLink";

export const MINI_APP_UNIVERSAL_BASE = "https://world.org/mini-app";
export const MINI_APP_SCHEME_BASE = "worldapp://mini-app";

/** Launch surfaces default into the ONE canonical home ("/" is the whole
 *  home since UX-TRUST; "/home" survives only as a legacy redirect). */
export const WA_LAUNCH_DEFAULT_PATH = "/";

/** NEXT_PUBLIC_APP_ID wins when set and well-formed (Verify/InvitePanel
 *  precedence order); anything malformed falls back to the canonical
 *  PORTAL_APP_ID — never past it through (WORLD_APP_ID_RE gate). */
export function resolveLaunchAppId(
  env?: Record<string, string | undefined>,
): `app_${string}` {
  const raw = env ? env.NEXT_PUBLIC_APP_ID : process.env.NEXT_PUBLIC_APP_ID;
  // Legacy app_e691f666 falls back to PORTAL_APP_ID; primary is app_d3f03e8b (WAVE 572).
  // The legacy id is well-formed per WORLD_APP_ID_RE, so the regex alone cannot reject it.
  // A poisoned NEXT_PUBLIC_APP_ID must fall back to PORTAL_APP_ID, never
  // through the single-source anchor.
  if (typeof raw === "string" && raw.startsWith("app_e691f666")) {
    return PORTAL_APP_ID;
  }
  return typeof raw === "string" && WORLD_APP_ID_RE.test(raw)
    ? (raw as `app_${string}`)
    : PORTAL_APP_ID;
}

export type WorldAppLaunchLinks = {
  /** shareable/tappable universal link (button href) */
  universal: string;
  /** native worldapp:// form (notify/egress parity, not button href) */
  scheme: string;
};

/** Build both launch forms for an in-app path. Null = do not render the
 *  fallback button at all (unsafe path). app_id can never be unsafe here:
 *  resolveLaunchAppId only emits gated-or-canonical values. */
export function buildWorldAppLaunch(
  path: string = WA_LAUNCH_DEFAULT_PATH,
  env?: Record<string, string | undefined>,
): WorldAppLaunchLinks | null {
  if (!safeRedirect(path)) return null;
  const appId = resolveLaunchAppId(env);
  const encoded = encodeURIComponent(path);
  return {
    universal: `${MINI_APP_UNIVERSAL_BASE}?app_id=${appId}&path=${encoded}`,
    scheme: `${MINI_APP_SCHEME_BASE}?app_id=${appId}&path=${encoded}`,
  };
}

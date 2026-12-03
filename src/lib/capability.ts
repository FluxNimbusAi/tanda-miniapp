/* M6 P1 (owner phone catch 12-03): ONE capability probe, single source for
   Home + Profile — never two surfaces disagreeing on what this browser can do.
   Synchronous + mount-stable: detectCapability() is called once per mount in a
   useEffect (SSR returns null => no hydration race), the probe itself never
   awaits. 'worldapp' wins over 'eip1193' (inside World App, MiniKit walletAuth
   is the ONLY auth leg — the EIP-6963 preview must not compete with it). */

export type AuthCapability = "worldapp" | "eip1193" | "plain";

type ProbeWindow = Window & {
  ethereum?: { isMetaMask?: boolean; request?: unknown } | undefined;
  WorldApp?: unknown;
  MiniKit?: { isInstalled?: () => boolean } | undefined;
};

export function probeCapability(w: ProbeWindow | undefined = typeof window === "undefined" ? undefined : window): AuthCapability {
  if (!w) return "plain";
  try {
    if (w.WorldApp != null) return "worldapp";
    if (typeof w.MiniKit?.isInstalled === "function" && w.MiniKit.isInstalled()) return "worldapp";
  } catch {
    /* SDK present but hostile: treat as absent, never throw at render time */
  }
  if (w.ethereum && typeof w.ethereum.request === "function") return "eip1193";
  return "plain";
}

/* The law this module exists to enforce (golden-pinned): a rendered sign-in
   affordance MUST do something on tap in the environment it renders in. */
export const NO_DEAD_BUTTONS = true;

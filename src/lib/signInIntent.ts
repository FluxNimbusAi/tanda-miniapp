"use client";

// UX-TRUST §3 (owner brief 12-03): a signed-out tap on a primary CTA prompts
// a CLEAN sign-in AT THE MOMENT OF INTENT — the capability matrix the app
// already trusts (lib/capability), never a stacked wallet bar in the hero.
//   worldapp -> MiniKit walletAuth (native leg, redirect back to the intent)
//   eip1193  -> browser SIWE lane
//   plain    -> universal World App launch link carrying the same intent path
// One helper, every intent surface (Home hero, /create CTA) rides it.
import { probeCapability } from "@/lib/capability";
import { buildWorldAppLaunch } from "@/lib/worldAppLaunch";
import { walletAuth } from "@/auth/wallet";
import { browserWalletAuth } from "@/auth/wallet/browser";

/** Returns true when an outbound sign-in/launch leg actually started.
 *  A declined/cancelled leg resolves quietly — the user stays on the page. */
export async function signInAtIntent(redirectTo: string): Promise<boolean> {
  const cap = probeCapability();
  if (cap === "worldapp") {
    try {
      await walletAuth({ redirectTo });
      return true;
    } catch {
      return false; // declined/errored: walletAuth surfaces its own state
    }
  }
  if (cap === "eip1193") {
    try {
      await browserWalletAuth({ redirectTo });
      return true;
    } catch {
      return false;
    }
  }
  const launch = buildWorldAppLaunch(redirectTo);
  if (launch?.universal) {
    window.location.assign(launch.universal);
    return true;
  }
  return false;
}

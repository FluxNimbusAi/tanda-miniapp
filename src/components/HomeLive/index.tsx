/* M5.5 (owner directive 2026-12-02): Home is state-aware, not a brochure.
   1+ open bills -> live status bar ($X yours in escrow · N need your confirm ·
                     + New split) + up to two 1-tap open/action cards.
   0 bills (or signed out) -> one compact live proof bar from the newest REAL
                     settlement (amount + Paid out ✓ -> /proofs). No rows, no bar.
   Data: the app's own snapshot lane (lib/snapshot + snapshot-view), the same
   source /bills reads — never fixtures, never fabricated dollars. */
import { HomeLiveClient } from "./client";
import { auth } from "@/auth";

export const HomeLive = async () => {
  const session = await auth();
  const address = (session?.user as { walletAddress?: string } | undefined)?.walletAddress ?? null;

  // W3 launch-prep task 1: authenticated Home reads the LIVE per-user route
  // (client component: /api/bills-for proxy-first chain/indexer, refetch on
  // focus/visibility + 20s poll) — a bill funded on a phone shows seconds after
  // confirmation instead of waiting on walker-cadence snapshots.
  if (!address) return null; // signed-out: hero + HomeProofBar (page-mounted) carry Home
  return <HomeLiveClient address={address} />;
};

import Image from "next/image";
import { auth } from '@/auth';
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { BillsDashboard } from '@/components/BillsDashboard';
import { StewardshipCloseoutCard } from '@/components/StewardshipCloseoutCard';
import { TandaSaveReserves } from '@/components/TandaSaveReserves';
import type { Metadata } from "next";

// KZ-002 (per-route metadata, Flux LOOK verdict): shared links to /bills used
// to carry home-page title/description/OG. Copy is navigational only — drawn
// from this page's own rendered strings, no product claims added.
export const metadata: Metadata = {
  title: "Your Bills · TandaBill",
  description:
    "Bills you created or were invited to — held safely per bill until settled or auto-refunded after 72h.",
  openGraph: {
    title: "Your Bills · TandaBill",
    description:
      "Bills you created or were invited to, held in escrow until settled or auto-refunded after 72h.",
    url: "https://app.tandabill.world/bills",
  },
};

// LANE-1 HARD RESET (owner 2026-11-29): Tab 1 — the dashboard of the user's
// bills. Session wallet address resolves server-side (no raw hex round-trip
// in the browser), the card groups come from /api/bills-for which is
// BillCreated-event driven (Flux's source verdict: per-bill clones never get
// called directly by the UI).
export default async function BillsPage() {
  const session = await auth();
  const address = session?.user?.walletAddress ?? null;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Bills"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-bills">
        <h1 className="sr-only">Bills</h1>
        <p className="text-sm text-slate-400">
          Bills you created or were invited to — held safely per bill until settled or auto-refunded after 72h.
        </p>
        {/* Fix-Forward (Flux UX-gate): signed-out reviewers see TandaSave ABOVE the
            connect wall; signed-in users keep it below the dashboard. Exactly once
            per auth state. */}
        {!address && <TandaSaveReserves />}
        <BillsDashboard address={address} />
        <StewardshipCloseoutCard />
        {address && <TandaSaveReserves />}
      </Page.Main>
    </Page>
  );
}

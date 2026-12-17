import Image from "next/image";
import { auth } from "@/auth";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { CreateBillForm } from '@/components/CreateBillForm';
import { HbsTrustCard } from '@/components/HbsTrustCard';
import { LiveExplorer } from '@/components/Explorer';
import { RecentVerifiedSplits } from '@/components/RecentVerifiedSplits';
import { BillsDashboard } from '@/components/BillsDashboard';
import { StewardshipCloseoutCard } from '@/components/StewardshipCloseoutCard';
import { CreateSegmentedTabs } from '@/components/CreateSegmentedTabs';
import { loadSnapshot } from '@/lib/snapshot';
import type { Metadata } from "next";

// KZ-002 (per-route metadata, Flux LOOK verdict): shared links to /create used
// to carry home-page title/description/OG. Copy is navigational only — drawn
// from this page's own rendered strings, no product claims added.
export const metadata: Metadata = {
  title: "Create a Protected Bill · TandaBill",
  description:
    "Create a protected bill: lock seats in escrow, everyone pays their share, money moves only when the whole circle confirms.",
  openGraph: {
    title: "Create a Protected Bill · TandaBill",
    description:
      "Lock seats in escrow and split the tab: money moves only when the whole circle confirms.",
    url: "https://app.tandabill.world/create",
  },
  twitter: {
    card: "summary_large_image",
    title: "Create a Protected Bill \u00b7 TandaBill",
    description: "Create a protected bill: lock seats in escrow, everyone pays their share, money moves only when the whole circle confirms.",
  },
};

// Tab 3 (U5-P0, U5-P0e #426) — New: three views behind one segmented control:
//   ?view=create        (default) -> Create Split form + recent verified splits
//                                   + inline live proofs (U6-A owner directive)
//   ?view=my-splits     -> the old /bills dashboard (BillsDashboard)
//   ?view=live-receipts -> verified-receipt explorer (LiveExplorer, ex-/proofs)
// The on-chain leg routes through the factory's callBill singleton (Flux's
// hooks); this lane owns the form + invite + view surface.
export default async function CreatePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const rawView = typeof sp.view === "string" ? sp.view : "";
  const view =
    rawView === "my-splits" || rawView === "live-receipts" ? rawView : "create";

  // Session wallet address resolves server-side (no raw hex round-trip in
  // the browser) — same contract the old /bills page had.
  const session = await auth();
  const address = session?.user?.walletAddress ?? null;
  const username = (session?.user as { username?: string } | undefined)?.username ?? null;
  // U6-A (owner 2026-12-14): seed the inline LiveExplorer server-side from
  // the chain-guarded snapshot (null on chain mismatch or read failure — the
  // client re-probes /api/live-status on its own).
  const initialSnapshot = view === "create" ? await loadSnapshot().catch(() => null) : null;
  // #426: the live-receipts tab view gets its own gated snapshot read.
  const receiptsSnapshot = view === "live-receipts" ? await loadSnapshot().catch(() => null) : null;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="New" className="max-phone:gap-3!"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
          endAdornment={
            <div className="flex items-center gap-1.5">
              <HeaderAccountPill />
              <UnifiedAuthDock variant="topbar" redirectPath="/create" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2">
          <span
            data-testid="create-chain-badge"
            className="shrink-0 rounded-full border border-[#F7931A]/60 px-2 py-0.5 text-[11px] font-medium text-[#F7931A]"
          >
            {/* Owner directive 12-14 (TFH brand rule): the /create header pill reads
                'World Chain · 480'; CHAIN.chipName stays 'World' for /save +
                bill pages (golden w3LaunchPrep pins the constant). */}
              World Chain · 480
          </span>
        </div>

        <CreateSegmentedTabs active={view} />

        {view === "create" && (
          <>
            <h1 className="text-lg font-bold tracking-tight text-foreground">
              Create a protected bill
            </h1>
            {/* P2A-DEVICE-4 (owner phone catch 12-15): this second explainer made
                the intro TWO paragraphs stacked above the form — removed. The ONE
                clear line lives in CreateBillForm (create-explainer) so Amount +
                the USDC/WLD picker sit above the fold. */}
            <CreateBillForm />
            <RecentVerifiedSplits />
            <HbsTrustCard variant="create" />
            {/* O3-F1b: crisp section divider — the receipts surface below is a
                PUBLIC NETWORK ledger, not another form section. */}
            <p
              data-testid="create-live-proofs-divider"
              className="text-[10px] uppercase tracking-wider text-[#8a8a93]"
            >
              PUBLIC NETWORK RECEIPT EXPLORER
            </p>
            {/* U6-A (owner 2026-12-14): LiveExplorer — live + settled receipts
                history directly below the TandaHBS comfort & safety caps.
                #live-proofs is the anchor the /proofs 308 lands on. */}
            <div id="live-proofs" data-testid="live-proofs" className="rounded-2xl border border-[#1E2A45]/60 bg-[#0F172A] p-2">
              <LiveExplorer
                viewerAddress={address}
                viewerUsername={username}
                initialSnapshot={initialSnapshot}
              />
            </div>
          </>
        )}

        {view === "my-splits" && (
          <>
            <h1 className="sr-only">My Splits</h1>
            <p className="text-sm text-slate-400">
              Bills you created or were invited to — held safely per bill until settled or auto-refunded after 72h.
            </p>
            <BillsDashboard address={address} />
            <StewardshipCloseoutCard />
          </>
        )}

        {view === "live-receipts" && (
          <>
            <h1 className="sr-only">Live Receipts</h1>
            <LiveExplorer
              viewerAddress={address}
              viewerUsername={username}
              initialSnapshot={receiptsSnapshot}
            />
          </>
        )}
      </Page.Main>
    </Page>
  );
}

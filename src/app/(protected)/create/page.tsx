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
// to carry home-page title/description/OG. Copy is navigational only, drawn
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

// Tab 3 (U5-P0, U5-P0e #426), New: three views behind one segmented control:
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
  // the browser), matching the contract the old /bills page had.
  const session = await auth().catch(() => null);
  const address = session?.user?.walletAddress ?? null;
  const username = (session?.user as { username?: string } | undefined)?.username ?? null;
  // Bound SSR snapshot read to 200ms so /create always paints the interactive shell immediately;
  // LiveExplorer hydrates /api/live-status client-side when snapshot seed is null.
  const fastSnapshot = () =>
    Promise.race([
      loadSnapshot().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 200)),
    ]);
  const initialSnapshot = view === "create" ? await fastSnapshot() : null;
  const receiptsSnapshot = view === "live-receipts" ? await fastSnapshot() : null;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="New" className="max-phone:gap-3!"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
          endAdornment={
            <div className="flex min-w-0 max-w-full items-center gap-1 sm:gap-1.5">
              <HeaderAccountPill />
              <UnifiedAuthDock variant="topbar" redirectPath="/create" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-3 mb-20 px-4 pt-2 min-[640px]:gap-4 min-[640px]:px-6 min-[640px]:pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div>
          <span
            data-testid="create-chain-badge"
            className="shrink-0 text-[11px] font-medium text-[#F7931A]"
          >
            World Chain · 480
          </span>
          {view === "create" && (
            <h1 className="mt-0.5 text-lg font-bold tracking-tight text-foreground">
              Multi-Sig Split
            </h1>
          )}
        </div>

        <CreateSegmentedTabs active={view} />

        {view === "create" && (
          <>
            <CreateBillForm />
            <RecentVerifiedSplits />
            <HbsTrustCard variant="create" />
            <p
              data-testid="create-live-proofs-divider"
              className="text-[10px] uppercase tracking-wider text-[#8a8a93]"
            >
              PUBLIC NETWORK RECEIPT EXPLORER
            </p>
            <div
              id="live-proofs"
              data-testid="live-proofs"
              className="tb-instrument-card tb-below-fold-deferred rounded-2xl border border-line bg-[#0B0B0F] p-3"
            >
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
              Bills you created or were invited to, held safely per bill until settled or auto-refunded after 72h.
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

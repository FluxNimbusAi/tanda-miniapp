import Image from "next/image";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { LiveExplorer } from "@/components/Explorer";
import { loadSnapshot } from "@/lib/snapshot";

// Tab 4 — verified receipt history and read-only identity dossier explorer.
// Each row carries a Worldscan link so any claim is one tap from the public
// chain record.
export default async function ProofsPage() {
  const [session, initialSnapshot] = await Promise.all([
    auth().catch(() => null),
    loadSnapshot().catch(() => null),
  ]);
  const viewerAddress = session?.user?.walletAddress ?? null;
  const viewerUsername =
    (session?.user as { username?: string } | undefined)?.username ?? null;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Explorer"
          startAdornment={
            <Image
              src="/brand/navbar-mark.png"
              alt="TandaBill brand mark"
              width={36}
              height={36}
              unoptimized
              className="object-contain"
              data-testid="navbar-brand-mark"
            />
          }
        />
      </Page.Header>
      <Page.Main
        className="flex flex-col gap-4 px-6 pt-3 overscroll-none"
        data-testid="tab-proofs"
      >
        <LiveExplorer
          viewerAddress={viewerAddress}
          viewerUsername={viewerUsername}
          initialSnapshot={initialSnapshot}
        />
        {/* clearance band: rows must scroll fully past the fixed BottomStrip */}
        <div aria-hidden className="h-24 shrink-0" />
      </Page.Main>
    </Page>
  );
}


// SHIP #402 route hygiene: store-clean per-route title (no emoji).
export const metadata: import('next').Metadata = {
  title: 'Proofs — Settled Receipts · TandaBill',
};

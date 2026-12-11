import Image from "next/image";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { LiveExplorer } from "@/components/Explorer";
import { loadSnapshot } from "@/lib/snapshot";

// t_ux2_audit defect 1 + VPG subpage containment: mirror /proofs shell so
// /explorer preserves the contained Page + TopBar chrome and BottomStrip clearance.
export default async function ExplorerPage() {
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
        <TopBar
          title="Explorer"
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
        data-testid="tab-explorer"
      >
        <LiveExplorer
          viewerAddress={viewerAddress}
          viewerUsername={viewerUsername}
          initialSnapshot={initialSnapshot}
        />
        <div aria-hidden className="h-24 shrink-0" />
      </Page.Main>
    </Page>
  );
}

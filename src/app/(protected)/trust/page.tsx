import Image from "next/image";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { TrustDossierStudio } from "@/components/TrustDossierStudio";

// Dedicated TandaHBS Trust Scan, Circle Pre-Check, and EIP-712 Receipt Verifier route.
export default async function TrustPage() {
  const session = await auth().catch(() => null);
  const viewerAddress = session?.user?.walletAddress ?? null;
  const viewerUsername =
    (session?.user as { username?: string } | undefined)?.username ?? null;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Trust Scan"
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
        data-testid="tab-trust"
      >
        <TrustDossierStudio
          viewerAddress={viewerAddress}
          viewerUsername={viewerUsername}
        />
        {/* clearance band: rows must scroll fully past the fixed BottomStrip */}
        <div aria-hidden className="h-24 shrink-0" />
      </Page.Main>
    </Page>
  );
}

import Image from "next/image";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { WorldCircleStudio } from "@/components/WorldCircleStudio";

export default async function CirclesPage() {
  const session = await auth().catch(() => null);
  const walletAddress =
    (session?.user as { walletAddress?: string } | undefined)?.walletAddress ?? null;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Circles & Trust"
          className="max-phone:gap-4!"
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
          endAdornment={null}
        />
      </Page.Header>
      <Page.Main
        className="flex w-full max-w-md flex-col items-center justify-start gap-4 mb-20 px-4 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none"
        data-testid="tab-circles"
      >
        <h1 className="sr-only">World Circles, Crypto Proofs, and Agent Leash</h1>
        <WorldCircleStudio
          signedIn={!!session}
          walletAddress={walletAddress}
        />
      </Page.Main>
    </Page>
  );
}

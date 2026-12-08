import Image from "next/image";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { AdventureJourney } from "@/components/AdventureJourney";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";

export default async function TryAdventurePage() {
  const session = await auth().catch(() => null);
  const user = session?.user as { username?: string; walletAddress?: string } | undefined;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Try TandaBill"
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
        data-testid="tab-try"
      >
        <AdventureJourney
          signedIn={!!session}
          userHandle={user?.username ?? null}
          walletAddress={user?.walletAddress ?? null}
          defaultOpen
          steppedScreens
        />
      </Page.Main>
    </Page>
  );
}

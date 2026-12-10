import Image from "next/image";
import Link from "next/link";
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
        className="flex w-full max-w-md flex-col items-center justify-start gap-2.5 mb-20 px-4 pt-1.5 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none"
        data-testid="tab-try"
      >
        <nav
          aria-label="Breadcrumbs"
          data-testid="try-breadcrumbs"
          className="flex w-full items-center justify-between gap-2 text-xs"
        >
          <Link
            href="/"
            data-testid="try-back-home"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line bg-surface px-3 font-semibold text-sky-400 hover:border-sky-500/50"
          >
            ← Back to Home
          </Link>
          <Link
            href="/proofs"
            data-testid="try-to-explorer"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line bg-surface px-3 font-medium text-sky-300 hover:border-sky-500/50"
          >
            Live Explorer →
          </Link>
        </nav>
        <AdventureJourney
          signedIn={!!session}
          userHandle={user?.username ?? null}
          walletAddress={user?.walletAddress ?? null}
          defaultOpen
          steppedScreens
          headingAs="h1"
        />
      </Page.Main>
    </Page>
  );
}

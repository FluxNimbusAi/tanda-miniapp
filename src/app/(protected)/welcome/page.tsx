import Image from "next/image";
import type { Metadata } from "next";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { WelcomeConciergeView } from "@/components/WelcomeConciergeView";
import { parseWelcomeParams } from "@/lib/userConcierge";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Welcome · TandaBill & TandaHBS Trust",
  description:
    "Explore TandaBill non-custodial World Chain group splits ($0.00 MVP protocol fee) and TandaHBS 6-chain behavioral trust standing.",
};

export default async function WelcomePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const parsed = parseWelcomeParams(sp);
  const session = await auth().catch(() => null);
  const user = session?.user as
    | { username?: string; walletAddress?: string }
    | undefined;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Welcome"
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
        data-testid="tab-welcome"
      >
        <WelcomeConciergeView
          door={parsed.door}
          who={parsed.who}
          lang={parsed.lang}
          signedIn={!!session}
          userHandle={user?.username ?? null}
          walletAddress={user?.walletAddress ?? null}
        />
      </Page.Main>
    </Page>
  );
}

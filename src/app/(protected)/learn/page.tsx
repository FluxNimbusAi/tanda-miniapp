import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { SingleCardSplitSimulator } from '@/components/SingleCardSplitSimulator';
import { AdventureJourney } from "@/components/AdventureJourney";
import { WelcomeConciergeView } from "@/components/WelcomeConciergeView";
import { auth } from "@/auth";
import {
  normalizeConciergeLocale,
  parseWelcomeParams,
} from "@/lib/userConcierge";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Learn · TandaBill",
  description:
    "See a split move in 30 seconds — one card, seats, escrow, settle. No wallet needed.",
  openGraph: {
    title: "Learn · TandaBill",
    description:
      "See a split move in 30 seconds — one card, seats, escrow, settle. No wallet needed.",
    url: "https://app.tandabill.world/learn",
  },
};

// U5-P0 (owner directive 2026-12-13): /learn is the Single-Card 30s Split
// Simulator — the Learn tab. U6-C (owner 12-14, card t_9d121030): the /try
// demo moved here — the concierge calculator + trust scan lead the sandbox
// and the 60-second demo quest follows. /try and /welcome 308 to /learn
// carrying door / who / lang / persona params.
export const dynamic = "force-dynamic";

export default async function LearnPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth().catch(() => null);
  const user = session?.user as { username?: string; walletAddress?: string } | undefined;
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const welcomeParams = parseWelcomeParams(sp);
  const rawLang = Array.isArray(sp.lang) ? undefined : sp.lang;
  const lang = normalizeConciergeLocale(rawLang);

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Learn"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} data-testid="navbar-brand-mark" />
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-learn">
        <SingleCardSplitSimulator />
        <section data-testid="learn-demo-sandbox" className="flex w-full flex-col gap-1">
          <WelcomeConciergeView
            door={welcomeParams.door}
            who={welcomeParams.who}
            lang={lang}
            signedIn={!!session}
            userHandle={user?.username ?? null}
            walletAddress={user?.walletAddress ?? null}
          />
          <div data-testid="learn-demo-connector" className="flex w-full items-center gap-3 px-2 py-2">
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-400">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-60 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-sky-400" />
              </span>
              Your turn
            </span>
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
          </div>
          <AdventureJourney
            signedIn={!!session}
            userHandle={user?.username ?? null}
            walletAddress={user?.walletAddress ?? null}
            defaultOpen
            steppedScreens
            headingAs="h1"
            initialLocale={lang}
          />
        </section>
      </Page.Main>
    </Page>
  );
}

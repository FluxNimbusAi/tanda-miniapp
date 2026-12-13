import Image from "next/image";
import Link from "next/link";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { AdventureJourney } from "@/components/AdventureJourney";
import { WelcomeConciergeView } from "@/components/WelcomeConciergeView";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import {
  TRY_UI_COPY,
  normalizeConciergeLocale,
  parseWelcomeParams,
} from "@/lib/userConcierge";

export const dynamic = "force-dynamic";

export default async function TryAdventurePage({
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
  const ui = TRY_UI_COPY[lang];

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title={ui.topBarTitle}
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
            {ui.navBackHome}
          </Link>
          <Link
            href="/proofs"
            data-testid="try-to-explorer"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line bg-surface px-3 font-medium text-sky-300 hover:border-sky-500/50"
          >
            {ui.navExplorer}
          </Link>
        </nav>
        <AdventureJourney
          signedIn={!!session}
          userHandle={user?.username ?? null}
          walletAddress={user?.walletAddress ?? null}
          defaultOpen
          steppedScreens
          headingAs="h1"
          initialLocale={lang}
        />
        {/* U4 fold (t_ccafaf9a): the /welcome concierge now lives here,
            under the 30s interactive demo. /welcome 308-redirects here
            carrying door / who / lang. */}
        <WelcomeConciergeView
          door={welcomeParams.door}
          who={welcomeParams.who}
          lang={lang}
          signedIn={!!session}
          userHandle={user?.username ?? null}
          walletAddress={user?.walletAddress ?? null}
        />
      </Page.Main>
    </Page>
  );
}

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
        <section
          data-testid="try-sandbox"
          className="flex w-full flex-col gap-1"
        >
          {/* U4.6 action-first (owner 12-13): the concierge calculator + trust
              scan lead the sandbox; the 60-second demo quest (CLASS/LVL
              chrome) follows. /welcome 308-redirects here carrying door /
              who / lang. */}
          <WelcomeConciergeView
            door={welcomeParams.door}
            who={welcomeParams.who}
            lang={lang}
            signedIn={!!session}
            userHandle={user?.username ?? null}
            walletAddress={user?.walletAddress ?? null}
          />
        <div
          data-testid="try-sandbox-connector"
          className="flex w-full items-center gap-3 px-2 py-2"
        >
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

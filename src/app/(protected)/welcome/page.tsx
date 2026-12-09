import Image from "next/image";
import type { Metadata } from "next";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { WelcomeConciergeView } from "@/components/WelcomeConciergeView";
import {
  WELCOME_UI_COPY,
  parseWelcomeParams,
} from "@/lib/userConcierge";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const parsed = parseWelcomeParams(sp);
  const ui = WELCOME_UI_COPY[parsed.lang];
  const baseTitle =
    parsed.door === "trust"
      ? ui.heroTitleTrust
      : parsed.door === "tandabill"
        ? ui.heroTitleBill
        : ui.heroTitleBoth;
  const title = parsed.who
    ? `@${parsed.who} · ${baseTitle}`
    : `${baseTitle} · TandaBill`;
  const ogParams = new URLSearchParams({
    door: parsed.door,
    lang: parsed.lang,
  });
  if (parsed.who) ogParams.set("who", `@${parsed.who}`);
  const ogUrl = `/api/og/welcome?${ogParams.toString()}`;

  return {
    title,
    description: ui.heroSubtitle,
    openGraph: {
      title,
      description: ui.heroSubtitle,
      images: [{ url: ogUrl, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: ui.heroSubtitle,
      images: [ogUrl],
    },
  };
}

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

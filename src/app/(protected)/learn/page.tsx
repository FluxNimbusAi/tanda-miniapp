import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { LearnHub } from '@/components/LearnHub';
import {
  normalizeConciergeLocale,
  parseWelcomeParams,
} from "@/lib/userConcierge";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Learn · TandaBill",
  description:
    "Learn the TandaBill way — a 30-second split sandbox, the four-pillar product guide, and the 72h self-rescue FAQ. No wallet needed.",
  openGraph: {
    title: "Learn · TandaBill",
    description:
      "Learn the TandaBill way — a 30-second split sandbox, the four-pillar product guide, and the 72h self-rescue FAQ. No wallet needed.",
    url: "https://app.tandabill.world/learn",
  },
};

// U6-E (owner crown-jewel directive 2026-12-14): /learn is the clean
// app-native Learn hub — CYOA + 30s split sandbox, 4-pillar guide,
// FAQ + multilingual circle guides. The old /try bloat (duplicate headers,
// debug stepper, fee copy, feedback forms) is NOT mounted here. /try and
// /welcome still 308 to /learn carrying door / who / lang / persona params.
export const dynamic = "force-dynamic";

export default async function LearnPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (searchParams ? await searchParams : {}) ?? {};
  // 308 continuity: /try & /welcome land here with door/who/lang/persona;
  // map persona -> initialRole and door/pillar -> initialPillar while
  // keeping LearnHub compact and clean.
  const welcome = parseWelcomeParams(sp);
  const rawLang = Array.isArray(sp.lang) ? undefined : sp.lang;
  const lang = normalizeConciergeLocale(rawLang);
  const rawPersona = (Array.isArray(sp.persona) ? undefined : sp.persona)
    ?.trim()
    .toLowerCase();
  const initialRole =
    rawPersona === "venture" || rawPersona === "freelance"
      ? "freelance"
      : rawPersona === "agent"
        ? "agent"
        : "friends";
  const rawPillar = (
    Array.isArray(sp.pillar)
      ? undefined
      : sp.pillar ?? (Array.isArray(sp.door) ? undefined : sp.door) ?? welcome.door
  )
    ?.trim()
    .toLowerCase();
  const initialPillar =
    rawPillar === "trust" || rawPillar === "hbs"
      ? 1
      : rawPillar === "save"
        ? 2
        : rawPillar === "tanda" || rawPillar === "rewards"
          ? 3
          : 0;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Learn"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} data-testid="navbar-brand-mark" />
          }
          endAdornment={<HeaderAccountPill />}
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-learn">
        <LearnHub
          lang={lang}
          initialLocale={lang}
          initialRole={initialRole}
          initialPillar={initialPillar}
        />
      </Page.Main>
    </Page>
  );
}

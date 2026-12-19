import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { LearnHub } from '@/components/LearnHub';
import { TryDinnerTableHero } from "@/components/try/TryDinnerTableHero";
import {
  normalizeConciergeLocale,
  parseWelcomeParams,
} from "@/lib/userConcierge";
import type { Metadata } from "next";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";

// U1 (owner decree t_9d121152, 2026-12-16): page-level JSON-LD for /learn
// self-discovery — WebApplication + HowTo + FAQPage. Invisible-Chain-clean:
// 0 INVISIBLE_CHAIN_RX tokens, 0 internal state. Mirrors layout.tsx pattern.
const LEARN_JSONLD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      name: "TandaBill Learn",
      url: "https://app.tandabill.world/learn",
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      description:
        "Learn the TandaBill way: a 30-second zero-wallet split sandbox, the four-pillar product guide, and the 72h self-rescue FAQ on World Chain Mainnet.",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@type": "HowTo",
      name: "How to rehearse splitting a group bill in 30 seconds",
      totalTime: "PT30S",
      step: [
        {
          "@type": "HowToStep",
          position: 1,
          name: "Open the Learn hub",
          text: "Visit https://app.tandabill.world/learn: no wallet connection needed.",
        },
        {
          "@type": "HowToStep",
          position: 2,
          name: "Pick a scenario",
          text: "Choose a preset: friends dinner, freelance invoice, or circle rotation.",
        },
        {
          "@type": "HowToStep",
          position: 3,
          name: "Rehearse the split",
          text: "Watch one-tap claims settle the bill and see how the 72h automatic refund protects unexecuted escrows.",
        },
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "Do I need a wallet to try TandaBill?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "No. The Learn hub runs a full 30-second split sandbox with zero wallet connection.",
          },
        },
        {
          "@type": "Question",
          name: "What does TandaBill charge?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "The consumer escrow fee is $0.00, settling in USDC and WLD on World Chain Mainnet.",
          },
        },
        {
          "@type": "Question",
          name: "What happens if a bill is never claimed?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Unexecuted escrows auto-unlock full permissionless refunds after 72 hours.",
          },
        },
      ],
    },
  ],
};

export const metadata: Metadata = {
  title: ROUTE_TITLES.learn,
  description:
    "Learn the TandaBill way: a 30-second split sandbox, the four-pillar product guide, and the 72h self-rescue FAQ. No wallet needed.",
  openGraph: {
    title: ROUTE_TITLES.learn,
    description:
      "Learn the TandaBill way: a 30-second split sandbox, the four-pillar product guide, and the 72h self-rescue FAQ. No wallet needed.",
    url: "https://app.tandabill.world/learn",
  },
  alternates: {
    canonical: "https://app.tandabill.world/learn",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.learn,
    description: "Learn the TandaBill way: a 30-second split sandbox, the four-pillar product guide, and the 72h self-rescue FAQ. No wallet needed.",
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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(LEARN_JSONLD) }}
      />
      <Page.Header className="p-0">
        <TopBar title="Learn" className="max-phone:gap-3!"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} data-testid="navbar-brand-mark" />
          }
          endAdornment={
            <div className="flex min-w-0 max-w-full items-center gap-1 sm:gap-1.5">
              <HeaderAccountPill hideUsername={false} />
              <UnifiedAuthDock variant="topbar" redirectPath="/learn" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-3 mb-20 px-4 pt-2 min-[640px]:gap-4 min-[640px]:px-6 min-[640px]:pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-learn">
        <div>
          <p
            data-testid="learn-chain-badge"
            className="text-[11px] font-medium text-[#F7931A]"
          >
            World Chain · 480
          </p>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-foreground">
            Learn &amp; Simulate
          </h1>
        </div>
        <TryDinnerTableHero
          isAgentPersona={initialRole === "agent"}
          practiceHref="/create?preset=micro&amount=0.01"
        />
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

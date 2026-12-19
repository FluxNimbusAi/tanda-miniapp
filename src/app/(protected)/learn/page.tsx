import { TryDinnerTableHero } from "@/components/try/TryDinnerTableHero";
import {
  AppTabShell,
  InstrumentCard,
  PrimaryButton,
  V3CompanionPill,
} from "@/components/v3/V3Primitives";
import { CONFIG } from "@/lib/config";
import type { Metadata } from "next";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";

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
        "Practice a $30 split risk-free with 3 core escrow rules on World Chain.",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
  ],
};

export const metadata: Metadata = {
  title: ROUTE_TITLES.learn,
  description:
    "Test a split before using real funds: 3-beat practice table and 3 core escrow rules on World Chain.",
  openGraph: {
    title: ROUTE_TITLES.learn,
    description:
      "Test a split before using real funds: 3-beat practice table and 3 core escrow rules.",
    url: "https://app.tandabill.world/learn",
  },
  alternates: {
    canonical: "https://app.tandabill.world/learn",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.learn,
    description:
      "Test a split before using real funds: 3-beat practice table and 3 core escrow rules.",
  },
};

export const dynamic = "force-dynamic";

export default async function LearnPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const rawPersona = (Array.isArray(sp.persona) ? undefined : sp.persona)
    ?.trim()
    .toLowerCase();
  const isAgentPersona = rawPersona === "agent";

  return (
    <AppTabShell
      title="Practice"
      subtitle="Test a split before using real funds"
      mainTestId="tab-learn"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(LEARN_JSONLD) }}
      />

      <TryDinnerTableHero isAgentPersona={isAgentPersona} />

      <InstrumentCard testId="learn-core-guarantees" ariaLabel="Three core escrow rules">
        <ul className="divide-y divide-white/[0.06]">
          <li className="flex items-center gap-3 pb-3">
            <span className="w-5 shrink-0 text-[12px] font-semibold tabular-nums text-[#38BDF8]">01</span>
            <span className="text-[14px] text-[#F5F7FA]">
              TandaHBS screens risky wallets first
            </span>
          </li>
          <li className="flex items-center gap-3 py-3">
            <span className="w-5 shrink-0 text-[12px] font-semibold tabular-nums text-[#38BDF8]">02</span>
            <span className="text-[14px] text-[#F5F7FA]">
              Smart contract holds funds, never Tanda
            </span>
          </li>
          <li className="flex items-center gap-3 pt-3">
            <span className="w-5 shrink-0 text-[12px] font-semibold tabular-nums text-[#38BDF8]">03</span>
            <span className="text-[14px] text-[#F5F7FA]">
              Unfilled bills allow self-refund at 72h
            </span>
          </li>
        </ul>

        <div className="v3-divider mt-4 flex flex-wrap items-center justify-between gap-2 pt-1">
          <V3CompanionPill
            href="https://tandabill.world/whitepaper/"
            label="Read Whitepaper & TandaNomics ↗"
            testId="learn-companion-pill"
          />
          <a
            href={CONFIG.faqUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="v3-companion-link"
          >
            Help &amp; FAQ ↗
          </a>
        </div>
      </InstrumentCard>

      <PrimaryButton href="/create" testId="learn-start-real-split">
        Start a Real Split
      </PrimaryButton>
    </AppTabShell>
  );
}

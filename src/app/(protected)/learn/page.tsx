import Link from "next/link";
import { Page } from "@/components/PageLayout";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { TryDinnerTableHero } from "@/components/try/TryDinnerTableHero";
import { V3CompanionPill, V3Overline, V3TopBar } from "@/components/v3/V3Primitives";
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
        "Learn the TandaBill way: a 60-second zero-wallet practice table and 3 core escrow guarantees on World Chain Mainnet.",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
  ],
};

export const metadata: Metadata = {
  title: ROUTE_TITLES.learn,
  description:
    "Learn the TandaBill way: a 60-second practice split table and the 3 core World Chain escrow guarantees. No wallet needed.",
  openGraph: {
    title: ROUTE_TITLES.learn,
    description:
      "Learn the TandaBill way: a 60-second practice split table and the 3 core escrow guarantees.",
    url: "https://app.tandabill.world/learn",
  },
  alternates: {
    canonical: "https://app.tandabill.world/learn",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.learn,
    description:
      "Learn the TandaBill way: a 60-second practice split table and the 3 core escrow guarantees.",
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
    <Page>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(LEARN_JSONLD) }}
      />
      <Page.Header className="p-0">
        <V3TopBar
          title="Learn"
          subtitle="60-Second Practice Table"
          endAdornment={
            <>
              <HeaderAccountPill hideUsername={false} />
              <UnifiedAuthDock variant="topbar" redirectPath="/learn" compact />
            </>
          }
        />
      </Page.Header>
      <Page.Main className="overscroll-none">
        <div className="flex w-full flex-col pb-4" data-testid="tab-learn">
          <V3Overline first>Practice Table · 60-Second Sandbox</V3Overline>
          <TryDinnerTableHero isAgentPersona={isAgentPersona} />

          <V3Overline>3 Core Guarantees · World Chain 480</V3Overline>
          <section
            data-testid="learn-core-guarantees"
            aria-label="3 Core Guarantees"
            className="tb-v3-card"
          >
            <ul className="divide-y divide-white/[0.06]">
              <li className="flex items-center gap-3 py-3 first:pt-0">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#38BDF8]" aria-hidden="true" />
                <span className="text-[14px] font-medium text-[#F8FAFC]">
                  TandaHBS Counterparty Protection
                </span>
              </li>
              <li className="flex items-center gap-3 py-3">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" aria-hidden="true" />
                <span className="text-[14px] font-medium text-[#F8FAFC]">
                  $0.00 Non-Custodial Escrow
                </span>
              </li>
              <li className="flex items-center gap-3 py-3 last:pb-0">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" aria-hidden="true" />
                <span className="text-[14px] font-medium text-[#F8FAFC]">
                  72h Unpausable Self-Rescue
                </span>
              </li>
            </ul>

            <div className="tb-v3-divider mt-4 pt-4">
              <Link
                href="/create"
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-white/[0.06] px-5 text-sm font-semibold text-[#38BDF8] transition hover:bg-white/[0.10]"
              >
                Open TandaBill New Tab →
              </Link>
            </div>

            <div
              data-testid="learn-legal-links"
              className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[12px] text-[#8B95A8]"
            >
              <a
                href={CONFIG.faqUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center hover:text-[#38BDF8]"
              >
                Security &amp; Technical FAQ
              </a>
              <Link
                href="/privacy"
                data-testid="learn-privacy-link"
                className="inline-flex min-h-[44px] items-center hover:text-[#F8FAFC]"
              >
                Privacy
              </Link>
              <Link
                href="/terms"
                data-testid="learn-terms-link"
                className="inline-flex min-h-[44px] items-center hover:text-[#F8FAFC]"
              >
                Terms
              </Link>
            </div>
          </section>

          <V3CompanionPill
            href="https://tandabill.world/whitepaper/"
            label="TandaNomics v3.1 & Whitepaper on tandabill.world ↗"
            testId="learn-companion-pill"
          />
        </div>
      </Page.Main>
    </Page>
  );
}

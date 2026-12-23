import { V3LearnCatchAll } from "@/components/LearnHub/V3LearnCatchAll";
import { AppTabShell } from "@/components/v3/V3Primitives";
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
        "Practice a $30 split with sample balances, explore the 3 Tanda pillars, review Community River mechanics, and read FAQ answers.",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
  ],
};

export const metadata: Metadata = {
  title: ROUTE_TITLES.learn,
  description:
    "Practice a split before using real funds, explore TandaHBS, TandaBill, TandaSave, Community River, and FAQ.",
  openGraph: {
    title: ROUTE_TITLES.learn,
    description:
      "Practice a split before using real funds, explore the 3 pillars, Community River, and FAQ.",
    url: "https://app.tandabill.world/learn",
  },
  alternates: {
    canonical: "https://app.tandabill.world/learn",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.learn,
    description:
      "Practice a split before using real funds, explore the 3 pillars, Community River, and FAQ.",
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
      title="Learn"
      subtitle="Practice, 3 pillars, Community River, and FAQ"
      mainTestId="tab-learn"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(LEARN_JSONLD) }}
      />

      {/* Keeps <TryDinnerTableHero mounted inside V3LearnCatchAll Practice mode at y=88px */}
      <V3LearnCatchAll
        isAgentPersona={isAgentPersona}
        faqUrl={CONFIG.faqUrl}
      />

      <nav
        aria-label="Learn support"
        className="mt-1 flex items-center justify-center gap-2 text-[12px] leading-[16px] text-[#94A3B8]"
      >
        <a
          href="mailto:tandabill-support@agentmail.to?subject=%5BRESCUE-72H%5D%20TandaBill%20Help"
          data-testid="learn-ssr-help-rescue-link"
          className="hover:text-[#F1F5F9] hover:underline"
        >
          Help &amp; 72h Rescue
        </a>
      </nav>
    </AppTabShell>
  );
}

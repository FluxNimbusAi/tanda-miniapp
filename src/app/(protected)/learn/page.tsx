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
        "Practice a $30 split risk-free, explore the 3 Tanda pillars, review $TANDA mechanics, and read FAQ answers.",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
  ],
};

export const metadata: Metadata = {
  title: ROUTE_TITLES.learn,
  description:
    "Practice a split before using real funds, explore TandaHBS, TandaBill, TandaSave, $TANDA, and FAQ.",
  openGraph: {
    title: ROUTE_TITLES.learn,
    description:
      "Practice a split before using real funds, explore the 3 pillars, $TANDA, and FAQ.",
    url: "https://app.tandabill.world/learn",
  },
  alternates: {
    canonical: "https://app.tandabill.world/learn",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.learn,
    description:
      "Practice a split before using real funds, explore the 3 pillars, $TANDA, and FAQ.",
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
      subtitle="Practice, 3 pillars, $TANDA, and FAQ"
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
    </AppTabShell>
  );
}

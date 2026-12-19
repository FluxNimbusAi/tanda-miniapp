import Link from "next/link";
import type { Metadata } from "next";
import { Page } from "@/components/PageLayout";
import { LiveStanding } from "./LiveStanding";
import { AddressVerifiedBadge } from "@/components/AddressVerifiedBadge";
import { BottomStrip } from "@/components/BottomStrip";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { V3CompanionPill, V3Overline, V3TopBar } from "@/components/v3/V3Primitives";

// SHIP #402 (owner directive): public, shareable /trust/[wallet] Bureau Card,
// the viral deep-link twin of the protected Trust Scanner. Indexable OG metadata
// + native CTA; no off-domain bounce, no invented scores (live scan lives on /).
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ wallet: string }>;
}): Promise<Metadata> {
  const { wallet } = await params;
  const decoded = decodeURIComponent(wallet);
  const label = decoded.length > 42 ? decoded.slice(0, 42) + "…" : decoded;
  return {
    title: ROUTE_TITLES.trust,
    description:
      "Shareable trust Bureau Card: 6-chain TandaHBS Wallet Trust Score mechanics, escrow protection, and the TandaBill pillar story. Run the live scan on app.tandabill.world.",
    openGraph: {
      title: `TandaBureau · ${label}`,
      description:
        "6-chain trust mechanics + non-custodial USDC/WLD escrow. Start a protected split.",
      url: `https://app.tandabill.world/trust/${encodeURIComponent(decoded)}`,
      images: [
        {
          url: `https://app.tandabill.world/api/og?wallet=${encodeURIComponent(decoded)}`,
          width: 1200,
          height: 630,
          alt: `TandaBureau trust card for ${label}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `TandaBureau · ${label}`,
    },
    // G1-F (decree t_9d121222): Farcaster / Base Mini App embed metadata.
    other: {
      "fc:miniapp": JSON.stringify({
        version: "1",
        imageUrl: "https://app.tandabill.world/brand/og-banner-1824x912.png",
        button: {
          title: "Scan Wallet ($0)",
          action: {
            type: "launch_miniapp",
            name: "TandaBill",
            url: "https://app.tandabill.world",
            splashImageUrl: "https://app.tandabill.world/brand/splash-512.png",
            splashBackgroundColor: "#0B0D12",
          },
        },
      }),
    },
  };
}

export default async function TrustBureauPage({
  params,
}: {
  params: Promise<{ wallet: string }>;
}) {
  const { wallet } = await params;
  const decoded = decodeURIComponent(wallet);
  return (
    <Page>
      <Page.Header className="p-0">
        <V3TopBar
          title="Standing"
          subtitle="TandaShield Bureau Card"
          endAdornment={
            <>
              <HeaderAccountPill hideUsername={false} />
              <UnifiedAuthDock
                variant="topbar"
                redirectPath={`/trust/${encodeURIComponent(decoded)}`}
                compact
              />
            </>
          }
        />
      </Page.Header>
      <Page.Main className="flex w-full flex-col items-start gap-4 mb-24 overscroll-none">
        <V3Overline first>TandaShield Passport · Live Standing</V3Overline>
        <p
          className="shrink-0 max-w-full break-all rounded-xl border border-white/[0.07] bg-[#0D1526] px-3 py-2 text-xs leading-relaxed text-[#F8FAFC]"
          data-testid="trust-bureau-subject"
        >
          Subject: <span className="font-mono break-all text-[#38BDF8]">{decoded}</span>
        </p>
        <div className="w-full shrink-0 pt-1">
          <LiveStanding wallet={decoded} />
        </div>
        {/* WAVE V1-B (slice 3-2): passive AddressBook human-standing badge (fail-open). */}
        <div className="w-full shrink-0">
          <AddressVerifiedBadge wallet={decoded} />
        </div>
        <Link
          href="/"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] px-4 text-xs font-semibold text-[#F8FAFC] hover:border-[#38BDF8]"
        >
          Open TandaHBS Crown Home →
        </Link>
        <div className="w-full">
          <V3CompanionPill
            href={`https://tandabill.world/trust/?q=${encodeURIComponent(decoded)}`}
            label="Full 8-Axis Radar & Embeds on tandabill.world/trust ↗"
            testId="trust-companion-pill"
          />
        </div>
      </Page.Main>
      <BottomStrip />
    </Page>
  );
}

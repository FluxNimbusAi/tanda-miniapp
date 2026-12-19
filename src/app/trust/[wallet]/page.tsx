import Link from "next/link";
import type { Metadata } from "next";
import Image from "next/image";
import { Page } from "@/components/PageLayout";
import { LiveStanding } from "./LiveStanding";
import { AddressVerifiedBadge } from "@/components/AddressVerifiedBadge";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { BottomStrip } from "@/components/BottomStrip";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";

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
        <TopBar
          title="TandaBureau"
          className="max-phone:gap-4!"
          startAdornment={
            <Image
              src="/brand/navbar-mark.png"
              alt="TandaBill brand mark"
              width={40}
              height={40}
              unoptimized
              className="object-contain"
              data-testid="navbar-brand-mark"
            />
          }
          endAdornment={
            <div className="flex min-w-0 max-w-full items-center gap-1 sm:gap-1.5">
              <HeaderAccountPill hideUsername={false} />
              <UnifiedAuthDock
                variant="topbar"
                redirectPath={`/trust/${encodeURIComponent(decoded)}`}
                compact
              />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex w-full flex-col items-start gap-4 mb-24 overscroll-none">
        <h1 className="shrink-0 text-xl font-bold text-foreground">TandaBureau Card</h1>
        <p
          className="shrink-0 max-w-full break-all rounded-lg border border-slate-800/80 bg-slate-900/75 px-3 py-2 text-xs leading-relaxed text-slate-300"
          data-testid="trust-bureau-subject"
        >
          Subject: <span className="font-mono break-all">{decoded}</span>
        </p>
        <p className="shrink-0 text-xs leading-relaxed opacity-70">
          Bureau Cards carry mechanics and share metadata: the standing below
          is fetched live per visit; it is never cached or invented.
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
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold text-foreground hover:border-sky-500"
        >
          Run the live 6-chain scan →
        </Link>
      </Page.Main>
      <BottomStrip />
    </Page>
  );
}

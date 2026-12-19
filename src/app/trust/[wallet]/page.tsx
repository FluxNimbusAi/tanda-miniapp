import Link from "next/link";
import type { Metadata } from "next";
import { LiveStanding } from "./LiveStanding";
import { AddressVerifiedBadge } from "@/components/AddressVerifiedBadge";
import { AppTabShell, InstrumentCard, V3CompanionPill } from "@/components/v3/V3Primitives";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ wallet: string }>;
}): Promise<Metadata> {
  const { wallet } = await params;
  const decoded = decodeURIComponent(wallet);
  const label = decoded.length > 42 ? `${decoded.slice(0, 42)}...` : decoded;
  return {
    title: ROUTE_TITLES.trust,
    description:
      "Shareable trust pass with 6-chain verification and non-custodial escrow standing on World Chain.",
    openGraph: {
      title: `TandaBureau · ${label}`,
      description:
        "6-chain trust standing and non-custodial USDC/WLD escrow.",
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
            splashBackgroundColor: "#070A10",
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
    <AppTabShell
      title="Standing"
      subtitle="Verified wallet trust pass"
      withBottomNav
    >
      <InstrumentCard testId="trust-bureau-card" ariaLabel="Wallet standing summary">
        <p
          className="v3-well shrink-0 max-w-full break-all px-3 py-2 text-[12px] leading-relaxed text-[#F5F7FA]"
          data-testid="trust-bureau-subject"
        >
          Subject: <span className="font-mono break-all text-[#38BDF8]">{decoded}</span>
        </p>
        <div className="mt-3 w-full shrink-0">
          <LiveStanding wallet={decoded} />
        </div>
        <div className="mt-3 w-full shrink-0">
          <AddressVerifiedBadge wallet={decoded} />
        </div>
        <div className="v3-divider mt-4 flex flex-wrap items-center justify-between gap-2 pt-2">
          <Link href="/" className="text-[12px] font-semibold text-[#38BDF8]">
            ← Back to Tanda Home
          </Link>
          <V3CompanionPill
            href={`https://tandabill.world/trust/?q=${encodeURIComponent(decoded)}`}
            label="Details on tandabill.world ↗"
            testId="trust-companion-pill"
          />
        </div>
      </InstrumentCard>
    </AppTabShell>
  );
}

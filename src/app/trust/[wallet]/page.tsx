import type { Metadata } from "next";
import { V3TrustShieldPass } from "./V3TrustShieldPass";
import { AppTabShell } from "@/components/v3/V3Primitives";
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
        imageUrl: `https://app.tandabill.world/api/og?wallet=${encodeURIComponent(decoded)}`,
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
  searchParams,
}: {
  params: Promise<{ wallet: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { wallet } = await params;
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const rawPersona = (Array.isArray(sp.persona) ? undefined : sp.persona)
    ?.trim()
    .toLowerCase();
  const isAgentPersona = rawPersona === "agent";
  const decoded = decodeURIComponent(wallet);

  return (
    <AppTabShell
      title="Standing"
      subtitle="Verified wallet trust pass"
      mainTestId="tab-trust-pass"
      withBottomNav
    >
      <V3TrustShieldPass
        wallet={decoded}
        isAgentPersona={isAgentPersona}
        subjectSlot={
          <p
            className="mt-0.5 shrink-0 max-w-full break-all text-[12px] leading-relaxed text-[#94A0B8]"
            data-testid="trust-bureau-subject"
          >
            Subject: <span className="font-mono break-all text-[#38BDF8]">{decoded}</span>
          </p>
        }
      />
    </AppTabShell>
  );
}

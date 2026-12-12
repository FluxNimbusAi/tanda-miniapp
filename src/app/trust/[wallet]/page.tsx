import Link from "next/link";
import type { Metadata } from "next";

// SHIP #402 (owner directive): public, shareable /trust/[wallet] Bureau Card —
// the viral deep-link twin of the protected Trust Scanner. Indexable OG metadata
// + native CTA; no off-domain bounce, no invented scores (live scan lives on /).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ wallet: string }>;
}): Promise<Metadata> {
  const { wallet } = await params;
  const decoded = decodeURIComponent(wallet);
  const label = decoded.length > 42 ? decoded.slice(0, 42) + "…" : decoded;
  return {
    title: `TandaBureau — ${label} · TandaBill`,
    description:
      "Shareable trust Bureau Card: 6-chain TandaHBS Wallet Trust Score mechanics, escrow protection, and the TandaBill pillar story. Run the live scan on app.tandabill.world.",
    openGraph: {
      title: `TandaBureau — ${label}`,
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
      title: `TandaBureau — ${label}`,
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
    <main className="mx-auto flex min-h-[70vh] max-w-2xl flex-col gap-4 px-6 py-10">
      <h1 className="text-xl font-bold text-foreground">TandaBureau Card</h1>
      <p className="text-sm text-slate-300" data-testid="trust-bureau-subject">
        Subject: <span className="font-mono break-all">{decoded}</span>
      </p>
      <p className="text-xs opacity-70">
        Bureau Cards carry mechanics and share metadata — live scores render only from the
        6-chain scan on the home Trust Scanner, never cached or invented.
      </p>
      <Link
        href="/"
        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface-2 px-4 text-xs font-semibold text-foreground hover:border-sky-500"
      >
        Run the live 6-chain scan →
      </Link>
      <Link
        href={`/create?to=${encodeURIComponent(decoded)}`}
        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-sky-500/50 bg-sky-500/15 px-4 text-xs font-semibold text-sky-300"
        data-testid="trust-bureau-cta"
      >
        Start a Protected Split -&gt;
      </Link>
    </main>
  );
}
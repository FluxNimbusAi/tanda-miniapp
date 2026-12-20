import { auth } from '@/auth';
import ClientProviders from '@/providers';
import '@worldcoin/mini-apps-ui-kit-react/styles.css';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { TrackOpen } from "@/components/TrackOpen";
import { KeyboardInsetWatcher } from "@/components/KeyboardInsetWatcher";
import ColdLoadGateWatchdog from "@/components/ColdLoadGateWatchdog";
import { RouteTitleSync } from "@/components/RouteTitleSync";

// PERF-WAVE (Lighthouse mobile 69 → ≥90): Google Fonts was a render-blocking
// network waterfall (FCP 3.1s). Self-hosted next/font/local: zero network fetch,
// variable woff2 baked at build time, pinned with sha256 in the proof trail.
// 15.5.29 contract verified on disk: next/font/local is default-export only.
const geistSans = localFont({
  src: '../fonts/Geist-Variable.woff2',
  variable: '--font-geist-sans',
  weight: '100 900',
  display: 'swap',
});

const geistMono = localFont({
  src: '../fonts/GeistMono-Variable.woff2',
  variable: '--font-geist-mono',
  weight: '100 900',
  display: 'swap',
});

// PERF-PASS 2026-11-28 (brief dayshift_PERF-PASS_20261128_1115): the PWA manifest
// was the top finding: a cold-discovery hop on the network dependency tree
// (audit scored 0). Preload must target exactly the metadata URL; wrong `as`
// double-fetches, so URL and attributes are pinned in perfPassManifest.golden.test.ts.
// FIX-TICK 2026-11-28: const MUST precede metadata, since `const` is block-scoped,
// declaring it below caused TS2448/TS2454 (CI red on PR #90).
const MANIFEST_URL = '/manifest.webmanifest';

export const metadata: Metadata = {
  title: 'TandaBill · Split Bills in Escrow on World Chain',
  description:
    'Settled by contract, not trust: every seat is a World ID, every payout a pull-claim on-chain receipt. Group bills run the same escrow law: USDC from day one, zero fees, no custody.',
  openGraph: {
    title: 'TandaBill: escrowed settlement between verified humans',
    description:
      'Every seat is a World ID. Every payout is an on-chain pull-claim. USDC escrow from day one.',
    url: 'https://app.tandabill.world/',
    siteName: 'TandaBill',
    type: 'website',
    images: [{ url: '/brand/og-banner-1824x912.png', width: 1824, height: 912, alt: 'TandaBill: split bills in escrow on World Chain' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TandaBill',
    description: 'Escrowed settlement between verified humans.',
    images: [{ url: '/brand/og-banner-1824x912.png', width: 1824, height: 912, alt: 'TandaBill: split bills in escrow on World Chain' }],
  },
  // BATON-B (brand integration, chainB): canonical brand assets from the owner
  // source set live under /public/brand. Receipts pinned in proofs/batonB-brand.sha256.
  icons: { icon: '/brand/favicon-32.png', apple: '/brand/apple-touch-icon.png' },
  manifest: MANIFEST_URL,
  // G1-F (decree t_9d121222): Farcaster / Base Mini App embed metadata. Cold
  // web + World App renders bundle 0 KiB of the SDK: it is dynamically
  // imported only inside a Farcaster iframe host (src/providers/index.tsx).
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
  alternates: { canonical: 'https://app.tandabill.world/' },
};

// M-1 fix-forward (Gate-B 54/60, Harley 12-15): viewportFit cover + inset
// publisher mount at the ROOT shell so public routes publish --vv-bottom-offset.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

const APP_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: 'FluxNimbusAi',
      url: 'https://fluxnimbusai.com/',
      email: 'tandabill-support@agentmail.to',
      sameAs: ['https://github.com/FluxNimbusAi', 'https://github.com/FluxNimbusAi/tanda', 'https://tandabill.world/'],
    },
    {
      '@type': 'WebApplication',
      name: 'TandaBill',
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web, World App',
      url: 'https://app.tandabill.world/',
      description:
        'Non-custodial World Chain Mainnet (480) group bill splitting and cultural savings circles. USDC and WLD only, $0.00 protocol fee, per-seat claims, and a permissionless 72-hour self-rescue refund.',
      offers: { '@type': 'Offer', price: '0.00', priceCurrency: 'USDC' },
      publisher: { '@type': 'Organization', name: 'FluxNimbusAi' },
    },
  ],
};

// SSR-SHELL (V5 audit card 1, white-screen kill): an unbounded `await auth()`
// in the root layout blocks time-to-first-byte for EVERY lane: inside World
// App on a mid-range phone the served body was title-only until the IdP
// returned. Session is an enhancement, not a gate: race it against a 1.5s
// budget and fall through with null (ClientProviders already types
// session: Session | null: signed-out is a supported state, blank is not).
const SESSION_BUDGET_MS = 1500;

async function sessionWithBudget() {
  try {
    return await Promise.race([
      auth(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), SESSION_BUDGET_MS)),
    ]);
  } catch {
    return null;
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await sessionWithBudget();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <link rel="preload" href={MANIFEST_URL} as="fetch" crossOrigin="anonymous" />
        <link rel="alternate" type="text/markdown" href="/llms.txt" title="TandaBill Mini-App Agent Reference" />
        <link rel="service-desc" href="/openapi.json" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(APP_JSON_LD) }}
        />
      </head>

      <body suppressHydrationWarning>
        <TrackOpen />
        <RouteTitleSync />
        {/* M-1 fix-forward (Gate-B 54/60): inset publisher mounts at the ROOT
            shell: BottomStrip renders on public routes too (/, /privacy, /terms,
            /trust/[wallet]), so --vv-bottom-offset must publish everywhere. */}
        <KeyboardInsetWatcher />
        {/* P0-A COLD-LOAD GATE FIX: root-layout watchdog arms the 10s named exit
            because the route fallback effect never arms on streaming initial load. */}
        <ColdLoadGateWatchdog />
        <ClientProviders session={session}>
          <div
            data-testid="persistent-obsidian-shell"
            className="min-h-[100dvh] w-full bg-[#070A10] text-[#F1F5F9]"
          >
            {children}
          </div>
        </ClientProviders>
      </body>
    </html>
  );
}

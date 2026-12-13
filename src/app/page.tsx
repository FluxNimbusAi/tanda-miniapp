import Image from "next/image";
import Link from "next/link";
import { auth } from "@/auth";
import { loadSnapshot } from "@/lib/snapshot";
import { billsForPayee, settlementRows } from "@/lib/snapshot-view";
import { newestFirst } from "@/lib/feedSelector";
import { Page } from "@/components/PageLayout";
import { HomeLive } from "@/components/HomeLive";
import { HomeProofBar } from "@/components/HomeLive/proofBar";
import { HomeHero } from "@/components/Home/Hero";
import { PillarStrip } from "@/components/Home/PillarStrip";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { HowItWorks } from "@/components/Home/HowItWorks";
import { BottomStrip } from "@/components/BottomStrip";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";

// UX-TRUST P0 (owner brief 2026-12-03) — ONE canonical Home. History: root
// "/" rendered the ModeGate tri-state (splash / WA hero / browser hero) while
// "/home" rendered a SECOND stack (sign-in pill + clipped wallet capsule +
// dev console), and auth redirects ping-ponged between them: the owner phone
// saw two different homepages on different load paths. Both are gone. "/" IS
// the Home for every visitor and every auth state (M2 unified-home law,
// final form); "/home" and "/guide" redirect here. The wallet capsule never
// mounts anywhere (§1.1). Two tiers (§3): viewport 1 = header + hero + live
// proof + scroll cue; viewport 2 = #how-it-works, ~1.5-2 viewports, tight.
export default async function Home({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth().catch(() => null);
  const user = session?.user as { username?: string; walletAddress?: string } | undefined;
  const greeting = user?.username ?? null;
  // Wave U1 (#415, Card T2): /?scan=<wallet|@handle> deep link — external
  // scanners and Bureau Cards hand a subject straight to the Trust Scanner.
  // Missing/invalid tokens fall through to the default showcase wallet.
  const sp = (await searchParams) ?? {};
  const rawScan = typeof sp.scan === "string" ? sp.scan : "";
  const scanTarget = rawScan.length > 0 ? rawScan : null;
  // P1 mainnet-integrity lane: every read below rides the CHAIN-GUARDED
  // snapshot (lib/snapshot.loadSnapshot returns null when the walker branch
  // data was built for a different chain), so a stale rehearsal snapshot can
  // never paint a dollar or a bill link on this profile.
  const snap = await loadSnapshot().catch(() => null);
  const openBills =
    greeting && snap
      ? billsForPayee(snap, (user?.walletAddress ?? "").toLowerCase()).length
      : 0;
  // Hero secondary CTA: strictly Mainnet-profile proof. Newest settled bill on
  // THIS chain when real data exists, else the honest guarded /proofs ledger.
  const settledTop = snap
    ? (newestFirst(settlementRows(snap))[0] as { bill_id?: string } | undefined)
    : undefined;
  const liveBillHref = settledTop?.bill_id ? `/bills/${settledTop.bill_id}` : "/proofs";

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Home"
          // BATON-C-12 relief law (unchanged): <420px swaps the vendor row
          // geometry; the capsule it once paired with is dead (§1.1).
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
          endAdornment={null /* M5.5 safe zone (owner 12-02): World App native corner controls own the upper-right; identity surfaces in-page */}
        />
      </Page.Header>
      <Page.Main className="flex w-full max-w-md flex-col items-center justify-start gap-3 mb-24 px-4 overscroll-none">
        {greeting && (
          <p data-testid="home-greeting" className="w-full text-sm font-medium text-slate-300">@{greeting} ✓</p>
        )}
        <HomeLive />
        <HomeHero signedIn={!!session} liveBillHref={liveBillHref} />
        {/* Founding-CTO leap: all four pillars visible signed-out above the fold. */}
        <PillarStrip />
        {openBills === 0 && <HomeProofBar />}
        {/* §3 guided section doors: anchors viewport 1 to the three guided
            sections WITHOUT being a hero button, clear of BottomStrip. */}
        <nav
          aria-label="Guided home sections"
          data-testid="home-guided-doors"
          className="grid w-full grid-cols-2 gap-2"
        >
          <a
            href="#wallet-trust-showcase"
            data-testid="home-trust-cue"
            className="inline-flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border border-sky-500/25 bg-surface px-1.5 py-1.5 text-center hover:border-sky-400"
          >
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-sky-300/80">Step 2</span>
            <span className="text-[11px] font-semibold leading-tight text-sky-300">Trust Scan{"\u00A0"}↓</span>
          </a>
          <a
            href="#how-it-works"
            data-testid="home-scroll-cue"
            className="inline-flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line bg-surface px-1.5 py-1.5 text-center hover:border-sky-400/50"
          >
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">Step 3</span>
            <span className="text-[11px] font-semibold leading-tight text-slate-200">How It Works{"\u00A0"}↓</span>
          </a>
        </nav>
        {/* U3 (owner CIC GURU 2026-12-13): eager mount — no LazyMount 240px
            placeholder void. The component itself carries id + testid. */}
        <WalletTrustShowcase
          signedIn={!!session}
          walletAddress={user?.walletAddress ?? null}
          compactOnHome
          scanTarget={scanTarget}
        />
        <HowItWorks />
        {/* U3 (owner CIC GURU 2026-12-13): Explore All Tools — 2x2 grid,
            World spacing 16 (gap/p) / 24 (section) / 32 (bottom pad). */}
        <section className="w-full mt-6 pt-6 pb-8 border-t border-white/10">
          <h3 className="text-sm font-semibold text-slate-400 mb-4">Explore All Tools</h3>
          <div className="grid grid-cols-2 gap-4">
            <Link
              href="/try"
              className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-4 text-left hover:border-sky-400/50"
            >
              <span className="text-sm font-semibold text-slate-200">🎮 Tutorials &amp; Quests</span>
              <span className="text-xs text-slate-500">Practice with zero risk</span>
            </Link>
            <Link
              href="/trust"
              className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-4 text-left hover:border-sky-400/50"
            >
              <span className="text-sm font-semibold text-slate-200">🛡️ Trust Bureau</span>
              <span className="text-xs text-slate-500">Scan any wallet, free</span>
            </Link>
            <Link
              href="/circles"
              className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-4 text-left hover:border-sky-400/50"
            >
              <span className="text-sm font-semibold text-slate-200">👥 Circles</span>
              <span className="text-xs text-slate-500">Invite your people</span>
            </Link>
            <Link
              href="/proofs"
              className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-4 text-left hover:border-sky-400/50"
            >
              <span className="text-sm font-semibold text-slate-200">🧾 Proofs</span>
              <span className="text-xs text-slate-500">Verified on-chain receipts</span>
            </Link>
          </div>
        </section>
      </Page.Main>
      <BottomStrip />
    </Page>
  );
}

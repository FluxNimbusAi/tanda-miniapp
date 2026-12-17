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
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { HowItWorks } from "@/components/Home/HowItWorks";
import { BottomStrip } from "@/components/BottomStrip";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";

// UX-TRUST P0 (owner brief 2026-12-03) — ONE canonical Home. History: root
// "/" rendered the ModeGate tri-state (splash / WA hero / browser hero) while
// "/home" rendered a SECOND stack (sign-in pill + clipped wallet capsule +
// dev console), and auth redirects ping-ponged between them: the owner phone
// saw two different homepages on different load paths. Both are gone. "/" IS
// the Home for every visitor and every auth state (M2 unified-home law,
// final form); "/home" and "/guide" redirect here. The wallet capsule never
// mounts anywhere (§1.1).
// U6-A (owner 2026-12-14) — HOME exact order: (1) compact hero, (2) the
// TandaHBS scan visible on first load, (3) 4-pillar bento + Latest settled,
// (4) the How-It-Works scroll. STEP-pill guided doors and Explore All Tools
// removed (owner override). HomeLive's M5.5 status lane STAYS mounted: it
// renders null signed-out and owns the proof-bar slot when open bills exist
// (M55-7 law — restored after the U6-A rewrite briefly dropped it).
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
  // U6-C (owner 12-14, card t_9d121030): ?to=w1,w2,w3 prefills the Group
  // Check (2-8 Seats) seats of the Home Trust Scan — every seat lands in
  // the circle pre-check (/api/trust-circle) roster evaluation.
  const rawTo = typeof sp.to === "string" ? sp.to : "";
  const groupSeeds = Array.from(
    new Set(
      rawTo
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ).slice(0, 8);
  // P1 mainnet-integrity lane: every read below rides the CHAIN-GUARDED
  // snapshot (lib/snapshot.loadSnapshot returns null when the walker branch
  // data was built for a different chain), so a stale rehearsal snapshot can
  // never paint a dollar or a bill link on this profile.
  const snap = await loadSnapshot().catch(() => null);
  const openBills =
    greeting && snap
      ? billsForPayee(snap, (user?.walletAddress ?? "").toLowerCase()).length
      : 0;
  // Hero secondary CTA: Strictly Mainnet-profile proof. Newest settled bill on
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
          // BATON-C-12 relief law (owner brief): <420px swaps the vendor row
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
          // Order gm_20261215_flux_2123 (P1-F2): the HBS identity pill moves
          // into the TopBar corner (owner decree supersedes the 12-02 safe-zone
          // yield; M55-4 golden updated in lockstep). The pill self-guards:
          // renders null signed-out.
          endAdornment={
            <div className="flex items-center gap-1.5">
              <HeaderAccountPill hideUsername={Boolean(greeting)} />
              <UnifiedAuthDock variant="topbar" redirectPath="/" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex w-full max-w-md flex-col items-center justify-start gap-2.5 px-4 overscroll-none">
        {session && (
          <div className="flex w-full flex-nowrap items-center justify-between gap-2">
            {greeting && (
              <p data-testid="home-greeting" className="min-w-0 truncate text-sm font-medium text-slate-300">@{greeting} ✓</p>
            )}
          </div>
        )}
        {/* U6-A (owner 2026-12-14): hero first, then the scan visible on
            first load — no STEP pills. (HomeLive's status lane above the
            hero is the M5.5/M55-4 law: it renders null unless open bills.) */}
        {/* M5.5 status lane (M55-4): self-hides signed-out / no open bills;
            when it renders, it owns the open-bill state above the hero. */}
        <HomeLive />
        <HomeHero signedIn={!!session} liveBillHref={liveBillHref} />
        <WalletTrustShowcase
          signedIn={!!session}
          walletAddress={user?.walletAddress ?? null}
          compactOnHome
          scanTarget={scanTarget}
          groupSeeds={groupSeeds}
        />
        {openBills === 0 && <HomeProofBar />}
        {/* §3 scroll cue (M55-7): single anchor to the walkthrough — the
            STEP-pill guided-doors grid is dead (owner override 12-14). */}
        <a
          href="#how-it-works"
          data-testid="home-scroll-cue"
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-slate-200 hover:border-sky-400/50"
        >
          How It Works{"\u00A0"}↓
        </a>
        {/* U6-A block 4: Built for real life -> How escrow protects everyone
            -> Why your wallet stays safe -> The details, answered. */}
        <HowItWorks />
        {/* U6-C (owner 12-14, card t_9d121030): the bottom 2-card door row —
            Circles + Proofs ONLY. Trust Bureau and Tutorials & Quests stay
            eliminated. /circles is in-app (200, zero cross-origin);
            /create#live-proofs lands on the LiveExplorer proofs surface. */}
        <nav
          data-testid="home-door-row"
          aria-label="Explore"
          className="grid w-full grid-cols-2 gap-2"
        >
          <Link
            href="/circles"
            data-testid="home-door-circles"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface px-3 py-3 text-center text-sm font-bold text-[#38BDF8] hover:border-[#38BDF8]/50"
          >
            Circles →
          </Link>
          <Link
            href="/create#live-proofs"
            data-testid="home-door-proofs"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface px-3 py-3 text-center text-sm font-bold text-[#38BDF8] hover:border-[#38BDF8]/50"
          >
            Proofs →
          </Link>
        </nav>
      </Page.Main>
      <BottomStrip />
    </Page>
  );
}

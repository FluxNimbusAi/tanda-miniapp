import Image from "next/image";
import { auth } from "@/auth";
import { loadSnapshot } from "@/lib/snapshot";
import { settlementRows } from "@/lib/snapshot-view";
import { newestFirst } from "@/lib/feedSelector";
import { Page } from "@/components/PageLayout";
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
// mounts anywhere (§1.1).
// U6-A (owner 2026-12-14) — HOME exact order: (1) compact hero, (2) the
// TandaHBS scan visible on first load, (3) 4-pillar bento + Latest settled,
// (4) the How-It-Works scroll. STEP-pill guided doors and Explore All Tools
// removed (owner override); HomeLive's status lane left the home viewport —
// the New tab owns open-bill state now.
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
          endAdornment={null /* M5.5 safe zone (owner 12-02): World App native corner controls own the upper-right; identity surfaces in-page */}
        />
      </Page.Header>
      <Page.Main className="flex w-full max-w-md flex-col items-center justify-start gap-3 mb-24 px-4 overscroll-none">
        {greeting && (
          <p data-testid="home-greeting" className="w-full text-sm font-medium text-slate-300">@{greeting} ✓</p>
        )}
        {/* U6-A (owner 2026-12-14): hero first, then the scan visible on
            first load — no STEP pills, no status lane above the hero. */}
        <HomeHero signedIn={!!session} liveBillHref={liveBillHref} />
        <WalletTrustShowcase
          signedIn={!!session}
          walletAddress={user?.walletAddress ?? null}
          compactOnHome
          scanTarget={scanTarget}
        />
        {/* U6-A block 3: the 4-pillar bento (TandaSave -> /save) plus
            Latest settled. */}
        <PillarStrip />
        <HomeProofBar />
        {/* U6-A block 4: Built for real life -> How escrow protects everyone
            -> Why your wallet stays safe -> The details, answered. */}
        <HowItWorks />
      </Page.Main>
      <BottomStrip />
    </Page>
  );
}

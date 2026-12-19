import { auth } from "@/auth";
import { loadSnapshot } from "@/lib/snapshot";
import { billsForPayee } from "@/lib/snapshot-view";
import { Page } from "@/components/PageLayout";
import { HomeLive } from "@/components/HomeLive";
import { HomeProofBar } from "@/components/HomeLive/proofBar";
import { V3HomeView } from "@/components/Home/V3HomeView";
import { V3TopBar } from "@/components/v3/V3Primitives";
import { BottomStrip } from "@/components/BottomStrip";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";

// TandaBill v3.0 Obsidian Instrument Glass Home: ONE canonical Home led by
// the TandaHBS Crown Card and Dual Instrument Launchpad (TandaBill New Tab +
// TandaSave Save Tab), fitting cleanly above the first 390x844 fold.
export default async function Home({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth().catch(() => null);
  const user = session?.user as { username?: string; walletAddress?: string } | undefined;
  const greeting = user?.username ?? null;
  const sp = (await searchParams) ?? {};
  const rawScan = typeof sp.scan === "string" ? sp.scan : "";
  const scanTarget = rawScan.length > 0 ? rawScan : null;
  const snap = await loadSnapshot().catch(() => null);
  const openBills =
    greeting && snap
      ? billsForPayee(snap, (user?.walletAddress ?? "").toLowerCase()).length
      : 0;

  const activeTableSlot =
    session && openBills > 0 ? (
      <div className="space-y-3">
        <HomeLive />
      </div>
    ) : (
      <div className="space-y-3">
        <HomeProofBar />
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-semibold">
          <a href="/learn" className="inline-flex min-h-[44px] items-center text-[#38BDF8]">
            Try a 60-Second $0.01 Practice Split →
          </a>
          <a href="/proofs" className="inline-flex min-h-[44px] items-center text-[#8B95A8] hover:text-[#F8FAFC]">
            View Recent Chain-480 Proofs →
          </a>
        </div>
      </div>
    );

  return (
    <Page>
      <Page.Header className="p-0">
        <V3TopBar
          title="Home"
          subtitle="TandaHBS Crown & Instruments"
          endAdornment={
            <>
              <HeaderAccountPill hideUsername={Boolean(greeting)} />
              <UnifiedAuthDock variant="topbar" redirectPath="/" compact />
            </>
          }
        />
      </Page.Header>
      <Page.Main className="overscroll-none">
        <V3HomeView
          signedIn={!!session}
          username={greeting}
          walletAddress={user?.walletAddress ?? null}
          initialScan={scanTarget}
          activeTableSlot={activeTableSlot}
        />
      </Page.Main>
      <BottomStrip />
    </Page>
  );
}

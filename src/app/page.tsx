import { auth } from "@/auth";
import { loadSnapshot } from "@/lib/snapshot";
import { billsForPayee } from "@/lib/snapshot-view";
import { HomeLive } from "@/components/HomeLive";
import { HomeProofBar } from "@/components/HomeLive/proofBar";
import { V3HomeView } from "@/components/Home/V3HomeView";
import { AppTabShell } from "@/components/v3/V3Primitives";

// TandaBill v3.0 Anti-Slop Home: ONE canonical Home mounted inside AppTabShell
// with the TandaHBS Crown + TandaBill and TandaSave twin launchpad above the fold.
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
      <HomeLive />
    ) : (
      <div className="space-y-2.5">
        <HomeProofBar />
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <a href="/learn" className="font-semibold text-[#38BDF8]">
            Try a 30s demo →
          </a>
          <a href="/proofs" className="font-medium text-[#94A0B8] hover:text-[#F5F7FA]">
            Latest receipts →
          </a>
        </div>
      </div>
    );

  return (
    <AppTabShell
      title="Tanda"
      subtitle="Trust-checked splits & reserves"
      withBottomNav
    >
      <V3HomeView
        signedIn={!!session}
        username={greeting}
        walletAddress={user?.walletAddress ?? null}
        initialScan={scanTarget}
        activeTableSlot={activeTableSlot}
      />
    </AppTabShell>
  );
}

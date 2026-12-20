import { auth } from "@/auth";
import { V3HomeView } from "@/components/Home/V3HomeView";
import { AppTabShell } from "@/components/v3/V3Primitives";

// ONE canonical Home (TBv3.2): Quick Launchpad (TandaBill + TandaSave) first,
// TandaHBS Wallet Trust Score Showcase second. Active Splits live on /profile#splits.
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

  return (
    <AppTabShell
      title="Tanda"
      subtitle="Split a bill. Everyone pays back. $0 fee."
      withBottomNav
    >
      <V3HomeView
        signedIn={!!session}
        username={greeting}
        walletAddress={user?.walletAddress ?? null}
        initialScan={scanTarget}
      />
    </AppTabShell>
  );
}

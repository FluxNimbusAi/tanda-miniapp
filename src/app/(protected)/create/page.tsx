import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import { auth } from "@/auth";
import { BillsDashboard } from "@/components/BillsDashboard";
import { StewardshipCloseoutCard } from "@/components/StewardshipCloseoutCard";
import { V3SplitComposer } from "@/components/CreateBillForm/V3SplitComposer";
import { AppTabShell, InstrumentCard, V3CompanionPill } from "@/components/v3/V3Primitives";
import type { Metadata } from "next";
import { buildCreateRouteMetadata } from "@/lib/routeTitleMatrix";

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const rawView = typeof sp.view === "string" ? sp.view : undefined;
  return buildCreateRouteMetadata(rawView);
}

// v3.0 Tab 3 (New): Distraction-free 2-card split composer. LiveExplorer is
// decoupled from /create and served on /proofs (summary) and tandabill.world/proofs/.
export default async function CreatePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const rawView = typeof sp.view === "string" ? sp.view : "";
  if (rawView === "live-receipts") {
    permanentRedirect("/proofs");
  }
  const view = rawView === "my-splits" ? "my-splits" : "create";
  const session = await auth().catch(() => null);
  const address = session?.user?.walletAddress ?? null;

  return (
    <AppTabShell
      title="TandaBill"
      subtitle="Non-custodial group split"
      mainTestId="tab-create"
    >
      {view === "create" ? (
        <V3SplitComposer />
      ) : (
        <>
          <InstrumentCard testId="create-my-splits-card" ariaLabel="Your escrow splits">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-[#FFFFFF]">My TandaBill Splits</h2>
              <Link href="/create" className="text-[12px] font-semibold text-[#EC4899]">
                ← New TandaBill Split
              </Link>
            </div>
            <BillsDashboard address={address} />
            <div className="v3-divider mt-4 pt-3">
              <StewardshipCloseoutCard />
            </div>
          </InstrumentCard>
          <div className="flex justify-center">
            <V3CompanionPill
              href="https://tandabill.world/proofs/"
              label="Details on tandabill.world ↗"
              testId="create-companion-pill"
            />
          </div>
        </>
      )}
    </AppTabShell>
  );
}

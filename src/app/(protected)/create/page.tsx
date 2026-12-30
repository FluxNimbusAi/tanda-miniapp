import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import { auth } from "@/auth";
import { BillsDashboard } from "@/components/BillsDashboard";
import { StewardshipCloseoutCard } from "@/components/StewardshipCloseoutCard";
import { V3SplitComposer } from "@/components/CreateBillForm/V3SplitComposer";
import { AppTabShell, InstrumentCard, V3CompanionPill } from "@/components/v3/V3Primitives";
import type { Metadata } from "next";
import { buildCreateRouteMetadata } from "@/lib/routeTitleMatrix";
import { clampOpenTableSeats } from "@/lib/openTableLink";
import { parseCreateUrlPrefill } from "@/lib/createUrlPrefill";

const BACK_ARROW_SVG = (<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="inline-block shrink-0"><path d="M13 8H3M7 4l-4 4 4 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>);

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
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string") qs.set(k, v);
  }
  const initialPrefill = parseCreateUrlPrefill(qs.toString());
  const rawView = typeof sp.view === "string" ? sp.view : "";
  if (rawView === "live-receipts") {
    permanentRedirect("/proofs");
  }
  const view = rawView === "my-splits" ? "my-splits" : "create";
  // HBS_Pass3.12: server render the Open Table state from ?openTable=1 so a
  // cold pre-hydration tap on the mode link lands on a fully drawn panel.
  const openTable = sp.openTable === "1";
  const openTableSeats = openTable
    ? (clampOpenTableSeats(typeof sp.seats === "string" ? sp.seats : null) ?? 3)
    : 3;
  const session = await auth().catch(() => null);
  const address = session?.user?.walletAddress ?? null;

  return (
    <AppTabShell
      title="TandaBill"
      subtitle="Non-custodial group split"
      mainTestId="tab-create"
    >
      {view === "create" ? (
        <V3SplitComposer
          initialTableMode={openTable ? "opentable" : "usernames"}
          initialOpenTableSeats={openTableSeats}
          initialPrefill={initialPrefill}
        />
      ) : (
        <>
          <InstrumentCard testId="create-my-splits-card" ariaLabel="Your escrow splits">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-[#FFFFFF]">My TandaBill Splits</h2>
              <Link href="/create" className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#EC4899]">
                {BACK_ARROW_SVG} New TandaBill Split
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
              label="Details on tandabill.world"
              testId="create-companion-pill"
            />
          </div>
        </>
      )}
    </AppTabShell>
  );
}

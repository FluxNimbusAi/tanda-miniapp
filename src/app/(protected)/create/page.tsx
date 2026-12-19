import { permanentRedirect } from "next/navigation";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { CreateBillForm } from "@/components/CreateBillForm";
import { BillsDashboard } from "@/components/BillsDashboard";
import { StewardshipCloseoutCard } from "@/components/StewardshipCloseoutCard";
import { CreateSegmentedTabs } from "@/components/CreateSegmentedTabs";
import { V3CompanionPill, V3Overline, V3TopBar } from "@/components/v3/V3Primitives";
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

// v3.0 Tab 3 (New): Pure 3-step Split Composer. LiveExplorer is decoupled
// from /create and served cleanly on /proofs (summary) and tandabill.world/proofs/.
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
    <Page>
      <Page.Header className="p-0">
        <V3TopBar
          title="New"
          subtitle="Pure 3-Step Split Composer"
          endAdornment={
            <>
              <HeaderAccountPill hideUsername={false} />
              <UnifiedAuthDock variant="topbar" redirectPath="/create" compact />
            </>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col pb-4 overscroll-none">
        <CreateSegmentedTabs active={view} />

        {view === "create" && (
          <>
            <V3Overline className="mt-5 mb-2">
              TandaBill · Non-Custodial Escrow Split
            </V3Overline>
            <CreateBillForm />
            <p className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-[#8B95A8]">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" aria-hidden="true" />
              TandaHBS Counterparty Guard active · $0.00 protocol fee
            </p>
          </>
        )}

        {view === "my-splits" && (
          <>
            <V3Overline className="mt-5 mb-2">Your Escrow Splits</V3Overline>
            <section className="tb-v3-card space-y-4">
              <p className="text-[13px] text-[#8B95A8]">
                Bills you created or were invited to, held per bill until settled or auto-refunded after 72h.
              </p>
              <BillsDashboard address={address} />
              <StewardshipCloseoutCard />
            </section>
          </>
        )}

        <V3CompanionPill
          href="https://tandabill.world/proofs/"
          label="Explore All Chain-480 Proofs on tandabill.world/proofs ↗"
          testId="create-companion-pill"
        />
      </Page.Main>
    </Page>
  );
}

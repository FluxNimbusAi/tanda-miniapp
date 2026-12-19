import { Page } from "@/components/PageLayout";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { V3SaveInstrument } from "@/components/ReserveDesk/V3SaveInstrument";
import { V3TopBar } from "@/components/v3/V3Primitives";
import { isSaveWritesLive } from "@/lib/morphoSaveWrite";
import type { Metadata } from "next";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";

export const metadata: Metadata = {
  title: ROUTE_TITLES.save,
  description:
    "TandaSave Reserves: non-custodial USDC & WLD reserves on the Morpho variable protocol. $0 principal fee, 0 paid boosts.",
  openGraph: {
    title: ROUTE_TITLES.save,
    description:
      "Non-custodial USDC & WLD reserves on the Morpho variable protocol: $0 principal fee, 0 paid boosts.",
    url: "https://app.tandabill.world/save",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.save,
    description:
      "TandaSave Reserves: non-custodial USDC & WLD reserves on the Morpho variable protocol. $0 principal fee, 0 paid boosts.",
  },
};

export default async function SavePage() {
  const writesLive = isSaveWritesLive();
  return (
    <Page>
      <Page.Header className="p-0">
        <V3TopBar
          title="Save"
          subtitle="TandaSave Live Reserve Rates"
          endAdornment={
            <>
              <HeaderAccountPill hideUsername={false} />
              <UnifiedAuthDock variant="topbar" redirectPath="/save" compact />
            </>
          }
        />
      </Page.Header>
      <Page.Main className="overscroll-none">
        <V3SaveInstrument writesLive={writesLive} />
      </Page.Main>
    </Page>
  );
}

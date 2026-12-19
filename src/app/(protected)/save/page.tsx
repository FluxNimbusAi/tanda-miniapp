import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { auth } from '@/auth';
import { ReserveDesk } from '@/components/ReserveDesk';
import { TandaRiverShowcase } from '@/components/TandaRiverShowcase';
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
    description: "TandaSave Reserves: non-custodial USDC & WLD reserves on the Morpho variable protocol. $0 principal fee, 0 paid boosts.",
  },
};

export default async function SavePage() {
  const session = await auth().catch(() => null);
  const address = session?.user?.walletAddress ?? null;
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Save" className="max-phone:gap-3!"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
          endAdornment={
            <div className="flex min-w-0 max-w-full items-center gap-1 sm:gap-1.5">
              <HeaderAccountPill hideUsername={false} />
              <UnifiedAuthDock variant="topbar" redirectPath="/save" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-2 mb-20 px-4 pt-2 min-[640px]:gap-4 min-[640px]:px-6 min-[640px]:pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-save">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span
              data-testid="save-chain-badge"
              className="shrink-0 text-[11px] font-medium text-[#F7931A]"
            >
              World Chain · 480
            </span>
          </div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">
            TandaSave Reserves
          </h1>
          <p
            data-testid="save-variable-rate-subtitle"
            className="text-xs text-slate-400"
          >
            Variable Reserve Rate · Non-custodial Morpho reserves
          </p>
        </div>
        <ReserveDesk address={address} />
        <p className="text-[10px] uppercase tracking-wider text-[#8a8a93]">
          PART 2 · COMMUNITY RECOGNITION ($TANDA)
        </p>
        <div className="tb-below-fold-deferred">
          <TandaRiverShowcase address={address} />
        </div>
      </Page.Main>
    </Page>
  );
}

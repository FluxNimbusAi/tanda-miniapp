import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { auth } from '@/auth';
import { ReserveDesk } from '@/components/ReserveDesk';
import type { MorphoResp } from '@/components/ReserveDesk';
import { GET as getMorphoSave } from '@/app/api/morpho-save/route';
import { TandaRiverShowcase } from '@/components/TandaRiverShowcase';
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "TandaSave Reserves · TandaBill",
  description:
    "TandaSave Reserves: non-custodial USDC & WLD reserves on the Morpho variable protocol. $0 principal fee, 0 paid boosts.",
  openGraph: {
    title: "TandaSave Reserves · TandaBill",
    description:
      "Non-custodial USDC & WLD reserves on the Morpho variable protocol: $0 principal fee, 0 paid boosts.",
    url: "https://app.tandabill.world/save",
  },
  twitter: {
    card: "summary_large_image",
    title: "TandaSave Reserves \u00b7 TandaBill",
    description: "TandaSave Reserves: non-custodial USDC & WLD reserves on the Morpho variable protocol. $0 principal fee, 0 paid boosts.",
  },
};

// Tab 4 (Wave U2, owner dispatch 2026-12-13) — TandaSave Reserves gets its
// own surface in the 5-tab bar. Same honest-mechanics component that lives
// inside /bills: Morpho variable protocol reserves, $0 principal fee,
// 0 paid boosts (World App policy).
export default async function SavePage() {
  // O2-N1a / B: 60s-cached server seed eliminates the 4x "Live rate syncing" hydration flash.
  let initialMorpho: MorphoResp | null = null;
  try {
    initialMorpho = (await (await getMorphoSave()).json()) as MorphoResp;
  } catch {
    initialMorpho = null;
  }
  const session = await auth();
  const address = session?.user?.walletAddress ?? null;
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Save" className="max-phone:gap-3!"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
          endAdornment={
            <div className="flex items-center gap-1.5">
              <HeaderAccountPill />
              <UnifiedAuthDock variant="topbar" redirectPath="/save" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-save">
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
        <ReserveDesk address={address} initialMorpho={initialMorpho} />
        <p className="text-[10px] uppercase tracking-wider text-[#8a8a93]">
          PART 2 · COMMUNITY RECOGNITION ($TANDA)
        </p>
        <TandaRiverShowcase address={address} />
      </Page.Main>
    </Page>
  );
}

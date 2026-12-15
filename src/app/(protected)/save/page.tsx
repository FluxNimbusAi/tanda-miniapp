import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { auth } from '@/auth';
import { ReserveDesk } from '@/components/ReserveDesk';
import { TandaRiverShowcase } from '@/components/TandaRiverShowcase';
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "TandaSave Reserves · TandaBill",
  description:
    "TandaSave Reserves: non-custodial USDC & WLD pool. 0% fee on principal, Phase 1 live, Phase 2-3 planned — not live. No live yield, no APY, 0 boosts.",
  openGraph: {
    title: "TandaSave Reserves · TandaBill",
    description:
      "Non-custodial USDC & WLD reserves pool — 0% fee on principal. Phase 1 live; Phase 2-3 planned, not live.",
    url: "https://app.tandabill.world/save",
  },
};

// Tab 4 (Wave U2, owner dispatch 2026-12-13) — TandaSave Reserves gets its
// own surface in the 5-tab bar. Same honest-mechanics component that lives
// inside /bills: 0% fee on principal, Phase 2-3 labeled "Planned — not live",
// zero live yield or APY, 0 paid boosts (World App policy).
export default async function SavePage() {
  const session = await auth();
  const address = session?.user?.walletAddress ?? null;
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Save"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
          endAdornment={<HeaderAccountPill />}
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-save">
        <div className="flex items-center gap-2">
          <span
            data-testid="save-chain-badge"
            className="shrink-0 rounded-full border border-[#F7931A]/60 px-2 py-0.5 text-[11px] font-medium text-[#F7931A]"
          >
            World Chain · 480
          </span>
        </div>
        <h1 className="text-lg font-bold tracking-tight text-foreground">
          TandaSave Reserves
        </h1>
        <ReserveDesk address={address} />
        <TandaRiverShowcase />
      </Page.Main>
    </Page>
  );
}

import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { SingleCardSplitSimulator } from '@/components/SingleCardSplitSimulator';
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Learn · TandaBill",
  description:
    "See a split move in 30 seconds — one card, seats, escrow, settle. No wallet needed.",
  openGraph: {
    title: "Learn · TandaBill",
    description:
      "See a split move in 30 seconds — one card, seats, escrow, settle. No wallet needed.",
    url: "https://app.tandabill.world/learn",
  },
};

// U5-P0 (owner directive 2026-12-13): /learn is the Single-Card 30s Split
// Simulator — the Learn tab. It replaces the /try stack + RPG chrome as the
// first-touch explainer: one card, one amount, N seats, and the escrow ->
// settle path shown end-to-end without a wallet or a chain. Links out to
// /trust and /circles; collapsible 72h/security Q&A; /privacy + /terms.
export default function LearnPage() {
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Learn"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-learn">
        <SingleCardSplitSimulator />
      </Page.Main>
    </Page>
  );
}
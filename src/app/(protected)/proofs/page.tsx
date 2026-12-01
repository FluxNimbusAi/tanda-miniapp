import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { LiveExplorer } from '@/components/Explorer';
import { OpenInWorldApp } from '@/components/OpenInWorldApp';

// Tab 4 — verified receipt history. The chain explorer moves here per the
// owner directive; each row carries a Worldscan link so any claim is one tap
// from the public chain record.
export default function ProofsPage() {
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Receipts"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="rounded-full" data-testid="navbar-brand-mark" />
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 px-6 pt-3 overscroll-none" data-testid="tab-proofs">
        <LiveExplorer />
        {/* FIX-4 (t_f4c0d4e8, audit-2 leg 2): hydrated 'Open in World App'
            fallback OUTSIDE World App. The receipts trail reads in any
            browser, but settling lives inside WA — this is the bridge.
            Component self-gates to null inside WA (C-13), owns its 44px box
            (C-17), href is the universal world.org/mini-app form (not the
            worldapp:// scheme, which dead-ends in external browsers).
            Golden: src/app/__tests__/fix4Cta.golden.test.ts */}
        {/* clearance band: rows must scroll fully past the sticky CTA (t_e5c00001 probe) */}
      <div aria-hidden className="h-16 shrink-0" />
      <div className="sticky bottom-0 z-10 -mx-6 mt-4 border-t border-[var(--color-surface-2)] bg-[var(--color-canvas)] px-6 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]"><OpenInWorldApp
          path="/proofs"
          testId="worldapp-cta"
          className="w-full rounded-xl border border-line px-4 py-2 text-sm font-semibold text-sky-500"
        /></div>
      </Page.Main>
    </Page>
  );
}

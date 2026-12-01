import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { LiveExplorer } from '@/components/Explorer';

// Tab 4 — verified receipt history. The chain explorer moves here per the
// owner directive; each row carries a Worldscan link so any claim is one tap
// from the public chain record.
export default function ProofsPage() {
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Receipts"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={24} height={24} unoptimized className="rounded-full" data-testid="navbar-brand-mark" />
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-proofs">
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4" data-testid="proofs-explainer">
          <p className="text-sm font-medium text-neutral-200">Proof, not promise</p>
          <p className="mt-1 text-xs text-neutral-500">
            Every settlement below was decoded straight from World Chain Sepolia — open any row on Worldscan to see the same bytes yourself.
          </p>
        </div>
        <LiveExplorer />
      </Page.Main>
    </Page>
  );
}

import { auth } from '@/auth';
import Image from 'next/image';
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { BillsDashboard } from '@/components/BillsDashboard';

// LANE-1 HARD RESET (owner 2026-11-29): Tab 1 — the dashboard of the user's
// bills. Session wallet address resolves server-side (no raw hex round-trip
// in the browser), the card groups come from /api/bills-for which is
// BillCreated-event driven (Flux's source verdict: per-bill clones never get
// called directly by the UI).
export default async function BillsPage() {
  const session = await auth();
  const address = session?.user?.walletAddress ?? null;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Bills"
          startAdornment={
            <Image
              src="/brand/navbar-mark.png"
              alt="TandaBill brand mark"
              width={40}
              height={40}
              unoptimized
              className="rounded-full"
              data-testid="navbar-brand-mark"
            />
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-bills">
        <div className="flex flex-col gap-1" data-testid="bills-heading">
          <h1 className="text-2xl font-bold text-foreground">Bills</h1>
          <p className="text-sm text-slate-400">
            Bills you created or were invited to — money is locked in
            escrow until everyone confirms.
          </p>
        </div>
        <BillsDashboard address={address} />
      </Page.Main>
    </Page>
  );
}

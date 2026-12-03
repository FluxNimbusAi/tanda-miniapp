import Image from "next/image";
import { CHAIN } from "@/config/chainProfile";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { CreateBillForm } from '@/components/CreateBillForm';

// Tab 2 — create a bill/escrow. The on-chain leg routes through the factory's
// callBill singleton (Flux's hooks); this lane owns the form + invite surface.
export default function CreatePage() {
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Create"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-create">
        <div className="flex items-center gap-2">
          <span
            data-testid="create-chain-badge"
            className="shrink-0 rounded-full border border-sky-500/50 px-2 py-0.5 text-[11px] font-medium text-sky-500"
          >
            {CHAIN.chipName}
          </span>
        </div>
        <p className="text-sm text-slate-400" data-testid="create-explainer">
          Creates the escrow contract; you fund it in the next step —
          nobody can ghost the payout.
        </p>
        <CreateBillForm />
      </Page.Main>
    </Page>
  );
}

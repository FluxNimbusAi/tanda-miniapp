import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { BillScreen } from '@/components/BillScreen';

// Tab 3 — /bills/[id]: the full interactive settlement flow for one bill.
export default async function BillDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Bill" />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-bill-detail">
        <BillScreen billId={id} />
      </Page.Main>
    </Page>
  );
}

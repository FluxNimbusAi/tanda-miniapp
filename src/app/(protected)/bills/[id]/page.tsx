import { Page } from '@/components/PageLayout';
import { BillScreen } from '@/components/BillScreen';
import { V3TopBar } from '@/components/v3/V3Primitives';
import { resolveCanonicalBillAlias } from '@/lib/canonicalBills';
import { isAddress } from 'viem';
import type { Metadata } from 'next';
import { ROUTE_TITLES } from '@/lib/routeTitleMatrix';

// VIRAL SPRINT-1 (owner ruling 2026-12-01): share metadata for the bill deep
// link. OG card image is rendered by opengraph-image.tsx next to this page;
// description carries the viral line + per-seat math hook.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const resolvedId = resolveCanonicalBillAlias(id) ?? id;
  return {
    title: ROUTE_TITLES.billsDetail,
    description: 'Split the bill with friends and pay with World App. Everyone sees their share.',
    openGraph: {
      title: ROUTE_TITLES.billsDetail,
      description: 'Split the bill with friends and pay with World App. Everyone sees their share.',
      url: `https://app.tandabill.world/bills/${resolvedId}`,
      images: [`/api/og?bill=${encodeURIComponent(id)}`],
    },
    twitter: {
      card: 'summary_large_image',
      title: ROUTE_TITLES.billsDetail,
      description: 'Split the bill with friends and pay with World App. Everyone sees their share.',
      images: [`/api/og?bill=${encodeURIComponent(id)}`],
    },
  };
}

// Tab 3: /bills/[id]: Boarding-Pass Settlement Ticket for one bill.
export default async function BillDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const resolvedId = resolveCanonicalBillAlias(id) ?? id;
  const shapeValid = /^0x[0-9a-fA-F]{40}$/.test(resolvedId);
  const readOnlyBillId = shapeValid && !isAddress(resolvedId) ? resolvedId.toLowerCase() : resolvedId;
  return (
    <Page>
      <Page.Header className="p-0">
        <V3TopBar title="Bill" subtitle="Boarding-Pass Settlement Ticket" />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-4 pt-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-bill-detail">
        <BillScreen billId={readOnlyBillId} />
      </Page.Main>
    </Page>
  );
}

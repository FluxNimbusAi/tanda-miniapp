import Image from "next/image";
import { Page } from '@/components/PageLayout';
import { TopBar } from '@worldcoin/mini-apps-ui-kit-react';
import { BillScreen } from '@/components/BillScreen';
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

// Tab 3 — /bills/[id]: the full interactive settlement flow for one bill.
export default async function BillDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const resolvedId = resolveCanonicalBillAlias(id) ?? id;
  // KZ-008 (owner SHIP 2 + CoS RULING 4 A1 parity): plural surface read-only trail
  // tier normalizes shape-valid any-casing addresses (broken EIP-55 -> lowercase)
  // so BillScreen's status gate stops false-blaming a healthy trail. The viem
  // strict EIP-55 shell gate (W2.5-4) stays untouched — no new casing reaches any
  // write surface. Mirrors /bill/[address] two-tier exactly.
  const shapeValid = /^0x[0-9a-fA-F]{40}$/.test(resolvedId);
  const readOnlyBillId = shapeValid && !isAddress(resolvedId) ? resolvedId.toLowerCase() : resolvedId;
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Bill" startAdornment={<Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />} />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 mb-20 px-6 pt-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] overscroll-none" data-testid="tab-bill-detail">
        <BillScreen billId={readOnlyBillId} />
      </Page.Main>
    </Page>
  );
}

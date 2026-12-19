import { BillScreen } from "@/components/BillScreen";
import { AppTabShell } from "@/components/v3/V3Primitives";
import { resolveCanonicalBillAlias } from "@/lib/canonicalBills";
import { getBundledBillSeed } from "@/lib/bundledSnapshot";
import { isAddress } from "viem";
import type { Metadata } from "next";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const resolvedId = resolveCanonicalBillAlias(id) ?? id;
  return {
    title: ROUTE_TITLES.billsDetail,
    description:
      "Split the bill with friends and pay with World App. Everyone sees their share.",
    openGraph: {
      title: ROUTE_TITLES.billsDetail,
      description:
        "Split the bill with friends and pay with World App. Everyone sees their share.",
      url: `https://app.tandabill.world/bills/${resolvedId}`,
      images: [`/api/og?bill=${encodeURIComponent(id)}`],
    },
    twitter: {
      card: "summary_large_image",
      title: ROUTE_TITLES.billsDetail,
      description:
        "Split the bill with friends and pay with World App. Everyone sees their share.",
      images: [`/api/og?bill=${encodeURIComponent(id)}`],
    },
  };
}

export default async function BillDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const resolvedId = resolveCanonicalBillAlias(id) ?? id;
  const shapeValid = /^0x[0-9a-fA-F]{40}$/.test(resolvedId);
  const readOnlyBillId =
    shapeValid && !isAddress(resolvedId) ? resolvedId.toLowerCase() : resolvedId;
  const initialSnapshotBill = getBundledBillSeed(readOnlyBillId);
  return (
    <AppTabShell
      title="Bill"
      subtitle="Escrow settlement ticket"
      mainTestId="tab-bill-detail"
    >
      <BillScreen billId={readOnlyBillId} initialSnapshotBill={initialSnapshotBill} />
    </AppTabShell>
  );
}

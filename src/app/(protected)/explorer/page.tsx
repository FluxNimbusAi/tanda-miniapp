import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";

export const metadata: Metadata = {
  title: ROUTE_TITLES.explorer,
  description:
    "Live World Chain Mainnet (480) receipts, settled escrow payouts, and creator standing links on TandaBill.",
  openGraph: {
    title: ROUTE_TITLES.explorer,
    description:
      "Live World Chain Mainnet (480) escrow settlement receipts and creator standing.",
    url: "https://app.tandabill.world/explorer",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.explorer,
    description:
      "Live World Chain Mainnet (480) receipts and settled escrow payouts on TandaBill.",
  },
};

// Wave V-POLISH: route consolidated into /create?view=live-receipts while
// keeping clean per-route metadata matching Live World Chain Receipts · TandaBill.
export default function ExplorerPage() {
  redirect("/create?view=live-receipts");
}

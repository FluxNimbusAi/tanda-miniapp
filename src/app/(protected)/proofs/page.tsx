import { permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";

export const metadata: Metadata = {
  title: ROUTE_TITLES.proofs,
  description:
    "Verified World Chain Mainnet (480) escrow settlement proofs and on-chain pull receipts on TandaBill.",
  openGraph: {
    title: ROUTE_TITLES.proofs,
    description:
      "Verified World Chain Mainnet (480) escrow settlement proofs and pull receipts.",
    url: "https://app.tandabill.world/proofs",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.proofs,
    description:
      "Verified World Chain Mainnet (480) escrow settlement proofs and on-chain pull receipts.",
  },
};

// U6-A (owner 2026-12-14): the receipts surface moved into /create —
// LiveExplorer (live + settled history) is mounted at #live-proofs there.
// /proofs 308s to /create#live-proofs: the config-level redirect in
// next.config.ts fires at the edge (edge law: config-level 308s fire before
// middleware), and this page is the in-app (client-nav) backstop. Renders
// nothing — no Page.Header, no CTA (fix4Cta/explorerCards absence laws hold).
export default function ProofRedirect() {
  permanentRedirect("/create#live-proofs");
}

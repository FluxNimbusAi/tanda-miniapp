import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Try TandaBill · 60s Zero-Custody Escrow Walkthrough",
  description:
    "Practice 0.01 USDC group splits, verify 72h 100% self-rescue, and simulate B1-B5 TandaHBS standing with zero wallet required.",
  openGraph: {
    title: "Try TandaBill · Choose Your Own Adventure",
    description:
      "Zero custody · Exact 5m Permit2 lock · 72h 100% self-rescue · B1 ($50) to B5 ($15,000) TandaHBS Pathfinder.",
    url: "https://app.tandabill.world/try",
    siteName: "TandaBill",
    type: "website",
    images: [
      {
        url: "/api/og/try",
        width: 1200,
        height: 630,
        alt: "Try TandaBill · 60s interactive zero-custody escrow walkthrough",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Try TandaBill · Choose Your Own Adventure",
    description:
      "Practice group splits, verify 72h self-rescue, and simulate B1-B5 TandaHBS comfort caps.",
    images: ["/api/og/try"],
  },
};

export default function TryLayout({ children }: { children: React.ReactNode }) {
  return children;
}

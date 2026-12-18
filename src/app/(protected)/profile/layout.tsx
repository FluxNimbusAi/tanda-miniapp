import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";

export const metadata: Metadata = {
  title: ROUTE_TITLES.profile,
  description:
    "Inspect your TandaHBS Passport, World ID human verification standing, and non-custodial comfort caps on World Chain.",
  openGraph: {
    title: ROUTE_TITLES.profile,
    description:
      "Inspect your TandaHBS Passport, World ID human verification standing, and non-custodial comfort caps on World Chain.",
    url: "https://app.tandabill.world/profile",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.profile,
    description:
      "Inspect your TandaHBS Passport, World ID human verification standing, and non-custodial comfort caps on World Chain.",
  },
};

export default function ProfileLayout({ children }: { children: ReactNode }) {
  return children;
}

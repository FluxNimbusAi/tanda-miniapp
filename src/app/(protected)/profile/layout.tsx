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

import { auth } from "@/auth";
import { ProfileSessionProvider } from "./ProfileSessionContext";

export default async function ProfileLayout({ children }: { children: ReactNode }) {
  const session = await auth().catch(() => null);
  const user = session?.user as { walletAddress?: string; username?: string } | undefined;
  return (
    <ProfileSessionProvider
      walletAddress={user?.walletAddress ?? null}
      username={user?.username ?? null}
    >
      {children}
    </ProfileSessionProvider>
  );
}

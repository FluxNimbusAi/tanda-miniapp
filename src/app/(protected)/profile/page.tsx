"use client";

import Image from "next/image";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { ViewPermissions } from "@/components/ViewPermissions";
import { CommunityCard } from "@/components/CommunityCard";
import { Page } from "@/components/PageLayout";
import { UserInfo } from "@/components/UserInfo";
import { NotificationConsent } from "@/components/NotificationConsent";
import { AuthButton } from "@/components/AuthButton";
import { CreditLine } from "@/components/CreditLine";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { UserConciergeCard } from "@/components/UserConciergeCard";
import Link from "next/link";
import { useSession } from "next-auth/react";

// t_ux2_audit defect 1: Profile tab now resolves to a real screen -
// wallet identity, World verification state, and the notification
// consent switch (the retention-hook surface) in one place.
// S-29-C P1-2 (live walkthrough sa-0-011e99fe): signed-out users got a
// BARE BLANK screen - header + nav only, no content, no next action, a
// direct violation of the degrade-honestly bar. The unauthenticated state
// now says who this screen is for and hands over both exits: connect in
// World App, or the public proof explorer.
export default function ProfilePage() {
  const session = useSession();
  const user = session.data?.user as
    | { walletAddress?: string; username?: string }
    | undefined;
  const myWallet = user?.walletAddress ?? null;
  const myHandle = user?.username ?? null;
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Profile"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <h1 className="sr-only" data-testid="profile-heading">Profile</h1>
        {session.status === "authenticated" ? (
          <UserInfo />
        ) : (
          <div
            className="grid gap-3 rounded-2xl border border-neutral-800 bg-neutral-900/60 p-5"
            data-testid="profile-signed-out"
          >
            <p className="text-sm text-neutral-200">
              Your profile lives with your wallet. Seat history, payouts and
              notification settings all attach once you&apos;re connected.
            </p>
            {session.status === "loading" ? (
              <p className="text-xs text-neutral-500">Checking your session…</p>
            ) : (
              <>
                <p className="text-sm text-neutral-400">
                  No wallet yet? Install the World App and open TandaBill
                  inside it. World ID connects you automatically.
                </p>
                <div className="w-full [&_button]:w-full">
                  <AuthButton />
                </div>
                <Link
                  href="/proofs"
                  className="inline-flex min-h-[44px] items-center text-sm text-sky-500 underline-offset-4 hover:underline"
                  data-testid="profile-proof-exit"
                >
                  Just curious? See real settled bills →
                </Link>
                {/* UX-TRUST §B: /guide folded into the Home scroll section. */}
                <Link
                  href="/#how-it-works"
                  className="inline-flex min-h-[44px] items-center text-sm text-sky-500 underline-offset-4 hover:underline"
                  data-testid="profile-guide-exit"
                >
                  How it works ↓
                </Link>
              </>
            )}
          </div>
        )}
        <HbsTrustCard
          variant="profile"
          verified={session.status === "authenticated"}
          walletAddress={myWallet}
        />
        <UserConciergeCard
          variant="profile"
          verified={session.status === "authenticated"}
          walletAddress={myWallet}
          userHandle={myHandle}
        />
        <NotificationConsent />
        <ViewPermissions />
        {/* OG-POLISH (owner phone check 2026-12-04): the outlined FIX-4
            fallback mount is REMOVED — under UserInfo's pink "Open in World
            App" CTA it was a redundant duplicate. The browser-only launch
            affordance now lives solely in AuthButton's plain capability mode
            (signed-out) and UserInfo's primary CTA (signed-in). The FIX-4
            absence law for /proofs stands; fix4Cta.golden.test.ts updated to
            pin profile as a no-mount route. */}
        <div
          data-testid="profile-circle-studio-link"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-xs"
        >
          <span className="font-medium text-foreground">
            Simulate mixed World circles, 72h rescue &amp; agent leashes
          </span>
          <Link
            href="/circles"
            className="inline-flex min-h-[44px] items-center font-bold text-sky-500 hover:underline"
          >
            Open Circle Studio →
          </Link>
        </div>
        <CommunityCard walletAddress={myWallet} />
        {/* M6B: WA strip tagline self-suppresses — the credit lives here. */}
        <CreditLine />
      </Page.Main>
    </Page>
  );
}

// SHIP #402 route hygiene: store-clean per-route title (no emoji).
export const metadata: import('next').Metadata = {
  title: 'Profile — Stewardship & Seat · TandaBill',
};

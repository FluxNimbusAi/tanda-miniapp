"use client";

import Image from "next/image";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { ViewPermissions } from "@/components/ViewPermissions";
import { CommunityCard } from "@/components/CommunityCard";
import { Page } from "@/components/PageLayout";
import { UserInfo } from "@/components/UserInfo";
import { NotificationConsent } from "@/components/NotificationConsent";
import { AuthButton } from "@/components/AuthButton";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import { CreditLine } from "@/components/CreditLine";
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
                  className="text-sm text-sky-500 underline-offset-4"
                  data-testid="profile-proof-exit"
                >
                  Just curious? See real settled bills →
                </Link>
                {/* UX-TRUST §B: /guide folded into the Home scroll section. */}
                <Link
                  href="/#how-it-works"
                  className="text-sm text-sky-500 underline-offset-4 hover:underline"
                  data-testid="profile-guide-exit"
                >
                  How it works ↓
                </Link>
              </>
            )}
          </div>
        )}
        <NotificationConsent />
        <ViewPermissions />
        {/* FIX-4 (t_f4c0d4e8, audit-2 leg 2): persistent 'Open in World App'
            fallback outside WA, independent of auth state — turns the
            signed-out panel's "Install the World App" copy into a live
            affordance and keeps it for every other browser session.
            Self-gating component: null inside WA (C-13), 44px box owned by
            the component (C-17), universal href form (worldAppLaunch law).
            Golden: src/app/__tests__/fix4Cta.golden.test.ts */}
        <OpenInWorldApp
          path="/profile"
          testId="worldapp-cta"
          className="mx-auto w-auto rounded-full border border-neutral-700 bg-transparent px-5 py-2 text-sm font-medium text-neutral-400 hover:text-neutral-200 min-h-[44px]"
        />
        <CommunityCard />
        {/* M6B: WA strip tagline self-suppresses — the credit lives here. */}
        <CreditLine />
      </Page.Main>
    </Page>
  );
}

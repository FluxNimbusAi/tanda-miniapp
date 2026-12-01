"use client";

import Image from "next/image";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { ViewPermissions } from "@/components/ViewPermissions";
import { Page } from "@/components/PageLayout";
import { UserInfo } from "@/components/UserInfo";
import { NotificationConsent } from "@/components/NotificationConsent";
import { AuthButton } from "@/components/AuthButton";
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
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={24} height={24} unoptimized className="rounded-full" data-testid="navbar-brand-mark" />
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <h1 className="text-xl font-semibold">Profile</h1>
        {session.status === "authenticated" ? (
          <UserInfo />
        ) : (
          <div
            className="grid gap-3 rounded-2xl border border-neutral-800 bg-neutral-900/60 p-5"
            data-testid="profile-signed-out"
          >
            <p className="text-sm text-neutral-200">
              Your profile lives with your wallet — seat history, payouts and
              notification settings all attach once you&apos;re connected.
            </p>
            {session.status === "loading" ? (
              <p className="text-xs text-neutral-500">Checking your session…</p>
            ) : (
              <>
                <p className="text-sm text-neutral-400">
                  No wallet yet? Install the World App and open TandaBill
                  inside it — World ID connects you automatically.
                </p>
                <AuthButton />
                <Link
                  href="/proofs"
                  className="text-sm text-sky-500 underline-offset-4"
                  data-testid="profile-proof-exit"
                >
                  Just curious? See real settled bills →
                </Link>
              </>
            )}
          </div>
        )}
        <NotificationConsent />
        <ViewPermissions />
      </Page.Main>
    </Page>
  );
}

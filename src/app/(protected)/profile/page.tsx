"use client";

import Image from "next/image";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { ViewPermissions } from "@/components/ViewPermissions";
import { CommunityCard } from "@/components/CommunityCard";
import { Page } from "@/components/PageLayout";
import { UserInfo } from "@/components/UserInfo";
import { PersonalDossierDrawer } from "@/components/UserInfo/PersonalDossierDrawer";
import { NotificationConsent } from "@/components/NotificationConsent";
import { AuthButton } from "@/components/AuthButton";
import { CreditLine } from "@/components/CreditLine";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { SHIPPED_CE_LOOPS } from "@/lib/ceKaizenAirlock";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import { BrowserWalletSignIn } from "@/components/BrowserWalletSignIn";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { WorldIdVerifyCard } from "@/components/WorldIdVerifyCard";

// t_ux2_audit defect 1: Profile tab now resolves to a real screen -
// wallet identity, World verification state, and the notification
// consent switch (the retention-hook surface) in one place.
// S-29-C P1-2 (live walkthrough sa-0-011e99fe): signed-out users got a
// BARE BLANK screen - header + nav only, no content, no next action, a
// direct violation of the degrade-honestly bar. The unauthenticated state
// now says who this screen is for and hands over both exits: connect in
// World App, or the public proof explorer.
function InviteQrCanvas() {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL("https://app.tandabill.world/", {
      width: 168,
      margin: 1,
      color: { dark: "#111827", light: "#ffffff" },
    })
      .then(setDataUrl)
      .catch(() => {});
  }, []);
  if (!dataUrl) {
    return <div className="h-[84px] w-[84px] animate-pulse rounded-lg bg-white/10" aria-hidden />;
  }
  return (
    <img
      src={dataUrl}
      width={84}
      height={84}
      alt="Invite friends QR code"
      data-testid="profile-invite-qr-img"
      className="rounded-lg"
    />
  );
}

function CopyInviteLink() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      data-testid="profile-invite-copy"
      onClick={() => {
        void navigator.clipboard
          ?.writeText("https://app.tandabill.world/")
          .then(() => setCopied(true))
          .catch(() => {});
      }}
      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-sky-400/50 bg-sky-400/10 px-3 text-xs font-semibold text-sky-300"
    >
      {copied ? "✓ Copied" : "Copy invite link"}
    </button>
  );
}

export default function ProfilePage() {
  const session = useSession();
  const user = session.data?.user as
    | { walletAddress?: string; username?: string }
    | undefined;
  const myWallet = user?.walletAddress ?? null;
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar title="Profile" className="max-phone:gap-4!"
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} priority unoptimized className="h-9 w-9 shrink-0 object-contain" data-testid="navbar-brand-mark" />
          }
          endAdornment={
            <div className="flex items-center gap-1.5">
              <HeaderAccountPill />
              <UnifiedAuthDock variant="topbar" redirectPath="/profile" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <h1 className="sr-only" data-testid="profile-heading">Personal TandaHBS Passport</h1>
        {/* O2-N1b (t_9d121171): 3-intent group headers — Identity & Standing
            heads the wallet identity + trust-standing stack in both branches. */}
        <h2
          data-testid="profile-group-identity"
          className="text-xs font-bold uppercase tracking-wider text-slate-400"
        >
          Identity &amp; Standing
        </h2>
        {session.status === "authenticated" ? (
          <>
            {/* Owner directive 12-14 (World ID V4, 1c-i): top upgrade card —
                the one-tap Human verification that unlocks band caps. */}
            <WorldIdVerifyCard />
            <UserInfo />
          </>
        ) : (
          <div
            className="grid gap-3 rounded-2xl border border-neutral-800 bg-neutral-900/60 p-5"
            data-testid="profile-signed-out"
          >
            <Image
              src="/brand/navbar-mark.png"
              alt=""
              width={44}
              height={44}
              unoptimized
              className="mx-auto h-11 w-11 object-contain opacity-60 grayscale"
              data-testid="profile-shield-grayscale"
            />
            <section
              id="worldid-verify"
              data-testid="profile-worldid-verify"
              aria-label="World ID human standing preview"
              className="flex flex-col gap-2 rounded-xl border border-[#FF3B9A]/40 bg-[#FF3B9A]/10 p-3.5 text-left"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#FF3B9A]">
                  World ID human standing
                </span>
                <span className="rounded-full border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#38BDF8]">
                  Up to $15,000 human cap
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-200">
                Sign in with World ID once to move from Guest ($500 calm ceiling) to Verified Human standing and unlock $TANDA River rewards.
              </p>
              <button
                type="button"
                data-testid="profile-worldid-verify-cta"
                data-cta
                onClick={() => {
                  const signInEl = document.querySelector<HTMLElement>(
                    '[data-testid="profile-signed-out"] button:not([data-testid="profile-worldid-verify-cta"])',
                  );
                  signInEl?.focus();
                  signInEl?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center whitespace-nowrap rounded-xl border border-transparent bg-rose-500 px-4 text-sm font-bold text-background transition hover:bg-rose-600"
              >
                Verify human standing →
              </button>
            </section>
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
                <UnifiedAuthDock variant="card" redirectPath="/profile" signedInOverride={false} />
                <div className="w-full [&_button]:w-full">
                  <AuthButton />
                </div>
                {/* U6-A (owner 12-14, item 3): the owner's primary World App
                    deep link. buildWorldAppLaunch resolves app_id from config
                    (NEXT_PUBLIC_APP_ID when well-formed, else the live
                    app_d3f03e8bce15b7c4580069bf4ea882c2; the app_e691f6…
                    literal is RETIRED per portalAnchors) — never hardcoded
                    here. The universal href IS the install fallback: World
                    App opens when installed, the app-store page when not. */}
                <OpenInWorldApp
                  path="/profile"
                  testId="profile-open-in-wa"
                  label="Open TandaBill in World App →"
                  className="mt-3 w-full rounded-xl px-4 py-2 text-sm font-semibold"
                />
                {/* U6-A (owner 12-14, item 4): desktop EIP-6963 multi-wallet
                    sign-in (chain 0x1e0 switch/add, SIWE host+nonce on the
                    unchanged server lane, inline status + role=alert errors).
                    Renders only when a browser wallet is announced; the
                    no-wallet state is a text hint — the WA deep link above
                    is the single fallback, no duplicate affordance (OG-POLISH). */}
                <BrowserWalletSignIn redirectTo="/profile" />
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
        <div id="standing-statement" className="scroll-mt-4">
          <HbsTrustCard
            variant="profile"
            verified={session.status === "authenticated"}
            walletAddress={myWallet}
          />
        </div>
        {/* N-1 finish (t_9d121072): dossier drawer sits BELOW the standing
            statement per owner spec — statement first, receipts drawer after. */}
        <PersonalDossierDrawer
          walletAddress={myWallet}
          username={user?.username ?? null}
        />
        {/* O2-N1b (t_9d121171): Grow Your Cap — $TANDA utility hub + Circles
            group-tanda surface; Community & Tools follows below. */}
        <h2
          data-testid="profile-group-grow"
          className="text-xs font-bold uppercase tracking-wider text-slate-400"
        >
          Grow Your Cap
        </h2>
        {/* U4 (owner dispatch 2026-12-13): Personal TandaHBS Passport. The
            6-stage debug lifecycle stepper (UserConciergeCard) is removed
            from /profile; its contract-method and fee jargon is purged at the lib source. Added: the non-gaming
            $TANDA hub. */}
        <section
          data-testid="tanda-poc-hub"
          aria-labelledby="tanda-poc-hub-heading"
          className="rounded-2xl border border-line bg-surface-2 px-4 py-4"
        >
          <h2
            id="tanda-poc-hub-heading"
            className="text-sm font-semibold text-foreground"
          >
            Proof-of-Contribution Hub
          </h2>
          <p className="mt-2 text-xs text-slate-400">
            The token behind trusted-circle tandas: savings reserves, HBS
            trust scores and river rewards. Non-gaming preview — nothing to
            buy, no points, no mint yet. Utility first. Checkout settles in USDC or WLD.
          </p>
          <p className="mt-1 text-xs text-slate-300">
            $TANDA never buys or affects TandaHBS standing.
          </p>
          <Link
            href="/save"
            className="mt-2 inline-flex min-h-[44px] items-center text-sm font-bold text-sky-500 hover:underline"
            data-testid="tanda-poc-hub-save-link"
          >
            See your save position →
          </Link>
        </section>
        <div
          data-testid="profile-circles-link"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-xs"
        >
          <span className="font-medium text-foreground">
            Circles — run group tandas with the people you trust
          </span>
          <Link
            href="/circles"
            className="inline-flex min-h-[44px] items-center font-bold text-sky-500 hover:underline"
          >
            Open Circles →
          </Link>
        </div>
        {/* O2-N1b (t_9d121171): Community & Tools — invite, support, shipped
            loops, consent + permissions, community card. */}
        <h2
          data-testid="profile-group-community"
          className="text-xs font-bold uppercase tracking-wider text-slate-400"
        >
          Community &amp; Tools
        </h2>
        {/* Sprint (owner 12-14): Invite Friends QR + 24h Support + You Said, We Shipped */}
        <details data-testid="profile-invite-qr" className="tb-disclosure px-4 py-3">
          <summary className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-lg text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">Invite Friends</summary>
          <div className="mt-3 flex items-center gap-4">
            <InviteQrCanvas />
            <div className="flex flex-col items-start gap-2 text-xs text-slate-400">
              <span>Scan to open TandaBill on another device, or copy the invite link.</span>
              <CopyInviteLink />
            </div>
          </div>
        </details>
        <details data-testid="profile-support-24h" className="tb-disclosure px-4 py-3">
          <summary className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-lg text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">24h Support</summary>
          <p className="mt-2 text-xs text-slate-400">
            Every bill carries a 24h swarm response window — questions, disputes, and refund
            paths answered within a day. Protocol fee: $0.00.
          </p>
        </details>
        <details data-testid="profile-shipped-loops" className="tb-disclosure px-4 py-3">
          <summary className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-lg text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">You Said, We Shipped</summary>
          <ul className="mt-2 flex flex-col gap-2 text-xs text-slate-400">
            {SHIPPED_CE_LOOPS.map((loop) => (
              <li key={loop.id}>
                <strong className="text-slate-200">{loop.title}</strong> — {loop.summary}
              </li>
            ))}
          </ul>
        </details>
        <NotificationConsent />
        <ViewPermissions />
        {/* U6-A (owner 12-14, item 3): the OG-POLISH 12-04 note is
            SUPERSEDED — the owner now orders the profile World App deep link
            (both branches above). AuthButton's plain-mode world.org anchor
            was removed by A2 (owner 12-13), so the profile-open-in-wa mounts
            ARE the page-level launch bridge now. */}
        <CommunityCard walletAddress={myWallet} />
        {/* M6B: WA strip tagline self-suppresses — the credit lives here. */}
        <CreditLine />
      </Page.Main>
    </Page>
  );
}



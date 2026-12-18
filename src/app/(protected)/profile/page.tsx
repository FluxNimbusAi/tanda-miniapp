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
import Link from "next/link";
import { useSession } from "next-auth/react";
import { WorldIdVerifyCard } from "@/components/WorldIdVerifyCard";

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
      data-tap-tight="true"
      onClick={() => {
        void navigator.clipboard
          ?.writeText("https://app.tandabill.world/")
          .then(() => setCopied(true))
          .catch(() => {});
      }}
      className="obsidian-btn-quiet inline-flex min-h-[44px] items-center justify-center rounded-full px-3.5 text-xs font-semibold text-sky-200"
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
        <TopBar
          title="Profile"
          className="max-phone:gap-4!"
          startAdornment={
            <Image
              src="/brand/navbar-mark.png"
              alt="TandaBill brand mark"
              width={36}
              height={36}
              priority
              unoptimized
              className="h-9 w-9 shrink-0 object-contain"
              data-testid="navbar-brand-mark"
            />
          }
          endAdornment={
            <div className="flex items-center gap-1.5">
              <HeaderAccountPill />
              <UnifiedAuthDock variant="topbar" redirectPath="/profile" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col gap-4 px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div>
          <p
            data-testid="profile-chain-badge"
            className="text-[11px] font-medium text-[#F7931A]"
          >
            World Chain · 480
          </p>
          <h1
            className="mt-0.5 text-lg font-bold tracking-tight text-foreground"
            data-testid="profile-heading"
          >
            Passport &amp; Standing
          </h1>
        </div>
        <h2
          data-testid="profile-group-identity"
          className="text-xs font-bold uppercase tracking-wider text-slate-400"
        >
          Identity &amp; Standing
        </h2>
        {session.status === "authenticated" ? (
          <>
            <WorldIdVerifyCard />
            <UserInfo />
          </>
        ) : (
          <div
            className="tb-instrument-card grid gap-4 rounded-2xl border border-line bg-[#0B0B0F] p-5"
            data-testid="profile-signed-out"
          >
            <div className="flex items-center gap-3">
              <Image
                src="/brand/navbar-mark.png"
                alt=""
                width={40}
                height={40}
                unoptimized
                className="h-10 w-10 shrink-0 object-contain opacity-80"
                data-testid="profile-shield-grayscale"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-50">Connect your TandaHBS Passport</p>
                <p className="text-xs text-slate-400">
                  Balances stay private. Your split history and standing sync to your wallet.
                </p>
              </div>
            </div>

            {session.status === "loading" ? (
              <p className="text-xs text-slate-400">Checking your session…</p>
            ) : (
              <>
                <div className="w-full [&_button]:w-full">
                  <AuthButton />
                </div>

                <section
                  id="worldid-verify"
                  data-testid="profile-worldid-verify"
                  aria-label="World ID human standing preview"
                  className="obsidian-tonal-well flex flex-col gap-2 rounded-xl p-3.5 text-left"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#FF3B9A]">
                      World ID human standing
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#38BDF8]">
                      Up to $15,000 human cap
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">
                    Sign in once with World ID to upgrade from Guest ($500 calm ceiling) to Verified Human standing.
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
                    className="inline-flex min-h-[48px] w-full items-center justify-center whitespace-nowrap rounded-full bg-rose-500 px-5 text-sm font-bold text-background transition hover:bg-rose-600"
                  >
                    Verify human standing →
                  </button>
                </section>

                <OpenInWorldApp
                  path="/profile"
                  testId="profile-open-in-wa"
                  label="Open TandaBill in World App →"
                  className="w-full rounded-full px-4 py-2 text-xs font-semibold"
                />

                <div className="flex flex-wrap gap-5 border-t border-slate-800/70 pt-3">
                  <Link
                    href="/proofs"
                    className="inline-flex min-h-[44px] items-center text-xs font-semibold text-sky-400 hover:text-sky-300"
                    data-testid="profile-proof-exit"
                  >
                    See settled bills →
                  </Link>
                  <Link
                    href="/#how-it-works"
                    className="inline-flex min-h-[44px] items-center text-xs font-semibold text-sky-400 hover:text-sky-300"
                    data-testid="profile-guide-exit"
                  >
                    How it works ↓
                  </Link>
                </div>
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
        <PersonalDossierDrawer
          walletAddress={myWallet}
          username={user?.username ?? null}
        />
        <h2
          data-testid="profile-group-grow"
          className="text-xs font-bold uppercase tracking-wider text-slate-400"
        >
          Grow Your Cap
        </h2>
        <section
          data-testid="tanda-poc-hub"
          aria-labelledby="tanda-poc-hub-heading"
          className="tb-instrument-card rounded-2xl border border-line bg-[#0B0B0F] px-4 py-4"
        >
          <h2
            id="tanda-poc-hub-heading"
            className="text-sm font-semibold text-foreground"
          >
            Proof-of-Contribution Hub
          </h2>
          <p className="mt-2 text-xs text-slate-400">
            The token behind trusted-circle tandas: savings reserves, HBS
            trust scores and river rewards. Non-gaming preview: nothing to
            buy, no points, no mint yet. Checkout settles in USDC or WLD.
          </p>
          <p className="mt-1 text-xs text-slate-300">
            $TANDA never buys or affects TandaHBS standing.
          </p>
          <Link
            href="/save"
            className="mt-2 inline-flex min-h-[44px] items-center text-sm font-bold text-sky-400 hover:underline"
            data-testid="tanda-poc-hub-save-link"
          >
            See your save position →
          </Link>
        </section>
        <div
          data-testid="profile-circles-link"
          className="obsidian-tonal-well flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs"
        >
          <span className="font-medium text-foreground">
            Circles: run group tandas with the people you trust
          </span>
          <Link
            href="/circles"
            className="inline-flex min-h-[44px] items-center font-bold text-sky-400 hover:underline"
          >
            Open Circles →
          </Link>
        </div>
        <h2
          data-testid="profile-group-community"
          className="text-xs font-bold uppercase tracking-wider text-slate-400"
        >
          Community &amp; Tools
        </h2>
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
            Every bill carries a 24h swarm response window: questions, disputes, and refund
            paths answered within a day. Protocol fee: $0.00.
          </p>
        </details>
        <details data-testid="profile-shipped-loops" className="tb-disclosure px-4 py-3">
          <summary className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-lg text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">You Said, We Shipped</summary>
          <ul className="mt-2 flex flex-col gap-2 text-xs text-slate-400">
            {SHIPPED_CE_LOOPS.map((loop) => (
              <li key={loop.id}>
                <strong className="text-slate-200">{loop.title}</strong>: {loop.summary}
              </li>
            ))}
          </ul>
        </details>
        <NotificationConsent />
        <ViewPermissions />
        <CommunityCard walletAddress={myWallet} />
        <CreditLine />
      </Page.Main>
    </Page>
  );
}

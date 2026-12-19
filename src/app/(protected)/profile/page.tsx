"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { Page } from "@/components/PageLayout";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { AuthButton } from "@/components/AuthButton";
import { UserInfo } from "@/components/UserInfo";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import { CreditLine } from "@/components/CreditLine";
import {
  V3BottomSheet,
  V3CompanionPill,
  V3Overline,
  V3SignalsSheetContent,
  V3TopBar,
} from "@/components/v3/V3Primitives";

type StandingSummary = {
  address?: string;
  worldHandle?: string | null;
  verified?: boolean;
  quarantined?: boolean;
  registryVeto?: boolean;
  band?: { id?: string; label?: string };
  trustScore100?: number;
  trustScore?: { score100?: number; ci90Halfwidth?: number };
  twoPartScore?: {
    part1WalletUsage?: { subcategories?: Array<{ score100?: number }> };
    part2TandaBillUsage?: { subcategories?: Array<{ score100?: number }> };
  };
  multichainScan?: {
    networks?: Array<{ chainId?: number; active?: boolean }>;
  };
};

type LedgerBill = {
  bill_id?: string;
  status?: string;
  amount_units?: string | number | null;
};

const VETO_LOWER = "0x098b716b8aaf21512996dc57eb0615e2383e2f96";
const FALLBACK_SHIELD_TARGET = "vitalik.eth";

function shortAddr(raw: string): string {
  return raw.length > 14 ? `${raw.slice(0, 6)}...${raw.slice(-4)}` : raw;
}

function ProfilePageInner() {
  const session = useSession();
  const searchParams = useSearchParams();
  const isAgentPersona = searchParams.get("persona")?.toLowerCase() === "agent";
  const user = session.data?.user as
    | { walletAddress?: string; username?: string }
    | undefined;
  const myWallet = user?.walletAddress ?? null;
  const target = myWallet ?? FALLBACK_SHIELD_TARGET;

  const [standing, setStanding] = useState<StandingSummary | null>(null);
  const [bills, setBills] = useState<LedgerBill[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/hbs-standing?q=${encodeURIComponent(target)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: StandingSummary | null) => {
        if (alive && d) setStanding(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [target]);

  useEffect(() => {
    if (!myWallet) return;
    let alive = true;
    fetch(`/api/bills-for?wallet=${encodeURIComponent(myWallet)}&live=1`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { bills?: LedgerBill[] } | null) => {
        if (alive && Array.isArray(d?.bills)) setBills(d.bills.slice(0, 5));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [myWallet]);

  const quarantined =
    standing?.quarantined === true ||
    standing?.registryVeto === true ||
    (standing?.address ?? target).toLowerCase() === VETO_LOWER;

  const score = quarantined
    ? 0
    : typeof standing?.trustScore100 === "number"
      ? standing.trustScore100
      : typeof standing?.trustScore?.score100 === "number"
        ? standing.trustScore.score100
        : 50;

  const bandId = standing?.band?.id ?? "B1";
  const displayName = user?.username
    ? `@${user.username}`
    : myWallet
      ? shortAddr(myWallet)
      : "TandaShield Preview";
  const trustUrl = `https://app.tandabill.world/trust/${encodeURIComponent(target)}`;
  const badgeUrl = `https://app.tandabill.world/api/badge/${encodeURIComponent(target)}`;
  const p1 = standing?.twoPartScore?.part1WalletUsage?.subcategories ?? [];
  const p2 = standing?.twoPartScore?.part2TandaBillUsage?.subcategories ?? [];
  const axisScores = quarantined
    ? [0, 0, 0, 0, 0, 0, 0, 0]
    : [
        p1[0]?.score100 ?? score,
        p1[1]?.score100 ?? score,
        p1[2]?.score100 ?? score,
        p1[3]?.score100 ?? score,
        p2[0]?.score100 ?? 50,
        p2[1]?.score100 ?? 50,
        p2[2]?.score100 ?? 50,
        p2[3]?.score100 ?? 50,
      ];
  const activeChainIds = (standing?.multichainScan?.networks ?? [])
    .filter((n) => n?.active && typeof n.chainId === "number")
    .map((n) => n.chainId as number);

  return (
    <Page>
      <Page.Header className="p-0">
        <V3TopBar
          title="Profile"
          subtitle="Tanda Shield Passport & History"
          endAdornment={
            <>
              <HeaderAccountPill hideUsername={false} />
              <UnifiedAuthDock variant="topbar" redirectPath="/profile" compact />
            </>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col pb-4 overscroll-none">
        <V3Overline first>Tanda Shield Passport · Standing</V3Overline>

        {/* Card 1: 3-Chamber Tanda Shield Passport Card */}
        <section
          data-testid="profile-passport-card"
          aria-label="Tanda Shield Passport"
          className="tb-v3-card space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[17px] font-semibold text-[#F8FAFC]">{displayName}</p>
              <p className="mt-0.5 text-[12px] text-[#8B95A8]">
                {quarantined
                  ? "Blocked ($0 Cap) · Quarantined"
                  : `Band ${bandId} · Standing · PoH · PoC`}
              </p>
            </div>
            <div className="text-right">
              <span
                className={`text-[36px] font-bold leading-none tabular-nums ${
                  quarantined ? "text-[#EF4444]" : "text-[#38BDF8]"
                }`}
              >
                {score}
              </span>
              <span className="ml-1 text-xs text-[#8B95A8]">/ 100</span>
            </div>
          </div>

          <img
            src={badgeUrl}
            width={380}
            height={88}
            loading="eager"
            fetchPriority="low"
            alt={`TandaHBS portable shield for ${displayName}`}
            data-testid="profile-passport-shield-img"
            className="h-auto w-full max-w-[380px] rounded-xl"
          />

          <div className="flex flex-col gap-2">
            {session.status === "authenticated" ? (
              <button
                type="button"
                data-cta=""
                data-testid="profile-share-trust-btn"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(trustUrl)
                    .then(() => setCopied(true))
                    .catch(() => {});
                }}
                className="flex min-h-[48px] w-full items-center justify-center rounded-full bg-[#EC4899] px-5 text-sm font-bold text-[#070B14] transition hover:brightness-110"
              >
                {copied ? "✓ Trust Link Copied" : "Share My Trust Link"}
              </button>
            ) : (
              <div className="w-full [&_button]:w-full" data-testid="profile-signed-out">
                <AuthButton />
              </div>
            )}

            <OpenInWorldApp
              path="/profile"
              testId="profile-open-in-wa"
              variant="quiet"
              label="Open TandaBill in World App →"
              className="w-full rounded-full px-4 py-1.5 text-xs font-semibold"
            />
          </div>

          {isAgentPersona && (
            <div
              data-testid="profile-agent-embed-box"
              className="tb-v3-divider space-y-2 pt-3 text-xs"
            >
              <p className="font-semibold text-[#F8FAFC]">Agent Embed Snippets</p>
              <pre className="overflow-x-auto rounded-xl bg-[#070B14] p-2.5 font-mono text-[11px] text-[#93C5FD]">
                {`[![TandaHBS Standing](${badgeUrl})](${trustUrl})`}
              </pre>
              <pre className="overflow-x-auto rounded-xl bg-[#070B14] p-2.5 font-mono text-[11px] text-[#93C5FD]">
                {`<a href="${trustUrl}"><img src="${badgeUrl}" width="380" height="88" alt="TandaHBS Standing" /></a>`}
              </pre>
            </div>
          )}

          {session.status === "authenticated" && (
            <div className="tb-v3-divider pt-3">
              <UserInfo />
            </div>
          )}
        </section>

        <V3Overline>My Split Ledger · World Chain 480</V3Overline>

        {/* Card 2: Personal Split Ledger + On-Demand Signal Sheet Trigger */}
        <section
          data-testid="profile-split-ledger"
          aria-label="My Split Ledger"
          className="tb-v3-card space-y-3"
        >
          {bills.length > 0 ? (
            <ul className="divide-y divide-white/[0.06]">
              {bills.map((b) => {
                const id = String(b.bill_id ?? "");
                const status = String(b.status ?? "open");
                return (
                  <li key={id} className="flex items-center justify-between gap-2 py-2.5 first:pt-0">
                    <Link
                      href={`/bills/${id}`}
                      className="font-mono text-[13px] font-semibold text-[#F8FAFC] hover:text-[#38BDF8]"
                    >
                      {shortAddr(id)}
                    </Link>
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-[#8B95A8]">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          status === "executed"
                            ? "bg-[#10B981]"
                            : status === "refunded"
                              ? "bg-[#38BDF8]"
                              : "bg-[#F59E0B]"
                        }`}
                        aria-hidden="true"
                      />
                      {status}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-[13px] text-[#8B95A8]">
              {session.status === "authenticated"
                ? "Your Needs Action, Active, and Settled splits appear here."
                : "Sign in to view your personal split history on World Chain."}
            </p>
          )}

          <div className="tb-v3-divider flex flex-wrap items-center justify-between gap-2 pt-3">
            <button
              type="button"
              data-tap-tight="true"
              data-testid="profile-inspect-signals-btn"
              onClick={() => setSheetOpen(true)}
              className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#38BDF8] hover:underline"
            >
              Inspect 8-Axis &amp; 6-Chain Signals
            </button>
            <Link
              href="/proofs"
              data-testid="profile-proof-exit"
              className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#8B95A8] hover:text-[#F8FAFC]"
            >
              Recent Proofs →
            </Link>
          </div>
          <div className="pt-1">
            <CreditLine />
          </div>
        </section>

        <V3CompanionPill
          href="https://tandabill.world/trust/"
          label="Developer Badges & 8-Axis Trust on tandabill.world ↗"
          testId="profile-companion-pill"
        />

        <V3BottomSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          title="8-Axis & 6-Chain Signals"
          testId="profile-signals-sheet"
        >
          <V3SignalsSheetContent
            subjectLabel={displayName}
            score100={score}
            quarantined={quarantined}
            axisScores={axisScores}
            activeChainIds={activeChainIds.length ? activeChainIds : [480]}
            companionHref={`https://tandabill.world/trust/?q=${encodeURIComponent(target)}`}
          />
        </V3BottomSheet>
      </Page.Main>
    </Page>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={null}>
      <ProfilePageInner />
    </Suspense>
  );
}

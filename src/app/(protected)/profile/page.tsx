"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { AuthButton } from "@/components/AuthButton";
import { UserInfo } from "@/components/UserInfo";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import { CreditLine } from "@/components/CreditLine";
import {
  AppTabShell,
  DetailSheet,
  InstrumentCard,
  MetricDisplay,
  V3CompanionPill,
  V3SignalsSheetContent,
} from "@/components/v3/V3Primitives";

type StandingSummary = {
  address?: string;
  worldHandle?: string | null;
  verified?: boolean;
  quarantined?: boolean;
  registryVeto?: boolean;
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
        if (alive && Array.isArray(d?.bills)) setBills(d.bills.slice(0, 4));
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
        : target === FALLBACK_SHIELD_TARGET
          ? 64
          : 50;

  const ciHalf =
    typeof standing?.trustScore?.ci90Halfwidth === "number"
      ? standing.trustScore.ci90Halfwidth
      : 4.3;
  const verifiedFloor = quarantined ? "0.0" : Math.max(0, score - ciHalf).toFixed(1);

  const displayName =
    user?.username
      ? `@${user.username}`
      : standing?.worldHandle ??
        (myWallet ? shortAddr(myWallet) : "Sample Passport");

  const badgePath = `/api/badge/${encodeURIComponent(target)}`;
  const badgeUrl = `https://app.tandabill.world${badgePath}`;
  const trustUrl = `https://app.tandabill.world/trust/${encodeURIComponent(target)}`;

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
    <AppTabShell
      title="Profile"
      subtitle="Your trust pass & split receipts"
      mainTestId="tab-profile"
    >
      {/* Card 1: Tanda Shield Pass */}
      <InstrumentCard testId="profile-passport-card" ariaLabel="Tanda Shield Pass">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-semibold leading-[22px] text-[#F5F7FA]">
              {displayName}
            </h2>
            <p className="mt-0.5 truncate text-[12px] text-[#94A0B8]">
              {myWallet ? shortAddr(myWallet) : "Sign in to load your pass"}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[#94A0B8]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${quarantined ? "bg-[#EF4444]" : "bg-[#10B981]"}`}
              aria-hidden="true"
            />
            {quarantined ? "Restricted" : "Verified"}
          </span>
        </div>

        <div className="mt-3">
          <MetricDisplay
            value={String(score)}
            suffix="/ 100"
            tone={quarantined ? "veto" : "zima"}
          />
        </div>

        <div className="mt-3 overflow-hidden rounded-xl">
          <img
            src={badgePath}
            width={380}
            height={88}
            loading="eager"
            fetchPriority="low"
            alt={`Tanda Shield pass for ${displayName}`}
            className="block h-auto w-full"
          />
        </div>

        <dl className="mt-3 divide-y divide-white/[0.06] text-[13px]">
          <div className="flex items-center justify-between py-2">
            <dt className="text-[#94A0B8]">Wallet Standing</dt>
            <dd className="font-medium tabular-nums text-[#F5F7FA]">
              Standing {score} · Floor {verifiedFloor}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2">
            <dt className="text-[#94A0B8]">World ID Verification</dt>
            <dd className="font-medium text-[#F5F7FA]">
              {standing?.verified ? "Verified human" : "Ready in World App"}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2">
            <dt className="text-[#94A0B8]">6-Chain Privacy Scan</dt>
            <dd className="font-medium text-[#F5F7FA]">Balances private</dd>
          </div>
        </dl>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-tap-tight="true"
            data-testid="profile-inspect-signals-btn"
            onClick={() => setSheetOpen(true)}
            className="v3-well-btn"
          >
            Inspect 8-Axis Radar
          </button>
          <button
            type="button"
            data-tap-tight="true"
            onClick={() => {
              void navigator.clipboard?.writeText(trustUrl).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="v3-well-btn"
          >
            {copied ? "Link Copied" : "Share Trust Link"}
          </button>
        </div>

        <div className="mt-2.5 flex flex-col gap-2">
          {session.status !== "authenticated" ? <AuthButton /> : <UserInfo />}
          <OpenInWorldApp
            path="/profile"
            testId="profile-open-in-wa"
            variant="quiet"
            label="Open TandaBill in World App →"
            className="v3-well-btn w-full"
          />
        </div>

        {isAgentPersona ? (
          <div
            data-testid="profile-agent-embed-box"
            className="v3-divider mt-3 space-y-2 pt-3 text-[12px]"
          >
            <p className="font-semibold text-[#F5F7FA]">Agent Embed Snippets</p>
            <pre className="v3-well overflow-x-auto p-2.5 font-mono text-[12px] text-[#38BDF8]">
              {`[![TandaHBS Standing](${badgeUrl})](${trustUrl})`}
            </pre>
            <pre className="v3-well overflow-x-auto p-2.5 font-mono text-[12px] text-[#38BDF8]">
              {`<a href="${trustUrl}"><img src="${badgeUrl}" width="380" height="88" alt="TandaHBS Standing" /></a>`}
            </pre>
          </div>
        ) : null}
      </InstrumentCard>

      {/* Card 2: Your Receipts */}
      <InstrumentCard testId="profile-split-ledger" ariaLabel="Your split receipts">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-[#F5F7FA]">Your Receipts</h2>
          <Link
            href="/proofs"
            data-testid="profile-proof-exit"
            className="text-[12px] font-semibold text-[#38BDF8]"
          >
            Latest proofs →
          </Link>
        </div>

        {bills.length > 0 ? (
          <ul className="divide-y divide-white/[0.06]">
            {bills.map((b) => {
              const id = String(b.bill_id ?? "");
              const status = String(b.status ?? "open");
              return (
                <li key={id} className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                  <Link
                    href={`/bills/${id}`}
                    className="font-mono text-[14px] font-medium text-[#F5F7FA] hover:text-[#38BDF8]"
                  >
                    {shortAddr(id)}
                  </Link>
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-[#94A0B8]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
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
          <p className="text-[14px] text-[#94A0B8]">
            {session.status === "authenticated"
              ? "Your split receipts appear here once created."
              : "Sign in to view your split history."}
          </p>
        )}

        <div className="v3-divider mt-3 flex flex-wrap items-center justify-between gap-2 pt-2">
          <V3CompanionPill
            href="https://tandabill.world/trust/"
            label="Details on tandabill.world ↗"
            testId="profile-companion-pill"
          />
          <CreditLine />
        </div>
      </InstrumentCard>

      <DetailSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Standing Signals"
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
      </DetailSheet>
    </AppTabShell>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={null}>
      <ProfilePageInner />
    </Suspense>
  );
}

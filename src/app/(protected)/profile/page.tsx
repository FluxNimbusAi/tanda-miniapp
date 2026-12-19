"use client";

import { Suspense, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { formatUnits, getAddress, isAddress } from "viem";
import { AuthButton } from "@/components/AuthButton";
import { UserInfo } from "@/components/UserInfo";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import { CreditLine } from "@/components/CreditLine";
import snapshot480 from "@/data/bill_snapshot_480.json";
import {
  SEEDED_MORPHO_SNAPSHOT,
  extractMorphoRates,
  type MorphoRatePayload,
} from "@/lib/morphoRateSsot";
import {
  PINNED_SAVE_VAULTS_480,
  readSaveVaultPositions,
  type SaveVaultPosition,
} from "@/lib/morphoSaveWrite";
import {
  AppTabShell,
  DetailSheet,
  InstrumentCard,
  MetricDisplay,
  V3CompanionPill,
  V3SignalsSheetContent,
} from "@/components/v3/V3Primitives";
import { ProfileSessionContext } from "./ProfileSessionContext";

type StandingSummary = {
  address?: string;
  worldHandle?: string | null;
  verified?: boolean;
  quarantined?: boolean;
  registryVeto?: boolean;
  trustScore100?: number;
  band?: { id?: string; label?: string };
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
const SNAPSHOT_TOTAL = snapshot480.bills.length;
const SNAPSHOT_RESOLVED = snapshot480.bills.filter(
  (b) => b.status === "executed" || b.status === "refunded",
).length;

function shortAddr(raw: string): string {
  return raw.length > 14 ? `${raw.slice(0, 6)}...${raw.slice(-4)}` : raw;
}

function fmtBal(raw: bigint, decimals: number, symbol: "USDC" | "WLD"): string {
  const num = Number(formatUnits(raw, decimals));
  if (!Number.isFinite(num)) return symbol === "USDC" ? "$0.00" : "0.00 WLD";
  return symbol === "USDC" ? `$${num.toFixed(2)}` : `${num.toFixed(2)} WLD`;
}

function readPillScore(wallet: string): number | null {
  try {
    const raw = window.sessionStorage.getItem(`tandahbs:pill:${wallet.toLowerCase()}`);
    if (!raw) return null;
    const cached = JSON.parse(raw) as { score?: unknown; ts?: unknown };
    if (
      typeof cached?.score !== "number" ||
      !Number.isFinite(cached.score) ||
      typeof cached?.ts !== "number" ||
      Date.now() - cached.ts > 10 * 60 * 1000
    ) {
      return null;
    }
    return cached.score;
  } catch {
    return null;
  }
}

function writePillScore(wallet: string, score100: number, bandId: string | null) {
  try {
    window.sessionStorage.setItem(
      `tandahbs:pill:${wallet.toLowerCase()}`,
      JSON.stringify({ score: score100, band: bandId, ts: Date.now() }),
    );
  } catch {
    /* storage unavailable */
  }
}

function ProfilePageInner() {
  const session = useSession();
  const serverSession = useContext(ProfileSessionContext);
  const searchParams = useSearchParams();
  const isAgentPersona = searchParams.get("persona")?.toLowerCase() === "agent";
  const user = session.data?.user as
    | { walletAddress?: string; username?: string }
    | undefined;
  const rawWallet = (user?.walletAddress ?? serverSession.walletAddress ?? "").trim();
  const effUsername = (user?.username ?? serverSession.username ?? "").trim() || null;
  const validWallet = rawWallet && isAddress(rawWallet) ? getAddress(rawWallet) : null;
  const badgeTarget = validWallet ?? FALLBACK_SHIELD_TARGET;

  const [standing, setStanding] = useState<StandingSummary | null>(null);
  const [cachedSelfScore, setCachedSelfScore] = useState<number | null>(null);
  const [bills, setBills] = useState<LedgerBill[]>([]);
  const [morpho, setMorpho] = useState<MorphoRatePayload>(SEEDED_MORPHO_SNAPSHOT);
  const [positions, setPositions] = useState<{
    usdc: SaveVaultPosition;
    wld: SaveVaultPosition;
  } | null>(null);
  const [badgeSrc, setBadgeSrc] = useState(`/api/badge/${encodeURIComponent(badgeTarget)}`);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setBadgeSrc(`/api/badge/${encodeURIComponent(badgeTarget)}`);
  }, [badgeTarget]);

  useEffect(() => {
    if (!validWallet) {
      setCachedSelfScore(null);
      return;
    }
    setCachedSelfScore(readPillScore(validWallet));
    const onSelfStanding = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as
        | { address?: string; score100?: number; bandId?: string | null }
        | undefined;
      if (!detail?.address || detail.address.toLowerCase() !== validWallet.toLowerCase()) return;
      if (typeof detail.score100 === "number" && Number.isFinite(detail.score100)) {
        setCachedSelfScore(detail.score100);
        writePillScore(
          validWallet,
          detail.score100,
          typeof detail.bandId === "string" && detail.bandId.trim() ? detail.bandId.trim() : null,
        );
      }
    };
    window.addEventListener("tandahbs:self-standing", onSelfStanding);
    return () => window.removeEventListener("tandahbs:self-standing", onSelfStanding);
  }, [validWallet]);

  useEffect(() => {
    let alive = true;
    const url = validWallet
      ? `/api/hbs-standing?address=${encodeURIComponent(validWallet)}&requester=${encodeURIComponent(validWallet)}`
      : `/api/hbs-standing?q=${encodeURIComponent(badgeTarget)}`;
    fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: StandingSummary | null) => {
        if (!alive || !d) return;
        setStanding(d);
        if (validWallet && d.address && d.address.toLowerCase() === validWallet.toLowerCase()) {
          const nextScore =
            typeof d.trustScore100 === "number"
              ? d.trustScore100
              : typeof d.trustScore?.score100 === "number"
                ? d.trustScore.score100
                : null;
          if (nextScore !== null && Number.isFinite(nextScore)) {
            const nextBand = typeof d.band?.id === "string" && d.band.id.trim() ? d.band.id.trim() : null;
            setCachedSelfScore(nextScore);
            writePillScore(validWallet, nextScore, nextBand);
            window.dispatchEvent(
              new CustomEvent("tandahbs:self-standing", {
                detail: { address: validWallet, score100: nextScore, bandId: nextBand },
              }),
            );
          }
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [badgeTarget, validWallet]);

  useEffect(() => {
    let alive = true;
    fetch("/api/morpho-save", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: MorphoRatePayload | null) => {
        if (alive && d && Array.isArray(d.vaults) && d.vaults.length > 0) setMorpho(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!validWallet) {
      setBills([]);
      setPositions(null);
      return;
    }
    let alive = true;
    fetch(`/api/bills-for?wallet=${encodeURIComponent(validWallet)}&live=1`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { bills?: LedgerBill[] } | null) => {
        if (alive && Array.isArray(d?.bills)) setBills(d.bills.slice(0, 4));
      })
      .catch(() => {});
    readSaveVaultPositions(validWallet)
      .then((res) => {
        if (alive && res.ok) setPositions({ usdc: res.usdc, wld: res.wld });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [validWallet]);

  // Guard against stale standing from a previous subject during session hydration.
  const activeStanding =
    validWallet &&
    standing?.address &&
    standing.address.toLowerCase() !== validWallet.toLowerCase()
      ? null
      : standing;

  const quarantined =
    activeStanding?.quarantined === true ||
    activeStanding?.registryVeto === true ||
    (activeStanding?.address ?? badgeTarget).toLowerCase() === VETO_LOWER;

  const score = quarantined
    ? 0
    : typeof activeStanding?.trustScore100 === "number"
      ? activeStanding.trustScore100
      : typeof activeStanding?.trustScore?.score100 === "number"
        ? activeStanding.trustScore.score100
        : validWallet && cachedSelfScore !== null
          ? cachedSelfScore
          : badgeTarget === FALLBACK_SHIELD_TARGET
            ? 64
            : 50;

  const ciHalf =
    typeof activeStanding?.trustScore?.ci90Halfwidth === "number"
      ? activeStanding.trustScore.ci90Halfwidth
      : 4.3;
  const verifiedFloor = quarantined ? "0.0" : Math.max(0, score - ciHalf).toFixed(1);

  const displayName = effUsername
    ? `@${effUsername}`
    : activeStanding?.worldHandle ??
      (validWallet ? "Connected Passport" : "Sample Passport");

  const badgePath = `/api/badge/${encodeURIComponent(badgeTarget)}`;
  const badgeUrl = `https://app.tandabill.world${badgePath}`;
  const trustUrl = `https://app.tandabill.world/trust/${encodeURIComponent(badgeTarget)}`;

  const p1 = activeStanding?.twoPartScore?.part1WalletUsage?.subcategories ?? [];
  const p2 = activeStanding?.twoPartScore?.part2TandaBillUsage?.subcategories ?? [];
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
  const activeChainIds = (activeStanding?.multichainScan?.networks ?? [])
    .filter((n) => n?.active && typeof n.chainId === "number")
    .map((n) => n.chainId as number);

  const { usdcApy, wldApy } = extractMorphoRates(morpho);
  const usdcRate = usdcApy !== null ? `${usdcApy.toFixed(2)}%` : "7.36%";
  const wldRate = wldApy !== null ? `${wldApy.toFixed(2)}%` : "1.42%";

  const walletAuthed =
    (session.status === "authenticated" || Boolean(serverSession.walletAddress)) &&
    validWallet !== null;
  const worldIdVerified = Boolean(effUsername || activeStanding?.worldHandle);
  const pohVerified = activeStanding?.verified === true;

  return (
    <AppTabShell
      title="Profile"
      subtitle="TandaHBS, TandaBill, and TandaSave"
      mainTestId="tab-profile"
    >
      {/* Card 1: TandaHBS Trust Passport (Bitcoin Orange) */}
      <InstrumentCard testId="profile-passport-card" ariaLabel="TandaHBS Trust Passport">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F7931A]">
              TandaHBS · Trust Passport
            </p>
            <h2 className="mt-0.5 truncate text-[16px] font-semibold leading-[22px] text-[#FFFFFF]">
              {displayName}
            </h2>
            {!validWallet ? (
              <p className="mt-0.5 truncate text-[12px] text-[#94A3B8]">
                Sign in to load your pass
              </p>
            ) : null}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[#94A3B8]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${quarantined ? "bg-[#EF4444]" : "bg-[#10B981]"}`}
              aria-hidden="true"
            />
            {quarantined ? "Restricted" : "Ready"}
          </span>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-3">
          <MetricDisplay
            value={String(score)}
            suffix="/ 100"
            tone={quarantined ? "veto" : "primary"}
          />
          <span className="text-[12px] font-medium tabular-nums text-[#94A3B8]">
            Floor {verifiedFloor} · 6 chains private
          </span>
        </div>

        <div className="mt-3 aspect-[380/88] w-full overflow-hidden rounded-xl bg-[#070B14]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={badgeSrc}
            width={380}
            height={88}
            loading="eager"
            fetchPriority="low"
            data-testid="profile-pass-badge-img"
            alt={`TandaHBS Shield pass for ${displayName}`}
            onError={() => {
              const fallback = `/api/badge/${FALLBACK_SHIELD_TARGET}`;
              if (badgeSrc !== fallback) setBadgeSrc(fallback);
            }}
            className="block h-full w-full object-contain"
          />
        </div>

        {/* 3-Row Auth & Humanity Matrix */}
        <dl
          data-testid="profile-auth-matrix"
          className="mt-3 divide-y divide-white/[0.06] text-[13px]"
        >
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-[#94A3B8]">1. Wallet Session</dt>
            <dd className="inline-flex items-center gap-1.5 font-medium text-[#FFFFFF]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${walletAuthed ? "bg-[#10B981]" : "bg-[#EAB308]"}`}
                aria-hidden="true"
              />
              {walletAuthed ? `EVM SIWE · ${shortAddr(validWallet)}` : "EVM SIWE or World App"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-[#94A3B8]">2. World ID Link</dt>
            <dd className="inline-flex items-center gap-1.5 font-medium text-[#FFFFFF]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${worldIdVerified ? "bg-[#10B981]" : "bg-[#EAB308]"}`}
                aria-hidden="true"
              />
              {worldIdVerified ? "Linked" : "Link in World App"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-[#94A3B8]">3. Proof of Humanity</dt>
            <dd className="inline-flex items-center gap-1.5 font-medium tabular-nums text-[#FFFFFF]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${pohVerified ? "bg-[#10B981]" : "bg-[#EAB308]"}`}
                aria-hidden="true"
              />
              {pohVerified ? "Verified $50 to $15,000" : "Guest $25 to $500"}
            </dd>
          </div>
        </dl>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-tap-tight="true"
            data-testid="profile-inspect-signals-btn"
            data-pillar="tandahbs"
            onClick={() => setSheetOpen(true)}
            className="v3-btn-hbs min-h-[44px] w-full rounded-xl px-2.5 text-[13px]"
          >
            TandaHBS Radar
          </button>
          <button
            type="button"
            data-tap-tight="true"
            onClick={() => {
              void navigator.clipboard?.writeText(trustUrl).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="v3-btn-hbs-tint min-h-[44px] w-full rounded-xl px-2.5 text-[13px]"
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
            <p className="font-semibold text-[#FFFFFF]">Agent Embed Snippets</p>
            <pre className="v3-well overflow-x-auto p-2.5 font-mono text-[12px] text-[#F7931A]">
              {`[![TandaHBS Standing](${badgeUrl})](${trustUrl})`}
            </pre>
            <pre className="v3-well overflow-x-auto p-2.5 font-mono text-[12px] text-[#F7931A]">
              {`<a href="${trustUrl}"><img src="${badgeUrl}" width="380" height="88" alt="TandaHBS Standing" /></a>`}
            </pre>
          </div>
        ) : null}
      </InstrumentCard>

      {/* Card 2: TandaBill Active Splits & Receipts (Barbie Pink) */}
      <InstrumentCard
        id="splits"
        testId="profile-split-ledger"
        ariaLabel="TandaBill active splits and receipts"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#EC4899]">
              TandaBill · Active Splits &amp; Receipts
            </p>
            <h2 className="mt-0.5 text-[16px] font-semibold text-[#FFFFFF]">
              Split Ledger
            </h2>
          </div>
          <Link
            href="/proofs"
            data-testid="profile-proof-exit"
            data-pillar="tandabill"
            className="shrink-0 text-[12px] font-semibold text-[#EC4899] hover:underline"
          >
            TandaBill Proofs →
          </Link>
        </div>

        {bills.length > 0 ? (
          <ul className="divide-y divide-white/[0.06]">
            {bills.map((b) => {
              const id = String(b.bill_id ?? "");
              const status = String(b.status ?? "open");
              return (
                <li
                  key={id}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <Link
                    href={`/bills/${id}`}
                    className="font-mono text-[14px] font-medium text-[#F1F5F9] hover:text-[#EC4899]"
                  >
                    {shortAddr(id)}
                  </Link>
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-[#94A3B8]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        status === "executed"
                          ? "bg-[#10B981]"
                          : status === "refunded"
                            ? "bg-[#38BDF8]"
                            : "bg-[#EAB308]"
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
          <div className="v3-well flex items-center justify-between gap-2 px-3 py-2.5 text-[12px]">
            <span className="text-[#94A3B8]">
              {walletAuthed
                ? "No personal splits yet · Chain-480 ledger live"
                : "Chain-480 verified escrow ledger"}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-[#FFFFFF]">
              {SNAPSHOT_TOTAL} indexed · {SNAPSHOT_RESOLVED} resolved
            </span>
          </div>
        )}

        <div className="mt-3">
          <Link
            href="/create"
            data-pillar="tandabill"
            className="v3-btn-pink-tint inline-flex min-h-[44px] w-full items-center justify-center rounded-xl text-[13px]"
          >
            New TandaBill Split →
          </Link>
        </div>
      </InstrumentCard>

      {/* Card 3: TandaSave Reserves & $TANDA (Zima Blue) */}
      <InstrumentCard
        id="reserves"
        testId="profile-reserves-card"
        ariaLabel="TandaSave reserves and TANDA status"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#38BDF8]">
              TandaSave · Reserves &amp; $TANDA
            </p>
            <h2 className="mt-0.5 text-[16px] font-semibold text-[#FFFFFF]">
              Vault Balances
            </h2>
          </div>
          <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[#38BDF8]">
            {usdcRate} USDC · {wldRate} WLD
          </span>
        </div>

        <dl className="mt-3 divide-y divide-white/[0.06] text-[13px]">
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-[#94A3B8]">USDC Re7 Vault</dt>
            <dd className="font-semibold tabular-nums text-[#FFFFFF]">
              {positions
                ? fmtBal(positions.usdc.totalPositionAssets, PINNED_SAVE_VAULTS_480.USDC.decimals, "USDC")
                : walletAuthed
                  ? "$0.00"
                  : "Sign in to load"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-[#94A3B8]">WLD Re7 Vault</dt>
            <dd className="font-semibold tabular-nums text-[#FFFFFF]">
              {positions
                ? fmtBal(positions.wld.totalPositionAssets, PINNED_SAVE_VAULTS_480.WLD.decimals, "WLD")
                : walletAuthed
                  ? "0.00 WLD"
                  : "Sign in to load"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-[#94A3B8]">$TANDA Community River</dt>
            <dd className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#EAB308]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EAB308]" aria-hidden="true" />
              Phase 1 Off-Chain Active
            </dd>
          </div>
        </dl>

        <p className="mt-2 text-[12px] text-[#94A3B8]">
          Phase 2 token contracts remain PAUSED_NO_GO. Zero purchase or checkout fee.
        </p>

        <div className="mt-3">
          <Link
            href="/save"
            data-pillar="tandasave"
            className="v3-btn-zima-tint inline-flex min-h-[44px] w-full items-center justify-center rounded-xl text-[13px]"
          >
            Open TandaSave →
          </Link>
        </div>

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
        title="TandaHBS Signals"
        testId="profile-signals-sheet"
      >
        <V3SignalsSheetContent
          subjectLabel={displayName}
          score100={score}
          quarantined={quarantined}
          axisScores={axisScores}
          activeChainIds={activeChainIds.length ? activeChainIds : [480]}
          companionHref={`https://tandabill.world/trust/?q=${encodeURIComponent(badgeTarget)}`}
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

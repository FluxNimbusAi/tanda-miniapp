"use client";

import { Suspense, useContext, useEffect, useState } from "react";

const stripEnsTld = (v: string): string =>
  v.startsWith('@') && v.toLowerCase().endsWith('.eth') ? v.slice(1) : v;

const RIGHT_ARROW_SVG = (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="inline-block shrink-0" stroke="currentColor" strokeWidth="1.5">
    <path d="M2.5 6h7m0 0L7 3.5m2.5 2.5L7 8.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const NE_ARROW_SVG = (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="inline-block shrink-0" stroke="currentColor" strokeWidth="1.5">
    <path d="M3.5 8.5l5-5m0 0h-4m4 0v4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { formatUnits, getAddress } from "viem";
import { UserInfo } from "@/components/UserInfo";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import { SignInModal } from "@/components/UnifiedAuthDock";
import { Verify } from "@/components/Verify";
import { CreditLine } from "@/components/CreditLine";
import snapshot480 from "@/data/bill_snapshot_480.json";
import {
  extractMorphoRates,
  fetchMorphoRatesClient,
  getLatestMorphoSnapshot,
  subscribeMorphoRates,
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
  V3SignalsSheetContent,
} from "@/components/v3/V3Primitives";
import { ReserveContractProofDrawer } from "@/components/ReserveDesk/ReserveContractProofDrawer";
import {
  extractSelfScore100,
  readSelfPillScore,
  readSelfStandingSwr,
  writeSelfPillScore,
  writeSelfStandingSwr,
  type SelfStandingSwrPayload,
} from "@/lib/selfStandingSwr";
import { ProfileSessionContext } from "./ProfileSessionContext";


type StandingSummary = SelfStandingSwrPayload;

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
  const validWallet = /^0x[0-9a-fA-F]{40}$/.test(rawWallet)
    ? getAddress(rawWallet.toLowerCase())
    : null;
  const badgeTarget = validWallet ?? FALLBACK_SHIELD_TARGET;

  const [standing, setStanding] = useState<StandingSummary | null>(null);
  const [cachedSelfScore, setCachedSelfScore] = useState<number | null>(null);
  const [bills, setBills] = useState<LedgerBill[]>([]);
  const [morpho, setMorpho] = useState<MorphoRatePayload>(() => getLatestMorphoSnapshot());
  const [positions, setPositions] = useState<{
    usdc: SaveVaultPosition;
    wld: SaveVaultPosition;
  } | null>(null);
  const [badgeSrc, setBadgeSrc] = useState(`/api/badge/${encodeURIComponent(badgeTarget)}`);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [exitSheetOpen, setExitSheetOpen] = useState(false);
  const [cashoutSheetOpen, setCashoutSheetOpen] = useState(false);
  const [withdrawSheetOpen, setWithdrawSheetOpen] = useState(false);
  const [pocLedgerOpen, setPocLedgerOpen] = useState(false);
  const [contractProofOpen, setContractProofOpen] = useState(false);
  const [copied, setCopied] = useState(false);
const [signInOpen, setSignInOpen] = useState(false);
const [localPohVerified, setLocalPohVerified] = useState(false);

  useEffect(() => {
    setBadgeSrc(`/api/badge/${encodeURIComponent(badgeTarget)}`);
  }, [badgeTarget]);

  useEffect(() => {
    if (!validWallet) {
      setCachedSelfScore(null);
      return;
    }
    const swr = readSelfStandingSwr(validWallet);
    if (swr) setStanding(swr);
    setCachedSelfScore(readSelfPillScore(validWallet) ?? extractSelfScore100(swr));
    const onSelfStanding = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as
        | { address?: string; score100?: number; bandId?: string | null; standing?: StandingSummary }
        | undefined;
      if (!detail?.address || detail.address.toLowerCase() !== validWallet.toLowerCase()) return;
      if (detail.standing) {
        setStanding(detail.standing);
      }
      if (typeof detail.score100 === "number" && Number.isFinite(detail.score100)) {
        setCachedSelfScore(detail.score100);
        writeSelfPillScore(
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
          const nextScore = extractSelfScore100(d);
          if (nextScore !== null) {
            setCachedSelfScore(nextScore);
            writeSelfStandingSwr(validWallet, d);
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
    const unsub = subscribeMorphoRates((d) => {
      if (alive) setMorpho(d);
    });
    fetchMorphoRatesClient()
      .then((d: MorphoRatePayload) => {
        if (alive && d && Array.isArray(d.vaults) && d.vaults.length > 0) setMorpho(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    const checkPohVerified = () => {
      const isVerified = localStorage.getItem("tanda:worldid-verified") === "1" || document.cookie.includes("tanda_poh=1");
      setLocalPohVerified(isVerified);
    };
    
    checkPohVerified();
    window.addEventListener("tanda:poh-updated", checkPohVerified);
    return () => window.removeEventListener("tanda:poh-updated", checkPohVerified);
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
  // Pass #59: World ID Link and PoH rows are session bound. A signed out
  // visitor never inherits a preview or cached subject's linked state.
  const worldIdVerified = walletAuthed && Boolean(effUsername || activeStanding?.worldHandle);
  const pohVerified = walletAuthed && (activeStanding?.verified === true || localPohVerified);

  return (
    <AppTabShell
      title="Profile"
      subtitle="TandaHBS, TandaBill, and TandaSave"
      mainTestId="tab-profile"
    >
      {/* Card 1: TandaHBS Trust Passport (Bitcoin Orange) */}
      <InstrumentCard id="standing-statement" testId="profile-passport-card" ariaLabel="TandaHBS Trust Passport">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F7931A]">
              TandaHBS · Trust Passport
            </p>
            <h2 className="mt-0.5 truncate text-[16px] font-semibold leading-[22px] text-[#FFFFFF]">
              {stripEnsTld(displayName)}
            </h2>
            {!validWallet ? (
              <p className="mt-0.5 truncate text-[12px] text-[#94A3B8]">
                Sign in to load your pass
              </p>
            ) : null}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[#94A3B8]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${quarantined ? "bg-[#F7931A]" : "bg-[#F7931A]"}`}
              aria-hidden="true"
            />
            {quarantined ? "Restricted" : "Ready"}
          </span>
        </div>

        <div className="mt-2 flex items-baseline justify-between gap-3">
          <MetricDisplay
            value={String(score)}
            suffix="/ 100"
            tone={quarantined ? "veto" : "primary"}
          />
          <span className="text-[12px] font-medium tabular-nums text-[#94A3B8]">
            Floor {verifiedFloor} · 6 chains private
          </span>
        </div>

        <div className="mt-2 aspect-[380/88] w-full overflow-hidden rounded-[14px] bg-[#171E2C]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={badgeSrc}
            width={380}
            height={88}
            loading="eager"
            fetchPriority="low"
            data-testid="profile-pass-badge-img"
            alt={`TandaHBS Shield pass for ${stripEnsTld(displayName)}`}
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
          className="mt-2 divide-y divide-white/[0.06] text-[13px]"
        >
          <div className="flex items-center justify-between gap-2 py-1.5">
            <dt className="text-[#94A3B8]">1. Wallet Session</dt>
            <dd className="inline-flex items-center gap-1.5 font-medium text-[#FFFFFF]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${walletAuthed ? "bg-[#F7931A]" : "bg-[#F7931A]"}`}
                aria-hidden="true"
              />
              {walletAuthed ? `EVM SIWE · ${shortAddr(validWallet)}` : "EVM SIWE or World App"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-1.5">
            <dt className="text-[#94A3B8]">2. World ID Link</dt>
            <dd className="inline-flex items-center gap-1.5 font-medium text-[#FFFFFF]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${worldIdVerified ? "bg-[#F7931A]" : "bg-[#F7931A]"}`}
                aria-hidden="true"
              />
              <span data-testid="profile-worldid-link-state">{worldIdVerified ? "Linked" : walletAuthed ? "Link in World App" : "Sign in to link"}</span>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-1.5">
            <dt className="text-[#94A3B8]">3. Proof of Humanity</dt>
            <dd className="inline-flex items-center gap-1.5 font-medium tabular-nums text-[#FFFFFF]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${pohVerified ? "bg-[#F7931A]" : "bg-[#F7931A]"}`}
                aria-hidden="true"
              />
              {pohVerified ? "Verified $50 to $15,000" : "Guest $25 to $500"}
            </dd>
          </div>
        </dl>

        <div className="mt-2 grid grid-cols-2 gap-2">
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

        <div className="mt-2 flex flex-col gap-1.5">
          {session.status !== "authenticated" ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="profile-signin-btn"
                  onClick={() => setSignInOpen(true)}
                  style={{ border: "1.5px solid #94A3B8" }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#171E2C] px-2.5 text-[12px] font-bold text-[#F8FAFC]"
                >
                  Connect Wallet
                </button>
                <Verify
                  action="tanda_bill_settlement"
                  compact
                  buttonLabel="Verify World ID PoH"
                  buttonClassName="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#F7931A] bg-[#171E2C] px-2.5 text-[12px] font-semibold text-[#F8FAFC]"
                  onVerified={(ok) => {
                    if (!ok) return;
                    try {
                      localStorage.setItem("tanda:worldid-verified", "1");
                      document.cookie = "tanda_poh=1; Max-Age=2592000; Path=/; SameSite=Lax";
                      window.dispatchEvent(new Event("tanda:poh-updated"));
                      window.dispatchEvent(new Event("storage"));
                    } catch {}
                    setLocalPohVerified(true);
                  }}
                />
              </div>
              <SignInModal open={signInOpen} redirectPath="/profile" onClose={() => setSignInOpen(false)} />
            </>
          ) : (
            <UserInfo />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <OpenInWorldApp
              path="/profile"
              testId="profile-open-in-wa"
              appId="app_e691f66620f3537878f639160a0e31f7"
              variant="quiet"
              label="Open in World App"
              className="text-[11px] font-medium text-[#94A3B8] hover:text-[#38BDF8]"
            />
          </div>
          {walletAuthed ? (
            <button
              type="button"
              data-tap-tight="true"
              data-testid="profile-exit-session-btn"
              onClick={() => setExitSheetOpen(true)}
              className="v3-well-btn min-h-[44px] w-full text-[12px] font-medium text-[#94A3B8] hover:text-[#EC4899]"
            >
              Exit and Clear Session
            </button>
          ) : null}
        </div>

          <div id="worldid-verify" data-testid="profile-worldid-verify-anchor" className="mt-1.5 flex items-center justify-between gap-2 text-[12px]">
            {walletAuthed && !pohVerified ? (
              <Verify action="tanda_bill_settlement" compact onVerified={(ok) => { if (!ok) return; try { localStorage.setItem("tanda:worldid-verified", "1"); document.cookie = "tanda_poh=1; Max-Age=2592000; Path=/; SameSite=Lax"; window.dispatchEvent(new Event("tanda:poh-updated")); } catch {} setLocalPohVerified(true); }} />
            ) : pohVerified ? (
              <span className="text-[#10B981]">World ID Verified</span>
            ) : (
              <span className="text-[#94A3B8]">World ID ready above or after sign in</span>
            )}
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

        <details
          data-testid="profile-earned-steward-drawer"
          className="v3-well mt-2 rounded-xl px-3 py-1.5 text-[12px]"
        >
          <summary className="cursor-pointer font-semibold text-[#F1F5F9]">
            Earned Steward · Verified Work
          </summary>
          <p className="mt-1.5 text-[11px] leading-[16px] text-[#94A3B8]">
            Earned through verified completions; cannot be bought or transferred.
          </p>
          <a
            href="https://tandabill.world/proofs/#pipeline"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="profile-community-work-board-link"
            className="mt-1.5 inline-flex min-h-[44px] items-center text-[12px] font-medium text-[#38BDF8] hover:underline"
          >
            Open Community Work Board {NE_ARROW_SVG}
          </a>
        </details>
      </InstrumentCard>

      {/* Card 2: TandaBill Active Splits & Receipts (Barbie Pink) */}
      <InstrumentCard
        id="splits"
        testId="profile-split-ledger"
        ariaLabel="TandaBill active splits and receipts"
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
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
            TandaBill Proofs {RIGHT_ARROW_SVG}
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
                          ? "bg-[#F7931A]"
                          : status === "refunded"
                            ? "bg-[#38BDF8]"
                            : "bg-[#F7931A]"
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
          <div className="v3-well flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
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

        <div className="mt-2 grid grid-cols-2 gap-2">
          <Link
            href="/create"
            data-pillar="tandabill"
            className="v3-btn-pink-tint inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-2 text-[12px] font-semibold"
          >
            New TandaBill Split {RIGHT_ARROW_SVG}
          </Link>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="profile-cashout-splits-btn"
            data-pillar="tandabill"
            onClick={() => setCashoutSheetOpen(true)}
            className="v3-btn-pink-tint inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-2 text-[12px] font-semibold"
          >
            Cash Out All Splits
          </button>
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
                {"TandaSave\u00A0\u00B7\u00A0Reserves"}
              </p>
              <h2 className="mt-0.5 text-[16px] font-semibold text-[#FFFFFF]">
                Vault Balances
              </h2>
            </div>
          </div>
          <span className="block w-full text-[12px] font-semibold tabular-nums text-[#38BDF8]">
            {usdcRate} USDC · {wldRate} WLD
          </span>

        <dl className="mt-1.5 divide-y divide-white/[0.06] text-[13px]">
          <div className="flex items-center justify-between gap-2 py-1">
            <dt className="text-[#94A3B8]">USDC Re7 Vault</dt>
            <dd className="font-semibold tabular-nums text-[#FFFFFF]">
              {positions
                ? fmtBal(positions.usdc.totalPositionAssets, PINNED_SAVE_VAULTS_480.USDC.decimals, "USDC")
                : walletAuthed
                  ? "$0.00"
                  : "Sign in to load"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-1">
            <dt className="text-[#94A3B8]">WLD Re7 Vault</dt>
            <dd className="font-semibold tabular-nums text-[#FFFFFF]">
              {positions
                ? fmtBal(positions.wld.totalPositionAssets, PINNED_SAVE_VAULTS_480.WLD.decimals, "WLD")
                : walletAuthed
                  ? "0.00 WLD"
                  : "Sign in to load"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-1">
            <dt className="text-[#94A3B8]">Community River</dt>
            <dd className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#F7931A]">
                Phase 1 Off-Chain Ledger (No Token Live)
              </span>
              <button
                type="button"
                data-tap-tight="true"
                data-testid="profile-poc-ledger-btn"
                onClick={() => setPocLedgerOpen(true)}
                className="text-[11px] font-semibold text-[#38BDF8] hover:underline"
              >
                View PoC Receipts
              </button>
            </dd>
          </div>
        </dl>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <Link
            href="/save"
            data-pillar="tandasave"
            className="v3-btn-zima-tint inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-2 text-[12px] font-semibold"
          >
            Open TandaSave {RIGHT_ARROW_SVG}
          </Link>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="profile-withdraw-reserves-btn"
            data-pillar="tandasave"
            onClick={() => setWithdrawSheetOpen(true)}
            className="v3-btn-zima-tint inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-2 text-[12px] font-semibold"
          >
            Withdraw All Reserves
          </button>
        </div>

        <div className="v3-divider mt-1.5 flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            data-testid="profile-companion-pill"
            data-tap-tight="true"
            className="gap-1 rounded-xl px-2 inline-flex min-h-[44px] items-center text-[12px] font-semibold text-[#38BDF8] hover:underline"
            onClick={() => setContractProofOpen(true)}
          >
            Reserve &amp; Contract Proof {RIGHT_ARROW_SVG}
          </button>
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
          subjectLabel={stripEnsTld(displayName)}
          score100={score}
          quarantined={quarantined}
          axisScores={axisScores}
          activeChainIds={activeChainIds.length ? activeChainIds : [480]}
          companionHref={`https://tandabill.world/trust/?q=${encodeURIComponent(badgeTarget)}`}
        />
      </DetailSheet>

      <DetailSheet
        open={exitSheetOpen}
        onClose={() => setExitSheetOpen(false)}
        title="Exit and Clear Session"
        testId="profile-exit-session-sheet"
      >
        <div className="space-y-4 text-[13px] leading-[19px]">
          <p className="text-[#94A3B8]">
            This clears your cached TandaHBS standing from this browser session and signs you out. Your on-chain splits, proofs, and ERC-4626 vault shares remain untouched on World Chain 480.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setExitSheetOpen(false)}
              className="v3-well-btn min-h-[44px] w-full text-[13px] font-semibold"
            >
              Stay Signed In
            </button>
            <button
              type="button"
              data-testid="profile-exit-session-confirm"
              onClick={() => {
                try {
                  sessionStorage.clear();
                } catch {
                  // Ignore storage errors
                }
                setStanding(null);
                setCachedSelfScore(null);
                setExitSheetOpen(false);
                void signOut({ callbackUrl: "/" });
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#EC4899]/15 px-3 text-[13px] font-semibold text-[#EC4899]"
            >
              Confirm Exit
            </button>
          </div>
        </div>
      </DetailSheet>

      <DetailSheet
        open={cashoutSheetOpen}
        onClose={() => setCashoutSheetOpen(false)}
        title="Cash Out All Splits"
        testId="profile-cashout-sheet"
      >
        {(() => {
          const openRows = bills.filter((b) => {
            const st = String(b.status ?? "").toLowerCase();
            return st !== "executed" && st !== "refunded";
          });
          const hasOpen = openRows.length > 0;
          return (
            <div className="space-y-4 text-[13px] leading-[19px]">
              <div className="v3-well space-y-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#94A3B8]">Claimable &amp; 72h Lockboxes</span>
                  <span className="font-semibold tabular-nums text-[#FFFFFF]">
                    {hasOpen ? `${openRows.length} active` : "$0.00 locked"}
                  </span>
                </div>
                <p className="text-[12px] leading-[17px] text-[#94A3B8]">
                  {hasOpen
                    ? "Open any active bill ticket to execute a one-tap settlement claim or self-rescue refund after the 72h timer expires."
                    : "All splits on this session are settled or clear ($0.00 locked). Every Chain-480 escrow supports direct sovereign withdrawal."}
                </p>
              </div>
              {hasOpen ? (
                <ul className="divide-y divide-white/[0.06] rounded-xl bg-[#171E2C] px-3">
                  {openRows.map((b) => {
                    const id = String(b.bill_id ?? "");
                    return (
                      <li key={id} className="flex items-center justify-between py-2.5">
                        <span className="font-mono text-[12px] text-[#F1F5F9]">
                          {shortAddr(id)}
                        </span>
                        <Link
                          href={`/bills/${encodeURIComponent(id)}`}
                          onClick={() => setCashoutSheetOpen(false)}
                          className="text-[12px] font-semibold text-[#EC4899] hover:underline"
                        >
                          Open Ticket {RIGHT_ARROW_SVG}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              <Link
                href={hasOpen ? `/bills/${encodeURIComponent(String(openRows[0].bill_id ?? ""))}` : "/proofs"}
                data-testid="profile-cashout-confirm-btn"
                data-pillar="tandabill"
                onClick={() => setCashoutSheetOpen(false)}
                className="v3-btn-pink-tint inline-flex min-h-[48px] w-full items-center justify-center rounded-xl text-[13px] font-semibold"
              >
                <>{hasOpen ? "Go to Active Split Ticket" : "Verify Clear Ledger in Proofs"} {RIGHT_ARROW_SVG}</>
              </Link>
            </div>
          );
        })()}
      </DetailSheet>

      <DetailSheet
        open={withdrawSheetOpen}
        onClose={() => setWithdrawSheetOpen(false)}
        title="Withdraw All Reserves"
        testId="profile-withdraw-sheet"
      >
        <div className="space-y-4 text-[13px] leading-[19px]">
          <div className="v3-well space-y-2 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#94A3B8]">USDC Re7 Principal + Yield</span>
              <span className="font-semibold tabular-nums text-[#FFFFFF]">
                {positions
                  ? fmtBal(positions.usdc.totalPositionAssets, PINNED_SAVE_VAULTS_480.USDC.decimals, "USDC")
                  : "$0.00"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#94A3B8]">WLD Re7 Principal + Yield</span>
              <span className="font-semibold tabular-nums text-[#FFFFFF]">
                {positions
                  ? fmtBal(positions.wld.totalPositionAssets, PINNED_SAVE_VAULTS_480.WLD.decimals, "WLD")
                  : "0.00 WLD"}
              </span>
            </div>
          </div>
          <p className="text-[12px] leading-[17px] text-[#94A3B8]">
            Your deposits hold ERC-4626 shares directly in your wallet at the vault reported rate, non custodial, with 0% lockup. Redeem your shares anytime on TandaSave or directly on Morpho.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <a
              href={`https://app.morpho.org/world-chain/vault/${PINNED_SAVE_VAULTS_480.USDC.id}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="profile-withdraw-confirm-btn"
              className="v3-btn-zima-tint inline-flex min-h-[44px] w-full items-center justify-center rounded-xl text-[12px] font-semibold"
            >
              Redeem USDC {NE_ARROW_SVG}
            </a>
            <a
              href={`https://app.morpho.org/world-chain/vault/${PINNED_SAVE_VAULTS_480.WLD.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="v3-btn-zima-tint inline-flex min-h-[44px] w-full items-center justify-center rounded-xl text-[12px] font-semibold"
            >
              Redeem WLD {NE_ARROW_SVG}
            </a>
          </div>
        </div>
      </DetailSheet>

      <DetailSheet
        open={pocLedgerOpen}
        onClose={() => setPocLedgerOpen(false)}
        title="PoC Receipts Ledger"
        testId="profile-poc-ledger-sheet"
      >
        <div className="space-y-4 text-[13px] leading-[19px]">
          <div className="v3-well space-y-2 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#FFFFFF]">Phase 1 Off-Chain Active</span>
              <span
                data-testid="profile-poc-phase2-badge"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F7931A]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#F7931A]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#F7931A]" aria-hidden="true" />
                On-Chain Pull-Claim Locked (Phase 2 Gate)
              </span>
            </div>
            <p className="text-[12px] leading-[17px] text-[#94A3B8]">
              Verified split settlements and accepted contributions accrue Phase-1 off-chain receipts today. TANDA has a 33,000,000 fixed cap, FounderExcluded() enforces 0 TANDA for founder wallets, and pools split 40% Kaizen / 35% Diverse Escrow / 25% Active Stewardship (idle balances earn 0 TANDA).
            </p>
          </div>

          <dl className="divide-y divide-white/[0.06] rounded-xl bg-[#171E2C] px-3 text-[12px]">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[#94A3B8]">Indexed Chain-480 Bills</dt>
              <dd className="font-semibold tabular-nums text-[#FFFFFF]">{SNAPSHOT_TOTAL}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[#94A3B8]">Resolved On-Chain Receipts</dt>
              <dd className="font-semibold tabular-nums text-[#EC4899]">{SNAPSHOT_RESOLVED}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[#94A3B8]">Checkout Fee</dt>
              <dd className="font-semibold tabular-nums text-[#FFFFFF]">$0.00 Sacred</dd>
            </div>
          </dl>

          <p className="text-[12px] leading-[17px] text-[#94A3B8]">
            Phase-2 on-chain pull-claims remain paused under human governance review. Zero tokens are claimable today.
          </p>
        </div>
      </DetailSheet>

      <ReserveContractProofDrawer
        open={contractProofOpen}
        onClose={() => setContractProofOpen(false)}
        testId="profile-contract-proof-sheet"
        usdcRate={usdcRate}
        wldRate={wldRate}
      />
    <div role="contentinfo" data-testid="profile-legal-row" className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11.5px] text-[#94A3B8]"><a href="/privacy" className="inline-flex min-h-[36px] items-center hover:text-[#F1F5F9] hover:underline">Privacy</a><a href="/terms" className="inline-flex min-h-[36px] items-center hover:text-[#F1F5F9] hover:underline">Terms</a><a href="https://tandabill.world/support/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[36px] items-center hover:text-[#F1F5F9] hover:underline">Support</a><a href="/learn?tab=faq" data-testid="profile-help-rescue-link" className="inline-flex min-h-[36px] items-center hover:text-[#F1F5F9] hover:underline">Help &amp; 72h Rescue</a></div>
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
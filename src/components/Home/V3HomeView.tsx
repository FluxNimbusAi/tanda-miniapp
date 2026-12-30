"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { getAddress } from "viem";
import {
  extractMorphoRates,
  fetchMorphoRatesClient,
  getLatestMorphoSnapshot,
  subscribeMorphoRates,
  type MorphoRatePayload,
} from "@/lib/morphoRateSsot";
import { normalizeHandle } from "@/lib/worldUsernames";
import { resolveBenchmarkHandle } from "@/lib/benchmarkHandles";
import {
  readSelfStandingSwr,
  writeSelfStandingSwr,
  type SelfStandingSwrPayload,
} from "@/lib/selfStandingSwr";
import {
  DetailSheet,
  InstrumentCard,
  MetricDisplay,
  V3SignalsSheetContent,
} from "@/components/v3/V3Primitives";
const ARROW_SVG = (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="inline-block shrink-0">
    <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

import { InAppAuthDialog } from "@/components/UnifiedAuthDock";

const stripEnsTld = (v: string): string =>
  v.startsWith('@') && v.toLowerCase().endsWith('.eth') ? v.slice(1) : v;

const VETO_LOWER = "0x098b716b8aaf21512996dc57eb0615e2383e2f96";
const DEFAULT_SUBJECT = "vitalik.eth";
const VITALIK_LOWER = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
const SAM_HANDLE = "@samaltman";

type StandingData = SelfStandingSwrPayload;

const ADDR_42_RE = /^0x[0-9a-fA-F]{40}$/;
const ENS_NAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.eth$/i;

function isValidHomeScanInput(raw: string): boolean {
  const clean = raw.trim();
  if (!clean) return false;
  if (ADDR_42_RE.test(clean)) return true;
  if (resolveBenchmarkHandle(clean)) return true;
  if (ENS_NAME_RE.test(clean.replace(/^@+/, ""))) return true;
  if (/^0x/i.test(clean)) return false;
  return Boolean(normalizeHandle(clean));
}

function shortAddr(raw: string): string {
  try {
    const cs = getAddress(raw);
    return `${cs.slice(0, 6)}...${cs.slice(-4)}`;
  } catch {
    return raw.length > 16 ? `${raw.slice(0, 6)}...${raw.slice(-4)}` : raw;
  }
}

export function V3HomeView({
  signedIn,
  username,
  walletAddress,
  initialScan,
}: {
  signedIn: boolean;
  username: string | null;
  walletAddress: string | null;
  initialScan: string | null;
  activeTableSlot?: React.ReactNode;
}) {
  const session = useSession();
  const sessionUser = session?.data?.user as
    | { walletAddress?: string; username?: string }
    | undefined;
  const rawEffectiveWallet = (sessionUser?.walletAddress ?? walletAddress ?? "").trim();
  const effectiveWallet = ADDR_42_RE.test(rawEffectiveWallet)
    ? getAddress(rawEffectiveWallet.toLowerCase())
    : null;
  const effectiveSignedIn =
    signedIn || session?.status === "authenticated" || Boolean(effectiveWallet);
  const effectiveUsername = (sessionUser?.username ?? username ?? "").trim() || null;

  const startTarget =
    initialScan || (effectiveSignedIn && effectiveWallet ? effectiveWallet : DEFAULT_SUBJECT);
  const userPickedRef = useRef(Boolean(initialScan));
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState(startTarget);
  const [standing, setStanding] = useState<StandingData | null>(null);
  const [loading, setLoading] = useState(false);
  const [guestHint, setGuestHint] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [morpho, setMorpho] = useState<MorphoRatePayload>(() => getLatestMorphoSnapshot());

  useEffect(() => {
    if (!effectiveWallet || userPickedRef.current) return;
    if (subject.toLowerCase() !== effectiveWallet.toLowerCase()) {
      const cached = readSelfStandingSwr(effectiveWallet);
      if (cached) setStanding(cached);
      setScanError(null);
      setSubject(effectiveWallet);
    } else if (!standing) {
      const cached = readSelfStandingSwr(effectiveWallet);
      if (cached) setStanding(cached);
    }
  }, [effectiveWallet, subject, standing]);

  useEffect(() => {
    if (!effectiveWallet) return;
    const onSelfStanding = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as
        | { address?: string; standing?: StandingData }
        | undefined;
      if (!detail?.address || detail.address.toLowerCase() !== effectiveWallet.toLowerCase()) return;
      if (
        detail.standing &&
        subject.toLowerCase() === effectiveWallet.toLowerCase()
      ) {
        setStanding(detail.standing);
      }
    };
    window.addEventListener("tandahbs:self-standing", onSelfStanding);
    return () => window.removeEventListener("tandahbs:self-standing", onSelfStanding);
  }, [effectiveWallet, subject]);

  const loadStanding = useCallback(async (target: string) => {
    const clean = target.trim();
    if (!clean) return;
    setLoading(true);
    try {
      const isSelf =
        Boolean(effectiveWallet) &&
        clean.toLowerCase() === (effectiveWallet ?? "").toLowerCase();
      const url = isSelf && effectiveWallet
        ? `/api/hbs-standing?address=${encodeURIComponent(effectiveWallet)}&requester=${encodeURIComponent(effectiveWallet)}`
        : `/api/hbs-standing?q=${encodeURIComponent(clean)}${effectiveWallet ? `&requester=${encodeURIComponent(effectiveWallet)}` : ""}`;
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as StandingData;
        setScanError(null);
        setStanding(body);
        if (
          isSelf &&
          effectiveWallet &&
          typeof body.address === "string" &&
          body.address.toLowerCase() === effectiveWallet.toLowerCase()
        ) {
          writeSelfStandingSwr(effectiveWallet, body);
        }
      } else if (res.status === 404) {
        const handleLabel = clean.replace(/^@+/, "");
        setStanding(null);
        setScanError(`@${handleLabel} not found`);
      } else if (res.status === 400) {
        setStanding(null);
        setScanError("Enter a valid World @username, .eth name, or 42-character 0x address.");
      } else {
        let msg = "Lookup temporarily unavailable. Try a 42-character 0x address.";
        try {
          const errBody = (await res.json()) as { error?: string };
          if (typeof errBody?.error === "string" && errBody.error.trim()) {
            msg = errBody.error.trim();
          }
        } catch {
          /* keep default message */
        }
        setStanding(null);
        setScanError(msg);
      }
    } catch {
      // Retain cached standing when network is temporarily offline
    } finally {
      setLoading(false);
    }
  }, [effectiveWallet]);

  useEffect(() => {
    if (!subject.trim()) return;
    void loadStanding(subject);
  }, [subject, loadStanding]);

  useEffect(() => {
    let alive = true;
    const unsub = subscribeMorphoRates((d) => {
      if (alive) setMorpho(d);
    });
    fetchMorphoRatesClient()
      .then((b: MorphoRatePayload) => {
        if (alive && b && Array.isArray(b.vaults) && b.vaults.length > 0) setMorpho(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const hasScanError = Boolean(scanError) && standing === null;
  const subjLower = (standing?.address ?? subject).toLowerCase();
  const isQuarantined =
    !hasScanError &&
    (standing?.quarantined === true ||
      standing?.registryVeto === true ||
      subjLower === VETO_LOWER);

  const isVitalik = subjLower === VITALIK_LOWER || subject.toLowerCase() === "vitalik.eth";
  const isSam = subject.toLowerCase().includes("samaltman");

  const score = hasScanError
    ? 0
    : isQuarantined
      ? 0
      : typeof standing?.trustScore100 === "number"
        ? standing.trustScore100
        : typeof standing?.trustScore?.score100 === "number"
          ? standing.trustScore.score100
          : isVitalik
            ? 64
            : isSam
              ? 62
              : 50;

  const ciHalf =
    typeof standing?.trustScore?.ci90Halfwidth === "number"
      ? standing.trustScore.ci90Halfwidth
      : 4.3;
  const verifiedFloor = hasScanError
    ? "0.0"
    : isQuarantined
      ? "0.0"
      : Math.max(0, score - ciHalf).toFixed(1);

  const displayLabel = hasScanError
    ? "No standing loaded"
    : standing?.worldHandle ??
      (effectiveSignedIn && effectiveUsername && subjLower === (effectiveWallet ?? "").toLowerCase()
        ? `@${effectiveUsername}`
        : subject.startsWith("@") || subject.endsWith(".eth")
          ? subject
          : shortAddr(standing?.address ?? subject));

  const asOfRaw = standing?.freshnessWatermark?.asOfIso ?? null;
  const asOfShort = asOfRaw ? `${asOfRaw.slice(11, 16)} UTC` : "Live · 6 chains";

  const p1 = standing?.twoPartScore?.part1WalletUsage?.subcategories ?? [];
  const p2 = standing?.twoPartScore?.part2TandaBillUsage?.subcategories ?? [];
  const mergedAxes = [...p1, ...p2];
  const axisScores =
    hasScanError || isQuarantined
      ? [0, 0, 0, 0, 0, 0, 0, 0]
      : [
          mergedAxes[0]?.score100 ?? score,
          mergedAxes[1]?.score100 ?? score,
          mergedAxes[2]?.score100 ?? score,
          mergedAxes[3]?.score100 ?? score,
          mergedAxes[4]?.score100 ?? 50,
          mergedAxes[5]?.score100 ?? 50,
          mergedAxes[6]?.score100 ?? 50,
          mergedAxes[7]?.score100 ?? 50,
        ];

  const part1Avg =
    hasScanError || isQuarantined
      ? 0
      : isVitalik
        ? 80
        : Math.round((axisScores[0] + axisScores[1] + axisScores[2] + axisScores[3]) / 4);
  const part2Avg =
    hasScanError || isQuarantined
      ? 0
      : Math.round((axisScores[4] + axisScores[5] + axisScores[6] + axisScores[7]) / 4);

  const activeChainIds = (standing?.multichainScan?.networks ?? [])
    .filter((n) => n?.active && typeof n.chainId === "number")
    .map((n) => n.chainId as number);

  // 240-degree open-arc gauge (r=25, circumference=157.08, arc=104.72)
  const gaugeR = 25;
  const gaugeCirc = 2 * Math.PI * gaugeR;
  const arcLen = gaugeCirc * (240 / 360);
  const activeLen = hasScanError ? 0 : arcLen * (Math.max(0, Math.min(100, score)) / 100);
  const { headlineMetric } = extractMorphoRates(morpho);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    userPickedRef.current = true;
    setGuestHint(null);
    if (!trimmed || !isValidHomeScanInput(trimmed)) {
      setStanding(null);
      setSubject("");
      setScanError("Enter a valid World @username, .eth name, or 42-character 0x address.");
      return;
    }
    setScanError(null);
    setStanding(null);
    if (trimmed.toLowerCase() === subject.toLowerCase()) {
      void loadStanding(trimmed);
    } else {
      setSubject(trimmed);
    }
  };

  const applyPreset = (preset: "mine" | "sam" | "vitalik") => {
    userPickedRef.current = true;
    setScanError(null);
    if (preset === "mine") {
      if (effectiveWallet) {
        setGuestHint(null);
        setQuery("");
        const cached = readSelfStandingSwr(effectiveWallet);
        setStanding(cached);
        if (subject.toLowerCase() === effectiveWallet.toLowerCase()) {
          void loadStanding(effectiveWallet);
        } else {
          setSubject(effectiveWallet);
        }
      } else {
        setGuestHint("Connect wallet in Profile to scan yours. Showing sample standing.");
        setAuthModalOpen(true);
        setQuery("");
        setSubject(DEFAULT_SUBJECT);
      }
      return;
    }
    setGuestHint(null);
    setQuery("");
    if (preset === "sam") {
      setSubject(SAM_HANDLE);
    } else {
      setSubject(DEFAULT_SUBJECT);
    }
  };

  const myWalletActive =
    Boolean(effectiveWallet) && subjLower === (effectiveWallet ?? "").toLowerCase() && !hasScanError;
  const samActive = subject.toLowerCase() === SAM_HANDLE && !hasScanError;
  const vitalikActive = subject.toLowerCase() === DEFAULT_SUBJECT && !myWalletActive && !hasScanError;

  return (
    <>
      {/* Card 1: Quick Launchpad (TandaBill & TandaSave) FIRST */}
      <InstrumentCard
        id="how-it-works"
        testId="home-instruments-card"
        ariaLabel="Tanda Quick Launchpad"
        flush
      >
        <Link
          href="/create"
          data-testid="home-launch-tandabill-new"
          className="flex min-h-[72px] items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-white/[0.02]"
        >
          <div className="min-w-0">
            <div className="text-[15px] font-semibold leading-[20px] tracking-[-0.01em] text-[#FFFFFF]">
              TandaBill · Split a Bill
            </div>
            <p className="mt-0.5 whitespace-nowrap text-[12px] leading-[16px] text-[#94A3B8]">
              $0 fee · USDC or WLD
            </p>
          </div>
          <span
            data-cta=""
            data-pillar="tandabill"
            className="v3-home-pill-pink inline-flex h-10 min-h-[40px] shrink-0 items-center justify-center rounded-xl gap-1 px-3.5 text-[13px] font-bold whitespace-nowrap"
          >
            TandaBill {ARROW_SVG}
          </span>
        </Link>

        <Link
          href="/save"
          data-testid="home-launch-tandasave-save"
          className="v3-divider flex min-h-[72px] items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-white/[0.02]"
        >
          <div className="min-w-0">
            <div className="text-[15px] font-semibold leading-[20px] tracking-[-0.01em] text-[#FFFFFF]">
              TandaSave · Reserves
            </div>
            <p className="mt-0.5 truncate text-[12px] font-semibold leading-[16px] tabular-nums text-[#38BDF8]">
              {headlineMetric}
            </p>
            <p className="mt-0.5 text-[11px] leading-[15px] text-[#94A3B8]">
              Variable Morpho Vault · Non-Custodial
            </p>
          </div>
          <span
            data-pillar="tandasave"
            className="v3-home-pill-zima inline-flex h-10 min-h-[40px] shrink-0 items-center justify-center rounded-xl gap-1 px-3.5 text-[13px] font-bold whitespace-nowrap"
          >
            TandaSave {ARROW_SVG}
          </span>
        </Link>
      </InstrumentCard>

      {/* Card 2: TandaHBS Wallet Trust Score Scan Showcase SECOND */}
      <InstrumentCard
        id="wallet-trust-showcase"
        testId="home-tandahbs-crown"
        ariaLabel="TandaHBS Wallet Trust Score"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="#F7931A"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="shrink-0"
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <h2 className="whitespace-nowrap text-[15px] font-semibold leading-[20px] text-[#FFFFFF]">
              TandaHBS · Trust Scan
            </h2>
          </div>
          <span
            data-testid="showcase-asof-stamp"
            className="shrink-0 text-[11px] tabular-nums text-[#94A3B8]"
          >
            {loading ? "Updating" : asOfShort}
          </span>
        </div>

        <p className="mt-2 text-[13px] leading-[18px] text-[#94A3B8]">
          Check any wallet&apos;s 6-chain reliability before splitting a bill or transacting. Screens 8 behavioral signals while keeping balances private.
        </p>

        {/* 3 One-Tap Bitcoin Orange Preset Chips */}
        <div
          role="group"
          aria-label="TandaHBS preset wallets"
          className="mt-3 flex flex-wrap gap-2"
        >
          <button
            type="button"
            data-tap-tight="true"
            data-testid="home-preset-my-wallet"
            aria-pressed={myWalletActive}
            onClick={() => applyPreset("mine")}
            className="v3-btn-hbs-tint min-h-[44px] rounded-full px-3 text-[12px]"
          >
            My Wallet
          </button>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="home-preset-samaltman"
            aria-pressed={samActive}
            onClick={() => applyPreset("sam")}
            className="v3-btn-hbs-tint min-h-[44px] rounded-full px-3 text-[12px]"
          >
            @samaltman
          </button>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="home-preset-vitalik"
            aria-pressed={vitalikActive}
            onClick={() => applyPreset("vitalik")}
            className="v3-btn-hbs-tint min-h-[44px] rounded-full px-3 text-[12px]"
          >
            vitalik.eth
          </button>
        </div>

        {guestHint ? (
          <p className="mt-2 text-[12px] text-[#F7931A]" role="status">
            {guestHint}
          </p>
        ) : null}

        {/* Search Bar + Solid Bitcoin Orange Scan Button */}
        <form onSubmit={handleSubmit} className="v3-well mt-3 flex min-h-[52px] items-center gap-1 p-1 pl-3">
          <label htmlFor="v3-home-scan" className="sr-only">
            Scan @username, .eth, or 0x wallet
          </label>
          <input
            id="v3-home-scan"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Scan @username, .eth, or 0x..."
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none"
          />
          <button
            type="submit"
            data-tap-tight="true"
            data-testid="home-scan-submit"
            data-pillar="tandahbs"
            className="v3-btn-hbs h-9 min-h-[44px] shrink-0 rounded-lg px-3.5 text-[12px]"
          >
            Scan
          </button>
        </form>

        {scanError ? (
          <p
            role="alert"
            data-testid="home-scan-feedback"
            className="mt-2 text-[12px] leading-[16px] text-[#F7931A]"
          >
            {scanError}
          </p>
        ) : null}

        {/* 240-deg Bitcoin Orange Arc + Bold White Score + Verdict Dot */}
        <div className="mt-4 flex items-center gap-4">
          <div className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center">
            <svg
              viewBox="0 0 60 60"
              width="60"
              height="60"
              role="img"
              aria-label={hasScanError ? "No TandaHBS standing loaded" : `TandaHBS gauge ${score} of 100`}
              data-testid="home-crown-gauge"
            >
              <circle
                cx="30"
                cy="30"
                r={gaugeR}
                fill="none"
                stroke="#171E2C"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={`${arcLen.toFixed(2)} ${gaugeCirc.toFixed(2)}`}
                transform="rotate(150 30 30)"
              />
              <circle
                cx="30"
                cy="30"
                r={gaugeR}
                fill="none"
                stroke={hasScanError ? "#647087" : isQuarantined ? "#F7931A" : "#F7931A"}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={`${activeLen.toFixed(2)} ${gaugeCirc.toFixed(2)}`}
                transform="rotate(150 30 30)"
              />
            </svg>
            <span
              className={`absolute text-[14px] font-bold tabular-nums ${
                hasScanError ? "text-[#94A3B8]" : isQuarantined ? "text-[#F7931A]" : "text-[#FFFFFF]"
              }`}
            >
              {hasScanError ? "--" : score}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span
                data-testid={effectiveSignedIn && effectiveUsername ? "home-greeting" : "home-subject-handle"}
                className="truncate text-[12px] font-medium text-[#94A3B8]"
              >
                {stripEnsTld(displayLabel)}
              </span>
            </div>
            <MetricDisplay
              value={hasScanError ? "--" : String(score)}
              suffix="/ 100"
              tone={hasScanError ? "primary" : isQuarantined ? "veto" : "primary"}
              testId="home-crown-score"
            />
            <p className="mt-0.5 flex items-center gap-2 text-[12px] leading-[16px] text-[#94A3B8]">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  hasScanError ? "bg-[#F7931A]" : isQuarantined ? "bg-[#F7931A]" : "bg-[#F7931A]"
                }`}
                aria-hidden="true"
              />
              <span
                data-testid="home-crown-verdict"
                className={`truncate ${
                  hasScanError
                    ? "text-[#94A3B8]"
                    : isQuarantined
                      ? "font-semibold text-[#F7931A]"
                      : "text-[#94A3B8]"
                }`}
              >
                {hasScanError
                  ? "Awaiting valid wallet or @username"
                  : isQuarantined
                    ? "Restricted 0/100 · Escrow blocked"
                    : `Floor ${verifiedFloor} · 6 chains private`}
              </span>
            </p>
          </div>
        </div>

        {/* Compact 2-Bar Visual Scoring Teaser */}
        <div className="v3-divider mt-4 grid grid-cols-2 gap-3 pt-3 text-[12px]">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1 text-[#94A3B8]">
              <span className="truncate">Part I · 6-Chain History</span>
              <span className="shrink-0 font-semibold tabular-nums text-[#FFFFFF]">{part1Avg}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#171E2C]">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(4, Math.min(100, part1Avg))}%`,
                  backgroundColor: isQuarantined ? "#F7931A" : "#F7931A",
                }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1 text-[#94A3B8]">
              <span className="truncate">Part II · Escrow</span>
              <span className="shrink-0 font-semibold tabular-nums text-[#FFFFFF]">{part2Avg}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#171E2C]">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(4, Math.min(100, part2Avg))}%`,
                  backgroundColor: isQuarantined ? "#F7931A" : "#F7931A",
                }}
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            data-tap-tight="true"
            data-testid="home-inspect-signals-btn"
            data-pillar="tandahbs"
            onClick={() => setSheetOpen(true)}
            className="v3-btn-hbs-tint min-h-[44px] rounded-xl px-3.5 text-[12px]"
          >
            Inspect 8-Axis Radar
          </button>
          <a
            href={`https://tandabill.world/trust/?q=${encodeURIComponent(subject)}`}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="home-companion-pill"
            className="inline-flex min-h-[44px] items-center text-[12px] font-semibold text-[#F7931A] hover:underline"
          >
            Explore TandaHBS
          </a>
        </div>
      </InstrumentCard>

      <DetailSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="TandaHBS 8-Axis Signals"
        testId="home-signals-sheet"
      >
        <V3SignalsSheetContent
          subjectLabel={stripEnsTld(displayLabel)}
          score100={score}
          quarantined={isQuarantined}
          axisScores={axisScores}
          activeChainIds={activeChainIds.length ? activeChainIds : [480]}
          companionHref={`https://tandabill.world/trust/?q=${encodeURIComponent(subject)}`}
        />
      </DetailSheet>
    {authModalOpen ? <InAppAuthDialog open={authModalOpen} redirectPath="/" onClose={() => setAuthModalOpen(false)} title="Sign in to scan your wallet" /> : null}
</>
  );
}

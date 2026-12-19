"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { getAddress } from "viem";
import {
  SEEDED_MORPHO_SNAPSHOT,
  extractMorphoRates,
  type MorphoRatePayload,
} from "@/lib/morphoRateSsot";
import {
  DetailSheet,
  InstrumentCard,
  MetricDisplay,
  V3SignalsSheetContent,
} from "@/components/v3/V3Primitives";

const VETO_LOWER = "0x098b716b8aaf21512996dc57eb0615e2383e2f96";
const DEFAULT_SUBJECT = "vitalik.eth";
const VITALIK_LOWER = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
const SAM_HANDLE = "@samaltman";

type StandingData = {
  address?: string;
  worldHandle?: string | null;
  verified?: boolean;
  quarantined?: boolean;
  registryVeto?: boolean;
  band?: { id?: string; label?: string; humanCapUsdc?: number; guestCapUsdc?: number };
  trustScore100?: number;
  trustScore?: {
    score100?: number;
    assurance01?: number;
    ci90Halfwidth?: number;
    classificationLabel?: string;
  };
  freshnessWatermark?: {
    asOfIso?: string;
    worldChainHeadBlock?: number | null;
  };
  twoPartScore?: {
    part1WalletUsage?: { subcategories?: Array<{ score100?: number }> };
    part2TandaBillUsage?: { subcategories?: Array<{ score100?: number }> };
  };
  multichainScan?: {
    networks?: Array<{ chainId?: number; active?: boolean }>;
  };
};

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
  const startTarget =
    initialScan || (signedIn && walletAddress ? walletAddress : DEFAULT_SUBJECT);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState(startTarget);
  const [standing, setStanding] = useState<StandingData | null>(null);
  const [loading, setLoading] = useState(false);
  const [guestHint, setGuestHint] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [morpho, setMorpho] = useState<MorphoRatePayload>(SEEDED_MORPHO_SNAPSHOT);

  const loadStanding = useCallback(async (target: string) => {
    const clean = target.trim();
    if (!clean) return;
    setLoading(true);
    try {
      const isSelf =
        Boolean(walletAddress) &&
        clean.toLowerCase() === (walletAddress ?? "").toLowerCase();
      const url = isSelf && walletAddress
        ? `/api/hbs-standing?address=${encodeURIComponent(walletAddress)}&requester=${encodeURIComponent(walletAddress)}`
        : `/api/hbs-standing?q=${encodeURIComponent(clean)}`;
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as StandingData & {
          band?: { id?: string | null };
        };
        setStanding(body);
        if (
          isSelf &&
          walletAddress &&
          typeof body.address === "string" &&
          body.address.toLowerCase() === walletAddress.toLowerCase()
        ) {
          const nextScore =
            typeof body.trustScore100 === "number"
              ? body.trustScore100
              : typeof body.trustScore?.score100 === "number"
                ? body.trustScore.score100
                : null;
          if (nextScore !== null && Number.isFinite(nextScore)) {
            const nextBand =
              typeof body.band?.id === "string" && body.band.id.trim()
                ? body.band.id.trim()
                : null;
            try {
              window.sessionStorage.setItem(
                `tandahbs:pill:${walletAddress.toLowerCase()}`,
                JSON.stringify({ score: nextScore, band: nextBand, ts: Date.now() }),
              );
            } catch {
              /* storage unavailable */
            }
            window.dispatchEvent(
              new CustomEvent("tandahbs:self-standing", {
                detail: { address: walletAddress, score100: nextScore, bandId: nextBand },
              }),
            );
          }
        }
      }
    } catch {
      // Retain calm baseline standing when offline
    } finally {
      setLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => {
    void loadStanding(subject);
  }, [subject, loadStanding]);

  useEffect(() => {
    let alive = true;
    fetch("/api/morpho-save", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: MorphoRatePayload | null) => {
        if (alive && b && Array.isArray(b.vaults) && b.vaults.length > 0) setMorpho(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const subjLower = (standing?.address ?? subject).toLowerCase();
  const isQuarantined =
    standing?.quarantined === true ||
    standing?.registryVeto === true ||
    subjLower === VETO_LOWER;

  const isVitalik = subjLower === VITALIK_LOWER || subject.toLowerCase() === "vitalik.eth";
  const isSam = subject.toLowerCase().includes("samaltman");

  const score = isQuarantined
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
  const verifiedFloor = isQuarantined ? "0.0" : Math.max(0, score - ciHalf).toFixed(1);

  const displayLabel =
    standing?.worldHandle ??
    (signedIn && username && subjLower === (walletAddress ?? "").toLowerCase()
      ? `@${username}`
      : subject.startsWith("@") || subject.endsWith(".eth")
        ? subject
        : shortAddr(standing?.address ?? subject));

  const asOfRaw = standing?.freshnessWatermark?.asOfIso ?? null;
  const asOfShort = asOfRaw ? `${asOfRaw.slice(11, 16)} UTC` : "Live · 6 chains";

  const p1 = standing?.twoPartScore?.part1WalletUsage?.subcategories ?? [];
  const p2 = standing?.twoPartScore?.part2TandaBillUsage?.subcategories ?? [];
  const axisScores = isQuarantined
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

  const part1Avg = isQuarantined
    ? 0
    : Math.round((axisScores[0] + axisScores[1] + axisScores[2] + axisScores[3]) / 4);
  const part2Avg = isQuarantined
    ? 0
    : Math.round((axisScores[4] + axisScores[5] + axisScores[6] + axisScores[7]) / 4);

  const activeChainIds = (standing?.multichainScan?.networks ?? [])
    .filter((n) => n?.active && typeof n.chainId === "number")
    .map((n) => n.chainId as number);

  // 240-degree open-arc gauge (r=25, circumference=157.08, arc=104.72)
  const gaugeR = 25;
  const gaugeCirc = 2 * Math.PI * gaugeR;
  const arcLen = gaugeCirc * (240 / 360);
  const activeLen = arcLen * (Math.max(0, Math.min(100, score)) / 100);
  const { headlineMetric } = extractMorphoRates(morpho);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setGuestHint(null);
    setSubject(trimmed);
  };

  const applyPreset = (preset: "mine" | "sam" | "vitalik") => {
    if (preset === "mine") {
      if (walletAddress) {
        setGuestHint(null);
        setQuery("");
        setSubject(walletAddress);
      } else {
        setGuestHint("Connect wallet in Profile to scan yours. Showing sample standing.");
        setQuery("");
        setSubject(DEFAULT_SUBJECT);
      }
      return;
    }
    setGuestHint(null);
    if (preset === "sam") {
      setQuery("");
      setSubject(SAM_HANDLE);
    } else {
      setQuery("");
      setSubject(DEFAULT_SUBJECT);
    }
  };

  const myWalletActive =
    Boolean(walletAddress) && subjLower === (walletAddress ?? "").toLowerCase();
  const samActive = subject.toLowerCase() === SAM_HANDLE;
  const vitalikActive = subject.toLowerCase() === DEFAULT_SUBJECT && !myWalletActive;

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
            className="v3-btn-pink inline-flex h-10 min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-[#EC4899] px-3.5 text-[13px] font-bold text-[#FFFFFF] whitespace-nowrap"
          >
            TandaBill →
          </span>
        </Link>

        <Link
          href="/save"
          data-testid="home-launch-tandasave-save"
          className="v3-divider flex min-h-[72px] items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-white/[0.02]"
        >
          <div className="min-w-0">
            <div className="text-[15px] font-semibold leading-[20px] tracking-[-0.01em] text-[#FFFFFF]">
              TandaSave · Reserves
            </div>
            <p className="mt-0.5 truncate text-[12px] font-semibold leading-[16px] tabular-nums text-[#38BDF8]">
              {headlineMetric}
            </p>
          </div>
          <span
            data-pillar="tandasave"
            className="v3-btn-zima-tint inline-flex h-10 min-h-[40px] shrink-0 items-center justify-center rounded-xl px-3.5 text-[13px] font-bold whitespace-nowrap"
          >
            TandaSave →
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
            className="v3-btn-hbs-tint min-h-[36px] rounded-full px-3 text-[12px]"
          >
            My Wallet
          </button>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="home-preset-samaltman"
            aria-pressed={samActive}
            onClick={() => applyPreset("sam")}
            className="v3-btn-hbs-tint min-h-[36px] rounded-full px-3 text-[12px]"
          >
            @samaltman
          </button>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="home-preset-vitalik"
            aria-pressed={vitalikActive}
            onClick={() => applyPreset("vitalik")}
            className="v3-btn-hbs-tint min-h-[36px] rounded-full px-3 text-[12px]"
          >
            vitalik.eth
          </button>
        </div>

        {guestHint ? (
          <p className="mt-2 text-[12px] text-[#EAB308]" role="status">
            {guestHint}
          </p>
        ) : null}

        {/* Search Bar + Solid Bitcoin Orange Scan Button */}
        <form onSubmit={handleSubmit} className="v3-well mt-3 flex h-11 items-center gap-1 pl-3 pr-1">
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
            className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-[#F1F5F9] placeholder:text-[#647087] focus:outline-none"
          />
          <button
            type="submit"
            data-tap-tight="true"
            data-testid="home-scan-submit"
            data-pillar="tandahbs"
            className="v3-btn-hbs h-9 min-h-[36px] shrink-0 rounded-lg px-3.5 text-[12px]"
          >
            Scan
          </button>
        </form>

        {/* 240-deg Bitcoin Orange Arc + Bold White Score + Verdict Dot */}
        <div className="mt-4 flex items-center gap-4">
          <div className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center">
            <svg
              viewBox="0 0 60 60"
              width="60"
              height="60"
              role="img"
              aria-label={`TandaHBS gauge ${score} of 100`}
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
                stroke={isQuarantined ? "#EF4444" : "#F7931A"}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={`${activeLen.toFixed(2)} ${gaugeCirc.toFixed(2)}`}
                transform="rotate(150 30 30)"
              />
            </svg>
            <span
              className={`absolute text-[14px] font-bold tabular-nums ${
                isQuarantined ? "text-[#EF4444]" : "text-[#FFFFFF]"
              }`}
            >
              {score}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span
                data-testid={signedIn && username ? "home-greeting" : "home-subject-handle"}
                className="truncate text-[12px] font-medium text-[#94A3B8]"
              >
                {displayLabel}
              </span>
            </div>
            <MetricDisplay
              value={String(score)}
              suffix="/ 100"
              tone={isQuarantined ? "veto" : "primary"}
              testId="home-crown-score"
            />
            <p className="mt-0.5 flex items-center gap-2 text-[12px] leading-[16px] text-[#94A3B8]">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  isQuarantined ? "bg-[#EF4444]" : "bg-[#10B981]"
                }`}
                aria-hidden="true"
              />
              <span
                data-testid="home-crown-verdict"
                className={`truncate ${isQuarantined ? "font-semibold text-[#EF4444]" : "text-[#94A3B8]"}`}
              >
                {isQuarantined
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
                  backgroundColor: isQuarantined ? "#EF4444" : "#F7931A",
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
                  backgroundColor: isQuarantined ? "#EF4444" : "#F7931A",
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
            Explore TandaHBS ↗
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
          subjectLabel={displayLabel}
          score100={score}
          quarantined={isQuarantined}
          axisScores={axisScores}
          activeChainIds={activeChainIds.length ? activeChainIds : [480]}
          companionHref={`https://tandabill.world/trust/?q=${encodeURIComponent(subject)}`}
        />
      </DetailSheet>
    </>
  );
}

"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { getAddress } from "viem";
import { extractMorphoRates, type MorphoRatePayload } from "@/lib/morphoRateSsot";
import {
  DetailSheet,
  InstrumentCard,
  MetricDisplay,
  V3CompanionPill,
  V3SignalsSheetContent,
} from "@/components/v3/V3Primitives";

const VETO_LOWER = "0x098b716b8aaf21512996dc57eb0615e2383e2f96";
const DEFAULT_SUBJECT = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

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
  activeTableSlot,
}: {
  signedIn: boolean;
  username: string | null;
  walletAddress: string | null;
  initialScan: string | null;
  activeTableSlot: React.ReactNode;
}) {
  const startTarget = initialScan || (signedIn && walletAddress ? walletAddress : DEFAULT_SUBJECT);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState(startTarget);
  const [standing, setStanding] = useState<StandingData | null>(null);
  const [loading, setLoading] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [morpho, setMorpho] = useState<MorphoRatePayload | null>(null);

  const loadStanding = useCallback(async (target: string) => {
    const clean = target.trim();
    if (!clean) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/hbs-standing?q=${encodeURIComponent(clean)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const body = (await res.json()) as StandingData;
        setStanding(body);
      }
    } catch {
      // Keep calm starter display when offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStanding(subject);
  }, [subject, loadStanding]);

  useEffect(() => {
    let alive = true;
    fetch("/api/morpho-save", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: MorphoRatePayload | null) => {
        if (alive && b) setMorpho(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const subjLower = (standing?.address ?? subject).toLowerCase();
  const isDefaultSample = !signedIn && !initialScan && subjLower === DEFAULT_SUBJECT.toLowerCase();
  const isQuarantined =
    standing?.quarantined === true ||
    standing?.registryVeto === true ||
    subjLower === VETO_LOWER;

  const score = isQuarantined
    ? 0
    : typeof standing?.trustScore100 === "number"
      ? standing.trustScore100
      : typeof standing?.trustScore?.score100 === "number"
        ? standing.trustScore.score100
        : subjLower === DEFAULT_SUBJECT.toLowerCase()
          ? 64
          : 50;

  const ciHalf =
    typeof standing?.trustScore?.ci90Halfwidth === "number"
      ? standing.trustScore.ci90Halfwidth
      : 4.3;
  const verifiedFloor = isQuarantined ? "0.0" : Math.max(0, score - ciHalf).toFixed(1);

  const displayLabel = isDefaultSample
    ? "Sample · Check any wallet below"
    : standing?.worldHandle ??
      (signedIn && username && subjLower === (walletAddress ?? "").toLowerCase()
        ? `@${username}`
        : subject.startsWith("@")
          ? subject
          : shortAddr(standing?.address ?? subject));

  const asOfRaw = standing?.freshnessWatermark?.asOfIso ?? null;
  const asOfShort = asOfRaw ? `${asOfRaw.slice(11, 16)} UTC` : "Live";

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
    setSubject(trimmed);
  };

  return (
    <>
      {/* Card 1: TandaHBS Crown Hero Card */}
      <InstrumentCard testId="home-tandahbs-crown" ariaLabel="TandaHBS Wallet Trust Crown">
        <div className="flex items-center justify-between gap-2">
          <span
            data-testid={signedIn && username ? "home-greeting" : "home-subject-handle"}
            className="truncate text-[12px] font-medium text-[#94A0B8]"
          >
            {displayLabel}
          </span>
          <span
            data-testid="showcase-asof-stamp"
            className="shrink-0 text-[12px] tabular-nums text-[#647087]"
          >
            {loading ? "Syncing..." : asOfShort}
          </span>
        </div>

        <div className="mt-3 flex items-center gap-4">
          <div className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center">
            <svg
              viewBox="0 0 60 60"
              width="60"
              height="60"
              role="img"
              aria-label={`Standing gauge ${score} of 100`}
              data-testid="home-crown-gauge"
            >
              <circle
                cx="30"
                cy="30"
                r={gaugeR}
                fill="none"
                stroke="#171E2C"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={`${arcLen.toFixed(2)} ${gaugeCirc.toFixed(2)}`}
                transform="rotate(150 30 30)"
              />
              <circle
                cx="30"
                cy="30"
                r={gaugeR}
                fill="none"
                stroke={isQuarantined ? "#EF4444" : "#38BDF8"}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={`${activeLen.toFixed(2)} ${gaugeCirc.toFixed(2)}`}
                transform="rotate(150 30 30)"
              />
            </svg>
            <span
              className={`absolute text-[14px] font-semibold tabular-nums ${
                isQuarantined ? "text-[#EF4444]" : "text-[#F5F7FA]"
              }`}
            >
              {score}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <MetricDisplay
              value={String(score)}
              suffix="/ 100"
              tone={isQuarantined ? "veto" : "zima"}
              testId="home-crown-score"
            />
            <p className="mt-1 flex items-center gap-2 text-[12px] leading-[16px] text-[#94A0B8]">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  isQuarantined ? "bg-[#EF4444]" : "bg-[#10B981]"
                }`}
                aria-hidden="true"
              />
              <span className="truncate">
                {isQuarantined
                  ? "Restricted 0/100 · Escrow blocked"
                  : `Verified Standing · Floor ${verifiedFloor} · 6 chains private`}
              </span>
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="v3-well mt-4 flex h-11 items-center gap-1 pl-3 pr-1">
          <label htmlFor="v3-home-scan" className="sr-only">
            Check @username or 0x wallet
          </label>
          <input
            id="v3-home-scan"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Check @username or 0x..."
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-[#F5F7FA] placeholder:text-[#647087] focus:outline-none"
          />
          <button
            type="submit"
            data-tap-tight="true"
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-[#242E42] px-3 text-[12px] font-semibold text-[#F5F7FA]"
          >
            Check
          </button>
        </form>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px]">
          <p
            data-testid="home-crown-verdict"
            className={`min-w-0 truncate ${isQuarantined ? "font-semibold text-[#EF4444]" : "text-[#94A0B8]"}`}
          >
            {isQuarantined ? "Restricted 0/100 · Split blocked" : "Safe to split · Balances stay private"}
          </p>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="home-inspect-signals-btn"
            onClick={() => setSheetOpen(true)}
            className="inline-flex min-h-[36px] shrink-0 items-center px-1 text-[12px] font-semibold text-[#38BDF8] hover:underline"
          >
            Signals
          </button>
        </div>
      </InstrumentCard>

      {/* Card 2: Twin Launchpad (TandaBill & TandaSave) above the first fold */}
      <InstrumentCard testId="home-instruments-card" ariaLabel="Tanda Instruments" flush>
        <Link
          href="/create"
          data-testid="home-launch-tandabill-new"
          className="flex min-h-[72px] items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-white/[0.02]"
        >
          <div className="min-w-0">
            <div className="text-[16px] font-semibold leading-[22px] tracking-[-0.01em] text-[#F5F7FA]">
              Split a Bill
            </div>
            <p className="mt-0.5 truncate text-[12px] leading-[16px] text-[#94A0B8]">
              $0 fee escrow in USDC or WLD
            </p>
          </div>
          <span
            data-cta=""
            className="inline-flex h-10 min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-[#EC4899] px-4 text-[13px] font-semibold text-[#FFFFFF] whitespace-nowrap"
          >
            New Split →
          </span>
        </Link>

        <Link
          href="/save"
          data-testid="home-launch-tandasave-save"
          className="v3-divider flex min-h-[72px] items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-white/[0.02]"
        >
          <div className="min-w-0">
            <div className="text-[16px] font-semibold leading-[22px] tracking-[-0.01em] text-[#F5F7FA]">
              Reserve Rates
            </div>
            <p className="mt-0.5 truncate text-[12px] font-medium leading-[16px] tabular-nums text-[#38BDF8]">
              {headlineMetric}
            </p>
          </div>
          <span className="inline-flex h-10 min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-[#171E2C] px-4 text-[13px] font-semibold text-[#F5F7FA] whitespace-nowrap">
            Save →
          </span>
        </Link>
      </InstrumentCard>

      {/* Card 3: Active Splits */}
      <InstrumentCard id="how-it-works" testId="home-active-table" ariaLabel="Active Splits">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[16px] font-semibold leading-[22px] tracking-[-0.01em] text-[#F5F7FA]">
            Active Splits
          </h2>
          <V3CompanionPill
            href="https://tandabill.world/trust/"
            label="Details on tandabill.world ↗"
            testId="home-companion-pill"
          />
        </div>
        {activeTableSlot ? (
          activeTableSlot
        ) : (
          <div className="flex items-center justify-between gap-3 text-[14px]">
            <p className="text-[#94A0B8]">No open splits right now.</p>
            <Link href="/learn" className="shrink-0 font-semibold text-[#38BDF8]">
              Try a 30s demo →
            </Link>
          </div>
        )}
      </InstrumentCard>

      <DetailSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Standing Signals"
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

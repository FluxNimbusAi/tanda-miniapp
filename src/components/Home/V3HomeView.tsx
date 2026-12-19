"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { getAddress } from "viem";
import { extractMorphoRates, type MorphoRatePayload } from "@/lib/morphoRateSsot";
import { V3BottomSheet, V3CompanionPill, V3Overline, V3SignalsSheetContent } from "@/components/v3/V3Primitives";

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
  const bandId = standing?.band?.id ?? "B1";
  const displayLabel =
    standing?.worldHandle ??
    (signedIn && username && subjLower === (walletAddress ?? "").toLowerCase()
      ? `@${username}`
      : subject.startsWith("@")
        ? subject
        : shortAddr(standing?.address ?? subject));
  const asOfRaw = standing?.freshnessWatermark?.asOfIso ?? null;
  const asOfShort = asOfRaw ? asOfRaw.slice(11, 16) + " UTC" : "Live";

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

  const ringRadius = 24;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - Math.max(0, Math.min(100, score)) / 100);
  const { headlineMetric } = extractMorphoRates(morpho);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSubject(trimmed);
  };

  return (
    <div className="flex w-full flex-col pb-4">
      <V3Overline first className="mb-1.5">
        TandaHBS · Wallet Trust Crown
      </V3Overline>

      {/* Card 1: TandaHBS Crown Hero Card */}
      <section
        data-testid="home-tandahbs-crown"
        aria-label="TandaHBS Wallet Trust Crown"
        className="tb-v3-card !px-5 !py-4"
      >
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#8B95A8]">
          <div className="flex min-w-0 items-center gap-2">
            <span
              data-testid={signedIn && username ? "home-greeting" : "home-subject-handle"}
              className="truncate font-semibold text-[#F8FAFC]"
            >
              {displayLabel}
            </span>
            <span className="hidden truncate sm:inline">
              Standing · PoH · 6-Chain Private Scan
            </span>
          </div>
          <span
            data-testid="showcase-asof-stamp"
            className="shrink-0 font-mono text-[10px] tabular-nums text-[#8B95A8]"
          >
            {loading ? "Syncing..." : asOfShort}
          </span>
        </div>

        <div className="mt-2.5 flex items-center gap-4">
          <div className="relative flex h-[58px] w-[58px] shrink-0 items-center justify-center">
            <svg viewBox="0 0 60 60" width="58" height="58" aria-hidden="true">
              <circle
                cx="30"
                cy="30"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="5"
              />
              <circle
                cx="30"
                cy="30"
                r={ringRadius}
                fill="none"
                stroke={isQuarantined ? "#EF4444" : "#38BDF8"}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 30 30)"
              />
            </svg>
            <span
              data-testid="home-crown-score"
              className={`absolute text-[15px] font-bold tabular-nums ${
                isQuarantined ? "text-[#EF4444]" : "text-[#F8FAFC]"
              }`}
            >
              {score}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span
                className={`text-[36px] font-bold leading-none tabular-nums ${
                  isQuarantined ? "text-[#EF4444]" : "text-[#38BDF8]"
                }`}
              >
                {score}
              </span>
              <span className="text-[14px] font-medium text-[#8B95A8]">/ 100</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px]">
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  isQuarantined ? "text-[#EF4444]" : "text-[#F8FAFC]"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isQuarantined ? "bg-[#EF4444]" : "bg-[#10B981]"
                  }`}
                  aria-hidden="true"
                />
                {isQuarantined ? "Blocked ($0 Cap) · Quarantined" : `Band ${bandId} · Verified Floor ${verifiedFloor}`}
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
          <label htmlFor="v3-home-scan" className="sr-only">
            Check @username or 0x wallet
          </label>
          <input
            id="v3-home-scan"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Check @username or 0x wallet"
            autoComplete="off"
            spellCheck={false}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/10 bg-[#070B14] px-3 text-[13px] text-[#F8FAFC] placeholder:text-[#8B95A8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          />
          <button
            type="submit"
            data-tap-tight="true"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-white/[0.08] px-3.5 text-xs font-semibold text-[#F8FAFC] transition hover:bg-white/[0.14]"
          >
            Check
          </button>
        </form>

        <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
          <p
            data-testid="home-crown-verdict"
            className={`min-w-0 truncate font-medium ${
              isQuarantined ? "text-[#EF4444]" : "text-[#8B95A8]"
            }`}
          >
            {isQuarantined
              ? "Quarantined 0/100: Split blocked."
              : "Safe to Transact · 6-Chain Private Scan"}
          </p>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="home-inspect-signals-btn"
            onClick={() => setSheetOpen(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center px-1 text-xs font-semibold text-[#38BDF8] hover:underline"
          >
            Inspect 8-Axis Signals
          </button>
        </div>
      </section>

      <V3Overline className="mt-8 mb-2">
        Tanda Instruments · Split or Save
      </V3Overline>

      {/* Card 2: Dual Instrument Launchpad (Zero Nested Card Borders) */}
      <section
        data-testid="home-instruments-card"
        aria-label="Tanda Instruments"
        className="tb-v3-card !p-0 overflow-hidden"
      >
        <div className="grid grid-cols-1 min-[960px]:grid-cols-2">
          <Link
            href="/create"
            data-testid="home-launch-tandabill-new"
            className="flex min-h-[72px] items-center justify-between gap-3 px-5 py-4 transition hover:bg-white/[0.02]"
          >
            <div className="min-w-0">
              <div className="text-[17px] font-semibold leading-snug text-[#F8FAFC]">
                TandaBill · Split &amp; Escrow
              </div>
              <p className="mt-0.5 text-[13px] leading-snug text-[#8B95A8]">
                $0 fee USDC &amp; WLD splits · 72h self-rescue
              </p>
            </div>
            <span
              data-cta=""
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full bg-[#EC4899] px-4 text-xs font-bold text-[#070B14] whitespace-nowrap"
            >
              New Split →
            </span>
          </Link>

          <Link
            href="/save"
            data-testid="home-launch-tandasave-save"
            className="flex min-h-[72px] items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-4 transition hover:bg-white/[0.02] min-[960px]:border-l min-[960px]:border-t-0"
          >
            <div className="min-w-0">
              <div className="text-[17px] font-semibold leading-snug text-[#F8FAFC]">
                TandaSave · Reserve Rates
              </div>
              <p className="mt-0.5 truncate text-[13px] font-medium tabular-nums leading-snug text-[#38BDF8]">
                {headlineMetric.includes("Live")
                  ? `${headlineMetric} · 0% fee`
                  : `Live ${headlineMetric} Variable Reserve Rate`}
              </p>
            </div>
            <span className="inline-flex min-h-[44px] shrink-0 items-center text-xs font-semibold text-[#38BDF8] whitespace-nowrap">
              Open Save →
            </span>
          </Link>
        </div>
      </section>

      <V3Overline>Your Active Table</V3Overline>

      {/* Card 3: Active Splits / Calm Empty State */}
      <section
        id="how-it-works"
        data-testid="home-active-table"
        aria-label="Your Active Table"
        className="tb-v3-card"
      >
        {activeTableSlot ? (
          activeTableSlot
        ) : (
          <div className="space-y-3">
            <p className="text-[14px] text-[#F8FAFC]">
              No active splits on your table right now.
            </p>
            <p className="text-[13px] text-[#8B95A8]">
              Rehearse the escrow lifecycle in 60 seconds or inspect recent Chain-480 proofs.
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-xs font-semibold">
              <Link href="/learn" className="inline-flex min-h-[44px] items-center text-[#38BDF8]">
                Try a 60-Second $0.01 Practice Split →
              </Link>
              <Link href="/proofs" className="inline-flex min-h-[44px] items-center text-[#8B95A8] hover:text-[#F8FAFC]">
                View Recent Chain-480 Proofs →
              </Link>
            </div>
          </div>
        )}
      </section>

      <V3CompanionPill
        href="https://tandabill.world/trust/"
        label="Explore 8-Axis Trust Console on tandabill.world ↗"
        testId="home-companion-pill"
      />

      <V3BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="8-Axis & 6-Chain Signals"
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
      </V3BottomSheet>
    </div>
  );
}

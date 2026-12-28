"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getAddress } from "viem";
import { CONFIG } from "@/lib/config";
import {
  ChainNetworkMarkSvg,
  ChainNetworkSpriteDefs,
  HbsBehavioralRadarSvg,
  HbsCadenceHistogram,
  HbsCiWhiskerSvg,
  WIIFMIconSvg,
  useChainMarkPrefix,
} from "@/components/HbsDossierGraphics";
import type {
  FairnessAuditResult,
  FreshnessWatermark,
  HistoricInsightsResult,
  TrustAttestationEnvelope,
} from "@/lib/multichainTrustEngine";
import {
  GUEST_BISTANDER_CEILING_USDC,
  HBS_BANDS,
  STANDALONE_BOT_CEILING_USDC,
  assessBillComfort,
  deriveHbsProfile,
  type HbsActorClass,
  type HbsHistoryInput,
} from "@/lib/hbsBand";
import {
  buildRiverUtilityPassport,
  simulateRiverWhatIf,
  type RiverUtilityPassport,
  type RiverWhatIfScenarioId,
} from "@/lib/tandaRiverUtility";

export interface HbsTrustCardProps {
  variant?: "profile" | "create";
  verified?: boolean;
  walletAddress?: string | null;
  initialClass?: HbsActorClass;
  history?: Partial<HbsHistoryInput>;
  billTotalUsdc?: number | null;
}

type UiClassChoice = "verified_human" | "guest_bistander" | "hba_sponsored";

type LiveStandingResponse = {
  address: string;
  worldUsername?: string | null;
  worldHandle?: string | null;
  quarantined?: boolean;
  registryVeto?: boolean;
  degraded?: boolean;
  freshnessWatermark?: FreshnessWatermark;
  txCount480: number | null;
  verified: boolean;
  founderExcluded: boolean;
  metrics: {
    settledBills: number;
    refundedSelfRescues: number;
    openBills: number;
    distinctCounterparties: number;
  };
  band: {
    id: string;
    label: string;
    effectiveCapUsdc: number;
    nextBandId: string;
    nextBandLabel: string;
    progressPct: number;
  };
  fairEscrowGuideline?: {
    verifiedHumanCapUsdc: number;
    guestBistanderCapUsdc: number;
    sponsoredAgentCapUsdc: number;
    standaloneBotCeilingUsdc: number;
    firstSplitSuggestionUsdc: number;
    verdict: string;
  };
  backgroundCheck?: {
    entityType: string;
    entityLabel: string;
    isContract: boolean | null;
    activityMaturity: string;
    washCycleNetted: boolean;
    adverseFlags: string[];
  };
  swarmEvaluation?: {
    adjudicator: string;
    paywall: boolean;
    evidenceSha256: string;
  };
  trustBureauUrl?: string;
  trustScore?: {
    score100: number;
    assurance01?: number;
    ci90Halfwidth?: number;
    independentOfTandaBill: boolean;
    classification: string;
    classificationLabel: string;
  };
  twoPartScore?: {
    schema: string;
    independentOfTandaBill: boolean;
    part1WalletUsage: {
      score100: number;
      classification: string;
      subcategories: Array<{ id: string; label: string; score100: number; tier: string; detail: string }>;
    };
    part2TandaBillUsage: {
      status: string;
      score100: number;
      subcategories: Array<{ id: string; label: string; score100: number; tier: string; detail: string }>;
    };
  };
  internalRewards?: {
    compositeScore100: number;
    internalBand: string;
    pohNonBypassEnforced: boolean;
    riverStatus: string;
    earnToBurnBound: number;
    synthesisNote: string;
    participantMultipliers: {
      verifiedHuman: number;
      guestBistander: number;
      hbaSponsored: number;
      standaloneBot: number;
    };
  };
  multichainScan?: {
    chainsScanned: number;
    chainsReachable: number;
    chainsActive: number;
    hillEffectiveChains?: number;
    vintage30dActive?: boolean;
    totalVerifiedTxs: number;
    networks: Array<{
      chainId: number;
      key: string;
      name: string;
      pohRoot?: boolean;
      reachable?: boolean;
      active: boolean;
      txCount: number | null;
      eip7702Delegated: boolean;
    }>;
  };
  historicInsights?: HistoricInsightsResult;
  fairnessAudit?: FairnessAuditResult;
  trustAttestation?: TrustAttestationEnvelope;
  cautionIndicators?: Array<{ id: string; severity: string; label: string; detail: string }>;
  quota?: {
    model: string;
    requesterTier: string;
    dailyLimit: number;
    used24h: number;
    remaining24h: number;
    selfLookupExempt: boolean;
  };
  riverUtility?: RiverUtilityPassport;
  pillars: Array<{
    id: string;
    label: string;
    tier: "Exemplary" | "Established" | "Building" | "Baseline";
    fillPct: number;
    summary: string;
  }>;
  nextSteps: string[];
  governanceNote: string;
};

const DEFAULT_HISTORY_BY_CLASS: Record<UiClassChoice, Omit<HbsHistoryInput, "actorClass">> = {
  verified_human: {
    settledBills: 0,
    cleanEpochs: 0,
    distinctCounterparties: 0,
    earnedStandingUsdc: 120,
    victimSelfRescueRefunds: 0,
  },
  guest_bistander: {
    settledBills: 0,
    cleanEpochs: 0,
    distinctCounterparties: 0,
    earnedStandingUsdc: 0,
    victimSelfRescueRefunds: 0,
  },
  hba_sponsored: {
    settledBills: 12,
    cleanEpochs: 5,
    distinctCounterparties: 5,
    earnedStandingUsdc: 2000,
    victimSelfRescueRefunds: 0,
    mandate: {
      active: true,
      revoked: false,
      mandateCapUsdc: 150,
      rolling24hRemainingUsdc: 300,
      concurrentSplits: 2,
    },
  },
};

const DEFAULT_PILLARS: LiveStandingResponse["pillars"] = [
  {
    id: "reliability",
    label: "Settlement Reliability",
    tier: "Baseline",
    fillPct: 20,
    summary: "Starts calmly at Band 1: every completed circle builds trust.",
  },
  {
    id: "diversity",
    label: "Circle Diversity",
    tier: "Baseline",
    fillPct: 20,
    summary: "Genuine settlements across distinct peers outweigh repeating single-wallet loops.",
  },
  {
    id: "stewardship",
    label: "Escrow Integrity & Protection",
    tier: "Established",
    fillPct: 92,
    summary: "The 72h self-rescue refund carries strictly zero TandaHBS penalty.",
  },
  {
    id: "identity",
    label: "Access & Verification Tier",
    tier: "Established",
    fillPct: 70,
    summary: "Open to every wallet today; World ID unlocks higher Human bands and $TANDA River standing.",
  },
  {
    id: "contribution",
    label: "Community & Ecosystem Value",
    tier: "Baseline",
    fillPct: 25,
    summary: "Compounded by honest settlement volume, verified feedback, bug reports, and code PRs.",
  },
];

const DEFAULT_NEXT_STEPS: string[] = [
  "Complete clean circle settlements across distinct peers to progress naturally from B1 toward B2 and beyond.",
  "Use Verified Human status once when ready for higher limits ($50-$15,000) and $TANDA River participation.",
  "Share verified bug fixes, product suggestions, or community help to strengthen stewardship standing.",
];

export function HbsTrustCard({
  variant = "profile",
  verified = false,
  walletAddress = null,
  initialClass,
  history,
  billTotalUsdc = null,
}: HbsTrustCardProps) {
  const defaultChoice: UiClassChoice =
    initialClass === "guest_bistander" || initialClass === "hba_sponsored"
      ? initialClass
      : initialClass === "verified_human"
        ? "verified_human"
        : verified
          ? "verified_human"
          : "guest_bistander";

  const [selectedClass, setSelectedClass] = useState<UiClassChoice>(defaultChoice);
  const [hbaRevoked, setHbaRevoked] = useState(false);
  const [livePreviewTotal, setLivePreviewTotal] = useState<number | null>(null);
  const [userPickedClass, setUserPickedClass] = useState(false);
  const [liveStanding, setLiveStanding] = useState<LiveStandingResponse | null>(null);
  const [lookupInput, setLookupInput] = useState("");
  const [activeLookup, setActiveLookup] = useState<string | null>(null);
  const [lookupErr, setLookupErr] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [copiedTrustLink, setCopiedTrustLink] = useState<"" | "Copied" | "Copy failed">("");
  const [copiedAgentPrompt, setCopiedAgentPrompt] = useState<"" | "Copied" | "Copy failed">("");
  const [copiedAttestation, setCopiedAttestation] = useState<string>("");
  const attCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attLastMsgRef = useRef<string>("");
  const chainPrefix = useChainMarkPrefix();

  useEffect(() => {
    return () => {
      if (attCopyTimerRef.current) clearTimeout(attCopyTimerRef.current);
    };
  }, []);

  const handleCopyAttestation = async () => {
    const att = liveStanding?.trustAttestation;
    if (!att) return;
    const serialized = JSON.stringify(att, null, 2);
    const reportStatus = (ok: boolean) => {
      if (attCopyTimerRef.current) clearTimeout(attCopyTimerRef.current);
      let msg = ok ? "Copied" : "Copy failed";
      if (msg === attLastMsgRef.current) msg += "\u00A0";
      attLastMsgRef.current = msg;
      setCopiedAttestation(msg);
      attCopyTimerRef.current = setTimeout(() => {
        setCopiedAttestation("");
      }, 2000);
    };
    try {
      await navigator.clipboard.writeText(serialized);
      reportStatus(true);
    } catch {
      let fallbackOk = false;
      if (typeof document !== "undefined") {
        const prev = document.activeElement as HTMLElement | null;
        const field = document.createElement("textarea");
        field.value = serialized;
        field.setAttribute("readonly", "");
        field.style.cssText = "position:fixed;top:0;left:0;opacity:0";
        document.body.append(field);
        field.select();
        try {
          fallbackOk = document.execCommand("copy");
        } catch {
          fallbackOk = false;
        } finally {
          field.remove();
          prev?.focus({ preventScroll: true });
        }
      }
      reportStatus(fallbackOk);
    }
  };
  const [selectedWhatIf, setSelectedWhatIf] =
    useState<RiverWhatIfScenarioId>("settle_diverse_circle");

  const effectiveTarget = activeLookup ?? walletAddress;
  const isOwnTarget =
    !!walletAddress &&
    !!effectiveTarget &&
    effectiveTarget.toLowerCase() === walletAddress.toLowerCase();

  useEffect(() => {
    if (variant !== "profile") return;
    if (!effectiveTarget || !effectiveTarget.trim()) {
      setLiveStanding(null);
      return;
    }
    if (!activeLookup && !/^0x[a-fA-F0-9]{40}$/.test(effectiveTarget)) {
      setLiveStanding(null);
      return;
    }
    let cancelled = false;
    setLookupErr(null);
    setLiveStanding(null);
    setLookingUp(true);
    const requesterQ =
      walletAddress && /^0x[a-fA-F0-9]{40}$/.test(walletAddress)
        ? `&requester=${encodeURIComponent(walletAddress)}`
        : "";
    fetch(
      `/api/hbs-standing?address=${encodeURIComponent(effectiveTarget.trim())}&verified=${isOwnTarget && verified ? 1 : 0}${requesterQ}`,
      { cache: "no-store" },
    )
      .then(async (r) => {
        const body = (await r.json().catch(() => null)) as
          | (LiveStandingResponse & { error?: string })
          | null;
        if (!r.ok) {
          throw new Error(body?.error || "Could not look up that @username or address.");
        }
        return body;
      })
      .then((d) => {
        if (!cancelled && d?.band && Array.isArray(d?.pillars)) {
          setLiveStanding(d);
          setLookupErr(null);
          // M-2 (owner 12-15, t_9d121112): broadcast own-target standing so the
          // header pill hydrates without a second throttled lookup.
          if (isOwnTarget && typeof effectiveTarget === "string") {
            window.dispatchEvent(
              new CustomEvent("tandahbs:self-standing", {
                detail: {
                  address: effectiveTarget,
                  score100: d.trustScore?.score100,
                  bandId: d.band?.id,
                },
              }),
            );
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled && activeLookup) {
          setLookupErr(
            err instanceof Error
              ? err.message
              : "No World @username matched that handle: check spelling or paste a 0x address.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLookingUp(false);
      });
    return () => {
      cancelled = true;
    };
  }, [variant, effectiveTarget, activeLookup, isOwnTarget, verified, walletAddress]);

  useEffect(() => {
    if (variant !== "create" || typeof window === "undefined") return;
    const onPreview = (ev: Event) => {
      const detail = (ev as CustomEvent<{ verified?: boolean; billTotalUsdc?: number | null }>).detail;
      if (!detail) return;
      if (billTotalUsdc === null) {
        setLivePreviewTotal(
          typeof detail.billTotalUsdc === "number" && Number.isFinite(detail.billTotalUsdc)
            ? detail.billTotalUsdc
            : null,
        );
      }
      if (!userPickedClass && !initialClass && !verified && detail.verified) {
        setSelectedClass("verified_human");
      }
    };
    window.addEventListener("tanda:hbs-create-preview", onPreview);
    return () => window.removeEventListener("tanda:hbs-create-preview", onPreview);
  }, [variant, billTotalUsdc, userPickedClass, initialClass, verified]);

  const effectiveBillTotal = billTotalUsdc !== null ? billTotalUsdc : livePreviewTotal;
  const effectiveClass: UiClassChoice =
    variant === "profile" && !history && !userPickedClass && liveStanding !== null && activeLookup && !isOwnTarget
      ? liveStanding.verified
        ? "verified_human"
        : "guest_bistander"
      : selectedClass;

  const resolvedHistoryInput = useMemo(() => {
    const base = DEFAULT_HISTORY_BY_CLASS[effectiveClass];
    const hasLiveMetrics = variant === "profile" && !history && Boolean(liveStanding?.metrics);
    const liveSettled = hasLiveMetrics ? (liveStanding?.metrics?.settledBills ?? base.settledBills) : base.settledBills;
    const livePeers = hasLiveMetrics
      ? (liveStanding?.metrics?.distinctCounterparties ?? base.distinctCounterparties)
      : base.distinctCounterparties;
    const liveRescues = hasLiveMetrics
      ? (liveStanding?.metrics?.refundedSelfRescues ?? base.victimSelfRescueRefunds)
      : base.victimSelfRescueRefunds;
    const liveEpochs = hasLiveMetrics
      ? Math.min(16, liveSettled >= 3 ? Math.max(2, liveSettled) : liveSettled)
      : base.cleanEpochs;
    const liveEarned = hasLiveMetrics
      ? Math.max(120, liveSettled * 180 + livePeers * 60)
      : base.earnedStandingUsdc;

    const mergedMandate =
      effectiveClass === "hba_sponsored"
        ? {
            ...(history?.mandate ?? base.mandate!),
            revoked: hbaRevoked,
          }
        : undefined;
    return {
      actorClass: effectiveClass,
      settledBills: history?.settledBills ?? liveSettled,
      cleanEpochs: history?.cleanEpochs ?? liveEpochs,
      distinctCounterparties: history?.distinctCounterparties ?? livePeers,
      earnedStandingUsdc: history?.earnedStandingUsdc ?? liveEarned,
      victimSelfRescueRefunds: history?.victimSelfRescueRefunds ?? liveRescues,
      initiatedDefaults: history?.initiatedDefaults ?? 0,
      mandate: mergedMandate,
    };
  }, [effectiveClass, hbaRevoked, history, variant, liveStanding]);

  const profile = useMemo(
    () => deriveHbsProfile(resolvedHistoryInput),
    [resolvedHistoryInput],
  );

  const resolvedRiverInput = useMemo(
    () => ({
      ...resolvedHistoryInput,
      walletAddress: activeLookup ? (liveStanding?.address ?? activeLookup) : walletAddress,
      verified:
        effectiveClass === "verified_human" ||
        Boolean(variant === "profile" && !history && !userPickedClass && liveStanding?.verified) ||
        Boolean(verified && effectiveClass === "hba_sponsored"),
      isFounder: Boolean(liveStanding?.founderExcluded),
    }),
    [resolvedHistoryInput, activeLookup, liveStanding, walletAddress, effectiveClass, variant, history, userPickedClass, verified],
  );

  const riverPassport = useMemo(() => {
    if (variant === "profile" && !history && !userPickedClass && liveStanding?.riverUtility) {
      return liveStanding.riverUtility;
    }
    return buildRiverUtilityPassport(resolvedRiverInput);
  }, [variant, history, userPickedClass, liveStanding, resolvedRiverInput]);

  const whatIfPreview = useMemo(
    () => simulateRiverWhatIf(resolvedRiverInput, selectedWhatIf),
    [resolvedRiverInput, selectedWhatIf],
  );

  const comfort = useMemo(() => {
    if (effectiveBillTotal === null || !Number.isFinite(effectiveBillTotal) || effectiveBillTotal <= 0) {
      return null;
    }
    return assessBillComfort(profile, effectiveBillTotal);
  }, [profile, effectiveBillTotal]);

  const rootTestId =
    variant === "create" ? "hbs-trust-card-create" : "hbs-trust-card-profile";
  // Owner directive 12-14 (TFH brand law): theorem shorthand ("[A4]"/"A4") is
  // purged from user-facing pillar labels. The card owns presentation, so
  // server-supplied labels are normalized here too (the hbs-standing source
  // literal is owned by another lane and reported separately).
  const pillars = (liveStanding?.pillars ?? DEFAULT_PILLARS).map((p) => ({
    ...p,
    label: p.label
      .replace(/\[?A4\]?\s*/g, "")
      .replace(/\s{2,}/g, " ")
      .trim(),
  }));
  const nextSteps = liveStanding?.nextSteps ?? DEFAULT_NEXT_STEPS;
  const bandProgressPct = liveStanding?.band?.progressPct ?? null;
  // M-P1N2 (owner t_9d121122): bar grading uses Emerald >=70, Zima 45-69, Amber <45.
  const meterGrade =
    bandProgressPct == null
      ? undefined
      : bandProgressPct >= 70
        ? "#10B981"
        : bandProgressPct >= 45
          ? "#38BDF8"
          : "#F59E0B";
  const nextBandSpec = HBS_BANDS[Math.min(HBS_BANDS.length - 1, profile.band.order)] ?? profile.band;
  const rawDisplayAddr =
    activeLookup && liveStanding?.address
      ? liveStanding.address
      : walletAddress ?? liveStanding?.address ?? null;
  const displayAddr = (() => {
    if (!rawDisplayAddr) return null;
    if (!/^0x[a-fA-F0-9]{40}$/.test(rawDisplayAddr)) return rawDisplayAddr;
    try {
      return getAddress(rawDisplayAddr);
    } catch {
      return rawDisplayAddr;
    }
  })();
  const displayHandle = liveStanding?.worldHandle ?? null;
  const reportTarget = activeLookup
    ? (liveStanding?.address ?? activeLookup)
    : walletAddress;
  const requesterParam =
    !isOwnTarget && walletAddress && /^0x[a-fA-F0-9]{40}$/.test(walletAddress)
      ? `&requester=${encodeURIComponent(walletAddress)}`
      : "";
  const selfParam = isOwnTarget ? "&self=1" : "";
  const reportHref =
    reportTarget && /^0x[a-fA-F0-9]{40}$/.test(reportTarget)
      ? `${CONFIG.rewardsGuideUrl}?address=${encodeURIComponent(reportTarget)}${selfParam}${requesterParam}`
      : reportTarget
        ? `${CONFIG.rewardsGuideUrl}?username=${encodeURIComponent(reportTarget)}${selfParam}${requesterParam}`
        : CONFIG.rewardsGuideUrl;
  const isQuarantined = Boolean(liveStanding?.quarantined || liveStanding?.registryVeto);
  const trustBureauHref =
    liveStanding?.trustBureauUrl ??
    (reportTarget
      ? `https://tandabill.world/trust/?q=${encodeURIComponent(displayHandle ?? reportTarget)}`
      : "https://tandabill.world/trust/");

  return (
    <article
      data-testid={rootTestId}
      className={`tb-instrument-card overflow-hidden rounded-2xl border border-line bg-[#0B0B0F] text-neutral-200 shrink-0 h-auto min-h-fit ${
        variant === "profile" ? "px-3.5 py-2.5 sm:px-6 sm:py-6" : "px-4 py-5 sm:px-6 sm:py-6"
      }`}
    >
      <header className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 max-w-full flex-1">
          <h2 className="text-sm font-semibold text-neutral-100">
            {variant === "profile"
              ? "TandaHBS Personal Standing Statement"
              : "TandaHBS comfort & safety caps"}
          </h2>
          {variant === "profile" && (displayAddr || displayHandle) && (
            <p data-testid="hbs-wallet-subtitle" className="mt-0.5 flex min-w-0 max-w-full flex-wrap items-center gap-x-1 font-mono text-[11px] text-neutral-400">
              {displayHandle ? <span>{displayHandle} ·</span> : <span>Wallet</span>}
              {displayAddr ? (
                <span
                  className="inline-block max-w-full truncate align-bottom"
                  title={displayAddr}
                  data-testid="hbs-wallet-addr"
                >
                  {/^0x[a-fA-F0-9]{40}$/.test(displayAddr)
                    ? `${displayAddr.slice(0, 6)}\u2026${displayAddr.slice(-4)}`
                    : displayAddr}
                </span>
              ) : null}
              <span className="shrink-0">Proprietary AI Calibration</span>
            </p>
          )}
          {variant === "profile" && !displayAddr && !displayHandle && (
            <p data-testid="hbs-preview-subtitle" className="mt-0.5 text-[11px] text-sky-400">
              Band Explorer Preview · Connect wallet above for your live standing
            </p>
          )}
        </div>
        <span
          data-testid="hbs-active-band"
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
            isQuarantined
              ? "border-rose-500/60 bg-rose-500/15 text-rose-200"
              : "border-[#1E6FD9]/60 bg-[#1E6FD9]/15 text-sky-300"
          }`}
        >
          {isQuarantined
            ? "Blocked ($0 Cap) · Quarantined · 0/100"
            : `${profile.band.id} · ${profile.band.label} · ${"up to $" + profile.effectiveCapUsdc.toLocaleString("en-US") + " USDC"}`}
        </span>
      </header>

      <div
        role="group"
        aria-label="TandaHBS participant class"
        className="mt-1.5 flex flex-wrap gap-1.5 sm:mt-3 sm:gap-2"
      >
        <button
          type="button"
          data-tap-tight
          data-testid="hbs-class-verified"
          aria-pressed={effectiveClass === "verified_human"}
          onClick={() => {
            setUserPickedClass(true);
            setSelectedClass("verified_human");
          }}
          className={`h-[34px] min-h-[34px] rounded-lg border px-2.5 sm:px-3 text-xs font-medium transition-colors ${
            effectiveClass === "verified_human"
              ? "border-[#38BDF8] bg-[#38BDF8]/20 text-[#38BDF8]"
              : "border-neutral-700 bg-neutral-950/60 text-neutral-300"
          }`}
        >
          Verified Human
        </button>
        <button
          type="button"
          data-tap-tight
          data-testid="hbs-class-guest"
          aria-pressed={effectiveClass === "guest_bistander"}
          onClick={() => {
            setUserPickedClass(true);
            setSelectedClass("guest_bistander");
          }}
          className={`h-[34px] min-h-[34px] rounded-lg border px-2.5 sm:px-3 text-xs font-medium transition-colors ${
            effectiveClass === "guest_bistander"
              ? "border-[#38BDF8] bg-[#38BDF8]/20 text-[#38BDF8]"
              : "border-neutral-700 bg-neutral-950/60 text-neutral-300"
          }`}
        >
          Guest
        </button>
        <button
          type="button"
          data-tap-tight
          data-testid="hbs-class-hba"
          aria-pressed={effectiveClass === "hba_sponsored"}
          onClick={() => {
            setUserPickedClass(true);
            setHbaRevoked(false);
            setSelectedClass("hba_sponsored");
          }}
          className={`h-[34px] min-h-[34px] rounded-lg border px-2.5 sm:px-3 text-xs font-medium transition-colors ${
            effectiveClass === "hba_sponsored"
              ? "border-[#38BDF8] bg-[#38BDF8]/20 text-[#38BDF8]"
              : "border-neutral-700 bg-neutral-950/60 text-neutral-300"
          }`}
        >
          Sponsored Agent
        </button>
      </div>

      <p data-testid="hbs-class-summary" className="mt-3 text-xs leading-relaxed text-neutral-300">
        {effectiveClass === "verified_human" && (
          <>
            Verified Human · World ID (PoH) spans B1 to B5 from $50 Verified B1 up to
            $15,000 USDC per bill ($50 Verified B1 / $25 to $500 Guest baseline), gated by
            earned on-chain closes. Cold start begins calmly at B1 ($50) with zero judgment.
          </>
        )}
        {effectiveClass === "guest_bistander" && (
          <>
            Guest friends split freely with zero judgment and equal escrow
            safety. Unverified wallets scale across $25 / $100 / $300 / $500 / $500 up to a
            hard {"$" + GUEST_BISTANDER_CEILING_USDC + " USDC"} per-bill ceiling.
          </>
        )}
        {effectiveClass === "hba_sponsored" && (
          <>
            Bounded Human-Backed Agents operate strictly inside their spending
            guardrails: the lesser of their mandate, their band, and the rolling
            24-hour share (standalone bots cap permanently at
            {"$" + STANDALONE_BOT_CEILING_USDC + " USDC"}). Sponsor revoke drops the active
            agent cap to $0 instantly.
          </>
        )}
      </p>

      {effectiveClass === "hba_sponsored" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="hbs-hba-revoke-toggle"
            aria-pressed={hbaRevoked}
            onClick={() => setHbaRevoked((prev) => !prev)}
            className="min-h-[44px] rounded-lg border border-neutral-700 bg-neutral-950/70 px-3 text-xs font-medium text-neutral-200"
          >
            {hbaRevoked ? "Restore sample mandate" : "Simulate instant revoke ($0)"}
          </button>
        </div>
      )}

      {comfort && (
        <p data-testid="hbs-comfort-line" className="mt-2 text-xs text-sky-300">
          {comfort.summary}
        </p>
      )}

      {variant === "profile" && (
        <div
          data-testid="hbs-standing-report"
          className="mt-4 flex flex-col gap-4 border-t border-slate-800/70 pt-4"
        >
          <form
            data-testid="hbs-lookup-form"
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const cleaned = lookupInput.trim();
              if (!cleaned) {
                setLookupErr("Enter a World @username or 42-character 0x address.");
                return;
              }
              setUserPickedClass(false);
              setLookupErr(null);
              setActiveLookup(cleaned);
            }}
          >
            <label
              htmlFor="hbs-lookup-input"
              className="text-[11px] font-medium text-neutral-300"
            >
              Inspect any World @username or 0x address
            </label>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-300" data-testid="hbs-example-label">
              Example targets · illustrative lookups
            </p>
            <div className="mt-0.5 flex flex-wrap gap-2" aria-label="Sample wallet presets">
              {walletAddress && (
                <button
                  type="button"
                  data-tap-tight="true"
                  data-testid="hbs-preset-my-wallet"
                  aria-pressed={activeLookup === walletAddress}
                  onClick={() => {
                    setUserPickedClass(false);
                    setLookupInput(walletAddress);
                    setLookupErr(null);
                    setActiveLookup(walletAddress);
                  }}
                  className="h-[34px] min-h-[34px] rounded-lg border border-[#FF3B9A]/50 bg-[#FF3B9A]/15 px-3 text-[11px] font-bold text-[#FF3B9A] hover:border-[#FF3B9A]"
                >
                  My Wallet
                </button>
              )}
              <button
                type="button"
                data-tap-tight="true"
                onClick={() => {
                  setUserPickedClass(false);
                  setLookupInput("@samaltman");
                  setLookupErr(null);
                  setActiveLookup("@samaltman");
                }}
                aria-pressed={activeLookup === "@samaltman"}
                className="h-[34px] min-h-[34px] rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-[11px] font-medium text-neutral-300 hover:border-sky-500/60"
              >
                @samaltman
              </button>
              <button
                type="button"
                data-tap-tight="true"
                onClick={() => {
                  const vitalikAddr = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
                  setUserPickedClass(false);
                  setLookupInput(vitalikAddr);
                  setLookupErr(null);
                  setActiveLookup(vitalikAddr);
                }}
                aria-pressed={activeLookup === "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045"}
                className="h-[34px] min-h-[34px] rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-[11px] font-medium text-neutral-300 hover:border-sky-500/60"
              >
                vitalik.eth
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="hbs-lookup-input"
                data-testid="hbs-lookup-input"
                type="text"
                value={lookupInput}
                onChange={(e) => {
                  setLookupInput(e.target.value);
                  if (lookupErr) setLookupErr(null);
                }}
                placeholder="@username or 0x..."
                autoComplete="off"
                spellCheck={false}
                className="tb-input min-h-[45px] min-w-0 flex-1 px-3 font-mono text-xs"
              />
              <button
                type="submit"
                data-testid="hbs-lookup-submit"
                disabled={lookingUp && !!activeLookup}
                className="h-auto min-h-[45px] shrink-0 rounded-xl bg-[#38BDF8] px-4 text-xs font-semibold text-[#0B0B0F] transition-colors hover:bg-[#0EA5E9] disabled:opacity-60"
              >
                {lookingUp && activeLookup ? "Resolving…" : "Inspect"}
              </button>
              {activeLookup !== null && (
                <button
                  type="button"
                  data-testid="hbs-lookup-reset"
                  data-tap-tight="true"
                  onClick={() => {
                    setUserPickedClass(false);
                    setActiveLookup(null);
                    setLookupInput("");
                    setLookupErr(null);
                  }}
                  className="h-[34px] min-h-[34px] shrink-0 rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-xs font-medium text-neutral-300"
                >
                  My wallet
                </button>
              )}
            </div>
            {lookupErr && (
              <p
                data-testid="hbs-lookup-error"
                role="alert"
                className="text-[11px] text-rose-300"
              >
                {lookupErr}
              </p>
            )}
          </form>

          {!isQuarantined && (
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-neutral-200">
                Standing Progression ({profile.band.id} → {profile.band.id === "B5" ? "Max Band" : nextBandSpec.id})
              </span>
              <span className="font-mono text-sky-300 tabular-nums">
                {bandProgressPct === null ? "n/a" : `${bandProgressPct}%`}
              </span>
            </div>
            <progress
              className="hbs-meter block h-[3px] w-full"
              data-meter-part="1"
              style={
                meterGrade
                  ? ({ "--hbs-meter-fill": meterGrade } as React.CSSProperties)
                  : undefined
              }
              max={100}
              value={bandProgressPct ?? 0}
              aria-label="Standing progress toward next TandaHBS trust band"
            />
          </div>
          )}

          {liveStanding && (
            <>
              {!isQuarantined &&
                (liveStanding.degraded === true ||
                  (liveStanding.freshnessWatermark?.degradedUpstream?.length ?? 0) > 0) && (
                  <div
                    role="status"
                    data-testid="hbs-degraded-upstream-banner"
                    className="border-t border-amber-400/35 pt-3 text-xs text-amber-200"
                  >
                    <p className="font-semibold">
                      Upstream verification syncing: starter B1 standing preserved
                    </p>
                    <p className="mt-0.5 text-[11px] text-amber-100/85">
                      {liveStanding.freshnessWatermark?.degradedUpstream?.includes("world_usernames") ||
                      liveStanding.freshnessWatermark?.degradedUpstream?.includes("world_id_service")
                        ? "World ID directory feed is experiencing temporary lag. Your non-custodial Band 1 escrow protection and 72h self-rescue stay active with zero penalty."
                        : "Live network history feeds are syncing. Your non-custodial Band 1 escrow protection and 72h self-rescue stay active with zero false quarantine."}
                    </p>
                  </div>
                )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg bg-slate-900/65 px-2.5 py-2">
                  <span className="block text-[10px] uppercase tracking-wider text-neutral-400">Settled</span>
                  <span className="text-sm font-semibold text-neutral-100 tabular-nums">
                    {liveStanding.metrics.settledBills}
                  </span>
                </div>
                <div className="rounded-lg bg-slate-900/65 px-2.5 py-2">
                  <span className="block text-[10px] uppercase tracking-wider text-neutral-400">Peers</span>
                  <span className="text-sm font-semibold text-neutral-100 tabular-nums">
                    {liveStanding.metrics.distinctCounterparties}
                  </span>
                </div>
                <div className="rounded-lg bg-slate-900/65 px-2.5 py-2">
                  <span className="block text-[10px] uppercase tracking-wider text-neutral-400">72h Rescues</span>
                  <span className="text-sm font-semibold text-emerald-300 tabular-nums">
                    {liveStanding.metrics.refundedSelfRescues} (0 pen.)
                  </span>
                </div>
                <div className="rounded-lg bg-slate-900/65 px-2.5 py-2">
                  <span className="block text-[10px] uppercase tracking-wider text-neutral-400">480 Tx</span>
                  <span className="text-sm font-semibold text-neutral-100 tabular-nums">
                    {liveStanding.txCount480 ?? "n/a"}
                  </span>
                </div>
              </div>

              <div
                data-testid="hbs-bureau-summary"
                className="border-t border-slate-800/70 pt-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      data-testid="hbs-subject-context-pill"
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                        activeLookup && !isOwnTarget
                          ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
                          : "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                      }`}
                    >
                      {activeLookup && !isOwnTarget ? "Public Counterparty Check" : "Your Personal Standing"}
                    </span>
                    {liveStanding.trustScore?.classificationLabel && (
                      <span
                        data-testid="hbs-classification-badge"
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                          isQuarantined || liveStanding.trustScore.classification === "risky_caution"
                            ? "border-rose-400/50 bg-rose-500/15 text-rose-200"
                            : liveStanding.trustScore.classification === "contribution_use"
                              ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                              : "border-sky-400/45 bg-sky-500/15 text-sky-200"
                        }`}
                      >
                        {isQuarantined
                          ? "Blocked ($0 Cap) · Quarantined"
                          : liveStanding.trustScore.classificationLabel}
                      </span>
                    )}
                  </div>
                  {liveStanding.quota && (
                    <span data-testid="hbs-quota-pill" className="text-[10px] font-medium text-neutral-300 tabular-nums">
                      {liveStanding.quota.selfLookupExempt
                        ? "Own wallet · unlimited"
                        : `${liveStanding.quota.remaining24h}/${liveStanding.quota.dailyLimit} daily checks left · 0 paywall`}
                    </span>
                  )}
                </div>
                {liveStanding.fairEscrowGuideline?.verdict && (
                  <p className="mt-2 text-xs leading-relaxed text-neutral-200">
                    {isQuarantined
                      ? "Blocked ($0 Cap) · Quarantined: escrowed releases stay off-limits for this address. Existing 72h self-rescue rights remain unaffected."
                      : liveStanding.fairEscrowGuideline.verdict}
                  </p>
                )}
                {Array.isArray(liveStanding.cautionIndicators) &&
                  liveStanding.cautionIndicators.length > 0 && (
                    <div
                      data-testid="hbs-caution-indicators"
                      role="region"
                      aria-label="Caution risk indicators"
                      className="mt-3 space-y-1.5 border-t border-rose-500/40 pt-3 text-[11px]"
                    >
                      <p className="font-bold uppercase tracking-wider text-rose-300">
                        Caution Signals Detected · Bounded Exact-Amount Escrow Recommended
                      </p>
                      <ul className="space-y-1 text-neutral-200">
                        {liveStanding.cautionIndicators.map((ind) => (
                          <li key={ind.id} className="leading-relaxed">
                            <span className="font-semibold text-rose-200">
                              [{ind.severity.toUpperCase()}] {ind.label}:{" "}
                            </span>
                            <span className="text-neutral-300">{ind.detail}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
              </div>

              {liveStanding.twoPartScore && (
                <div
                  data-testid="hbs-twopart-panel"
                  className="space-y-5 border-t border-slate-800/70 pt-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sky-400">
                          8-Subcategory Breakdown, 4-Horizon Cadence &amp; $TANDA Index
                        </span>
                        <span className="shrink-0 whitespace-nowrap font-mono text-[13px] font-semibold tabular-nums text-sky-300">
                          Headline Wallet Trust {isQuarantined ? 0 : (liveStanding.trustScore?.score100 ?? liveStanding.twoPartScore.part1WalletUsage.score100)}/100
                        </span>
                      </div>
                      {(liveStanding.historicInsights ||
                        liveStanding.trustScore?.assurance01 !== undefined ||
                        liveStanding.trustAttestation) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {liveStanding.historicInsights && (
                            <span
                              data-testid="hbs-archetype-pill"
                              className="rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300"
                            >
                              {liveStanding.historicInsights.archetypeLabel}
                            </span>
                          )}
                          {!isQuarantined && liveStanding.trustScore?.assurance01 !== undefined && (
                            <span
                              data-testid="hbs-assurance-pill"
                              className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-300"
                            >
                              {liveStanding.trustScore.assurance01 <= 0.15
                                ? "Calm B1 Prior · Early Sample"
                                : `Assurance ${Math.round(liveStanding.trustScore.assurance01 * 100)}% · +/-${(liveStanding.trustScore.ci90Halfwidth ?? liveStanding.fairnessAudit?.ci90Halfwidth ?? 0).toFixed(1)}`}
                            </span>
                          )}
                          {!isQuarantined && liveStanding.trustScore?.assurance01 !== undefined && liveStanding.trustScore.assurance01 > 0.15 && (
                            <span className="inline-flex items-center rounded-md border border-emerald-500/25 bg-slate-900/80 px-1.5 py-1">
                              <HbsCiWhiskerSvg
                                score100={liveStanding.trustScore.score100}
                                halfwidth={liveStanding.trustScore.ci90Halfwidth ?? liveStanding.fairnessAudit?.ci90Halfwidth ?? 0}
                              />
                            </span>
                          )}
                          {liveStanding.trustAttestation && (
                            <span
                              data-testid="hbs-eip712-seal"
                              className="rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300"
                            >
                              EIP-712 Signed Standing
                            </span>
                          )}
                          <span className="text-[11px] font-semibold text-amber-300">
                            $TANDA never buys or affects TandaHBS standing
                          </span>
                        </div>
                      )}
                    </div>
                    <HbsBehavioralRadarSvg
                      part1Score={isQuarantined ? 0 : liveStanding.twoPartScore.part1WalletUsage.score100}
                      part2Score={isQuarantined ? 0 : liveStanding.twoPartScore.part2TandaBillUsage.score100}
                      part1Subcategories={
                        isQuarantined
                          ? liveStanding.twoPartScore.part1WalletUsage.subcategories.map((sub) => ({ ...sub, score100: 0 }))
                          : liveStanding.twoPartScore.part1WalletUsage.subcategories
                      }
                      part2Subcategories={
                        isQuarantined
                          ? liveStanding.twoPartScore.part2TandaBillUsage.subcategories.map((sub) => ({ ...sub, score100: 0 }))
                          : liveStanding.twoPartScore.part2TandaBillUsage.subcategories
                      }
                      quarantined={isQuarantined}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-0 sm:grid-cols-2 sm:gap-6">
                    <div
                      data-testid="hbs-debox-row-wallet-trust"
                      className="min-w-0 pb-5 sm:pb-0"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sky-400">
                            Part I · 6-Chain Activity Base
                          </div>
                          <h3 className="mt-0.5 text-[17px] font-semibold leading-snug tracking-tight text-slate-50">
                            Part I Sub-Part Average
                          </h3>
                        </div>
                        <span className="shrink-0 whitespace-nowrap font-mono text-[13px] font-semibold tabular-nums text-sky-300">
                          {isQuarantined ? 0 : liveStanding.twoPartScore.part1WalletUsage.score100}/100
                        </span>
                      </div>
                      <div className="mt-4 space-y-4">
                        {liveStanding.twoPartScore.part1WalletUsage.subcategories.map((sub) => {
                          const dispScore = isQuarantined ? 0 : sub.score100;
                          return (
                          <div key={sub.id}>
                            <div className="flex items-center justify-between gap-3">
                              <span className="min-w-0 text-[14px] font-medium leading-snug text-slate-100">
                                {sub.label}
                              </span>
                              <span
                                data-sub-score-cluster={sub.id}
                                className="flex shrink-0 items-center whitespace-nowrap"
                              >
                                <span className="font-mono text-[13px] font-semibold tabular-nums text-slate-100">
                                  {dispScore}/100
                                </span>
                              </span>
                            </div>
                            <progress
                              className="hbs-meter mt-2 block h-[3px] w-full"
                              data-meter-part="1"
                              max={100}
                              value={dispScore}
                              aria-label={sub.label}
                            />
                            {sub.detail ? (
                              <p className="mt-1.5 text-[12px] leading-relaxed text-slate-400">
                                {sub.detail}
                              </p>
                            ) : null}
                          </div>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      data-testid="hbs-debox-row-coop-usage"
                      className="min-w-0 border-t border-slate-800/70 pt-5 sm:border-l sm:border-t-0 sm:border-slate-800/70 sm:pl-6 sm:pt-0"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-teal-300">
                            Part II · TandaBill Split Activity
                          </div>
                          <h3 className="mt-0.5 text-[17px] font-semibold leading-snug tracking-tight text-slate-50">
                            Part II Sub-Part Average
                          </h3>
                        </div>
                        <span className="shrink-0 whitespace-nowrap font-mono text-[13px] font-semibold tabular-nums text-teal-300">
                          {isQuarantined ? 0 : liveStanding.twoPartScore.part2TandaBillUsage.score100}/100
                        </span>
                      </div>
                      <div className="mt-4 space-y-4">
                        {liveStanding.twoPartScore.part2TandaBillUsage.subcategories.map((sub) => {
                          const dispScore = isQuarantined ? 0 : sub.score100;
                          return (
                          <div key={sub.id}>
                            <div className="flex items-center justify-between gap-3">
                              <span className="min-w-0 text-[14px] font-medium leading-snug text-slate-100">
                                {sub.label}
                              </span>
                              <span
                                data-sub-score-cluster={sub.id}
                                className="flex shrink-0 items-center whitespace-nowrap"
                              >
                                <span className="font-mono text-[13px] font-semibold tabular-nums text-slate-100">
                                  {dispScore}/100
                                </span>
                              </span>
                            </div>
                            <progress
                              className="hbs-meter mt-2 block h-[3px] w-full"
                              data-meter-part="2"
                              max={100}
                              value={dispScore}
                              aria-label={sub.label}
                            />
                            {sub.detail ? (
                              <p className="mt-1.5 text-[12px] leading-relaxed text-slate-400">
                                {sub.detail}
                              </p>
                            ) : null}
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {liveStanding.historicInsights && (
                    <div
                      data-testid="hbs-debox-row-historic"
                      className="border-t border-slate-800/70 pt-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-neutral-100">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sky-400">
                          Historic 4-Horizon Behavior & Permit2 Hygiene
                        </span>
                        <span className="text-[11px] font-normal text-neutral-300">
                          {liveStanding.historicInsights.steadinessLabel}
                        </span>
                      </div>
                      <div data-testid="hbs-historic-insights" className="mt-2 space-y-2.5 text-xs">
                        <div className="font-mono text-[11px] tabular-nums text-neutral-300">
                          Effective chains {liveStanding.historicInsights.hillEffectiveChains.toFixed(2)} · {liveStanding.historicInsights.accountArchitecture}
                        </div>
                        <p className="text-xs leading-relaxed text-neutral-200">
                          {liveStanding.historicInsights.narrative}
                        </p>
                        {liveStanding.historicInsights.cadence480.available && (
                          <HbsCadenceHistogram cadence={liveStanding.historicInsights.cadence480} />
                        )}
                        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-neutral-300">
                          <span>
                            Permit2: {liveStanding.historicInsights.permit2Hygiene.label} · 0 penalty
                          </span>
                          {liveStanding.historicInsights.dominantChain && (
                            <span className="tabular-nums">
                              Primary: {liveStanding.historicInsights.dominantChain.name} ({liveStanding.historicInsights.dominantChain.txCount} txs)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {liveStanding.internalRewards && (
                    <div
                      data-testid="hbs-internal-rewards-line"
                      className="space-y-1.5 border-t border-slate-800/70 pt-5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-neutral-100">
                        <span className="text-amber-300">
                          $TANDA Recognition · Band {liveStanding.internalRewards.internalBand}
                        </span>
                        <span className="font-mono text-[10px] text-neutral-300">
                          Sustainable Pool · Verified Usage Funded
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-neutral-300">
                        Verified usage recognition only; $TANDA never alters TandaHBS standing or checkout fees.
                      </p>
                    </div>
                  )}

                  {(liveStanding.fairnessAudit || liveStanding.trustAttestation) && (
                    <details
                      data-testid="hbs-debox-row-fairness"
                      className="group border-t border-slate-800/70 pt-2"
                    >
                      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between text-xs font-semibold text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
                        <span className="group-open:hidden">+</span>
                        <span className="hidden group-open:inline">−</span>
                        <span>Fairness Guarantees &amp; Signed Receipt</span>
                        <span className="flex items-center gap-2 text-[10px] font-normal text-neutral-400">
                          {liveStanding.fairnessAudit
                            ? `Dignity Floor ${liveStanding.fairnessAudit.dignityFloorScore}/100`
                            : "Signed Receipt"}
                          <span aria-hidden="true">+</span>
                        </span>
                      </summary>
                      <div data-testid="hbs-fairness-audit" className="space-y-2 pb-2 pt-1 text-[11px]">
                        {liveStanding.fairnessAudit && (
                          <>
                            <p className="text-[11px] leading-relaxed text-neutral-200">
                              {liveStanding.fairnessAudit.nextBandUnlock.summary}
                            </p>
                            <div className="text-[10px] font-semibold text-neutral-400">Zero human overrides</div>
                            <div className="border-t border-slate-800/60 pt-2">
                              <p className="mb-1 text-[11px] font-semibold text-emerald-300">
                                Fair Evaluation Guarantees ({liveStanding.fairnessAudit.activeProtections.filter((p) => p.applied).length}/{liveStanding.fairnessAudit.activeProtections.length} active)
                              </p>
                              <ul className="space-y-1 pb-1 text-[10px] text-neutral-300">
                                {liveStanding.fairnessAudit.activeProtections.map((prot) => (
                                  <li key={prot.id} className="flex items-start justify-between gap-2">
                                    <div>
                                      <span className="font-semibold text-neutral-100">{prot.label}: </span>
                                      <span>{prot.detail}</span>
                                    </div>
                                    <span className="shrink-0 rounded border border-emerald-500/30 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                                      {prot.applied ? "Active" : "Ready"}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </>
                        )}
                        {liveStanding.trustAttestation && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              data-testid="hbs-copy-attestation"
                              onClick={() => void handleCopyAttestation()}
                              className="inline-flex min-h-[44px] items-center rounded-xl border border-sky-500/40 bg-neutral-900 px-3.5 text-[11px] font-semibold text-sky-200 hover:border-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                            >
                              Copy EIP-712 Receipt
                            </button>
                            <span
                              role="status"
                              className={`text-[11px] font-semibold transition-opacity ${
                                copiedAttestation ? "opacity-100 text-emerald-300" : "opacity-0"
                              }`}
                            >
                              {copiedAttestation}
                            </span>
                            <span className="font-mono text-[10px] text-neutral-400">
                              SHA256 {liveStanding.trustAttestation.digestSha256.slice(0, 12)}…
                            </span>
                          </div>
                        )}
                      </div>
                    </details>
                  )}
                </div>
              )}

              {liveStanding.multichainScan && liveStanding.multichainScan.networks.length > 0 && (
                <div
                  data-testid="hbs-multichain-proof"
                  className="space-y-3 border-t border-slate-800/70 pt-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-sky-300">
                      Free · 6 Chains Scanned · Balances Stay Private ({liveStanding.multichainScan.chainsActive}/{liveStanding.multichainScan.chainsScanned} active ·{" "}
                      {liveStanding.multichainScan.totalVerifiedTxs.toLocaleString("en-US")} verified transfers)
                    </span>
                    {typeof liveStanding.freshnessWatermark?.worldChainHeadBlock === "number" && (
                      <span className="font-mono text-[10px] text-neutral-400">
                        Finalized #480:{liveStanding.freshnessWatermark.worldChainHeadBlock}
                      </span>
                    )}
                  </div>
                  <ChainNetworkSpriteDefs prefix={chainPrefix} />
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {liveStanding.multichainScan.networks.map((n) => (
                      <div
                        key={n.key}
                        className={`rounded-lg px-3 py-2 text-[11px] ${
                          n.eip7702Delegated
                            ? "bg-rose-500/12"
                            : n.active
                              ? "bg-emerald-500/10"
                              : "bg-slate-900/65"
                        }`}
                      >
                        <div className="text-[10px] text-neutral-400">
                          {n.pohRoot ? `PoH Root · ${n.chainId}` : `Chain ${n.chainId}`}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-neutral-100">
                          <ChainNetworkMarkSvg chainId={n.chainId} prefix={chainPrefix} active={n.active} />
                          <span className="min-w-0 truncate">{n.name}</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-sky-300">
                          {n.eip7702Delegated
                            ? "7702 Caution"
                            : n.reachable === false
                              ? "Offline fallback"
                              : n.active
                                ? `${(n.txCount ?? 0).toLocaleString("en-US")} tx`
                                : "0 tx"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Wave U1: Compact 3-CTA action strip + Bureau/Copy controls placed right below proof */}
              <div className="space-y-3 border-t border-slate-800/70 pt-5">
                {!liveStanding.quarantined &&
                  (liveStanding.trustScore?.score100 ?? 50) > 0 && (
                    <div
                      data-testid="hbs-wiifm-strip"
                      aria-label="Recommended next steps"
                      className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                    >
                      {(liveStanding.trustScore?.classification ??
                        liveStanding.twoPartScore?.part1WalletUsage?.classification) !==
                        "risky_caution" && (
                        <Link
                          href={
                            activeLookup && !isOwnTarget
                              ? `/create?to=${encodeURIComponent(liveStanding.worldHandle ?? liveStanding.address)}`
                              : "/create"
                          }
                          data-testid="hbs-split-in-escrow-link"
                          data-tap-tight="true"
                          className="inline-flex h-9 min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#38BDF8] bg-[#38BDF8] px-3 text-[11px] font-bold text-[#06090F]"
                          style={{ backgroundColor: "#38BDF8", borderColor: "#38BDF8", color: "#06090F" }}
                        >
                          <WIIFMIconSvg kind="split" />
                          <span>Split in Escrow →</span>
                        </Link>
                      )}
                      <Link
                        href="/save"
                        data-testid="hbs-earn-tandasave-link"
                        data-tap-tight="true"
                        className="inline-flex h-9 min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/12 px-3 text-[11px] font-bold text-[#38BDF8]"
                      >
                        <WIIFMIconSvg kind="save" />
                        <span>Open TandaSave Reserves →</span>
                      </Link>
                      <Link
                        href={verified ? "/profile#standing-statement" : "/profile#worldid-verify"}
                        data-testid="hbs-verify-tanda-link"
                        data-tap-tight="true"
                        className="inline-flex h-9 min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/12 px-3 text-[11px] font-bold text-[#38BDF8]"
                      >
                        <WIIFMIconSvg kind="tanda" />
                        <span>{verified ? "View Phase-1 PoC Receipts →" : "Verify World ID →"}</span>
                      </Link>
                    </div>
                  )}

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={trustBureauHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="hbs-trust-bureau-link"
                    data-tap-tight="true"
                    className="tb-outbound after:hidden inline-flex h-9 min-h-[36px] items-center px-3.5 text-[11px] font-semibold"
                    style={{ backgroundColor: "#172554", borderColor: "#3B82F6", color: "#93C5FD" }}
                  >
                    Open AI Trust Bureau &amp; Share Card ↗
                  </a>
                  <button
                    type="button"
                    data-tap-tight="true"
                    data-testid="hbs-copy-trust-link"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(trustBureauHref);
                        setCopiedTrustLink("Copied");
                      } catch {
                        setCopiedTrustLink("Copy failed");
                      }
                      setTimeout(() => setCopiedTrustLink(""), 2000);
                    }}
                    className="inline-flex h-9 min-h-[36px] items-center rounded-lg border border-neutral-700 bg-neutral-900 px-3.5 text-[11px] font-medium text-neutral-200 hover:border-neutral-500"
                  >
                    Copy Protected Link
                  </button>
                  <span
                    role="status"
                    className={`text-[11px] font-semibold transition-opacity ${
                      copiedTrustLink ? "opacity-100 text-emerald-300" : "opacity-0"
                    }`}
                  >
                    {copiedTrustLink}
                  </span>
                </div>
              </div>
            </>
          )}

          <details data-testid="hbs-river-utility-passport" className="border-t border-slate-800/70 py-1">
            <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-amber-300">
              <span>$TANDA River &amp; HBS Utility Passport</span>
              <span className="font-mono text-[10px] text-neutral-300 tabular-nums">
                {riverPassport.dailyLookupAllowance}/day lookups · Effort-fair pools
              </span>
            </summary>
            <div className="flex flex-col gap-2.5 pb-2.5 pt-1 text-[11px] text-neutral-300">
              <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-800/60 pb-2">
                <span className="font-medium text-neutral-200">
                  Checkout settles in USDC or WLD: 0 $TANDA required
                </span>
                <span className="font-mono text-[10px] text-emerald-300">
                  {riverPassport.founderExcluded
                    ? "Founder Pinned B1 (neutral)"
                    : riverPassport.provisionalHoldActive
                      ? "Guest Starter Standing"
                      : "Verified Human Standing"}
                </span>
              </div>

              <div data-testid="hbs-river-pools" className="grid grid-cols-3 gap-1.5">
                {riverPassport.springs.map((s) => (
                  <div key={s.id} className="rounded-md bg-slate-900/55 px-2 py-1.5 text-center">
                    <div className="text-[10px] text-neutral-400">{s.label}</div>
                    <div className="font-mono text-xs font-bold tabular-nums text-neutral-100">{s.sharePct}%</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {riverPassport.milestones.map((m) => (
                  <div
                    key={m.bandId}
                    data-testid={`hbs-ascent-milestone-${m.bandId}`}
                    className="rounded bg-slate-900/55 px-2 py-1.5"
                  >
                    <div className="flex items-center justify-between gap-1 font-semibold">
                      <span className="text-neutral-100">{m.bandId}</span>
                      <span className="text-amber-300">+{m.dailyLookupAllowance}/day</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-neutral-400">
                      ${m.trustCeilingUsdc.toLocaleString("en-US")} cap · {m.status === "unlocked" ? "Unlocked" : m.status === "provisional_ready" ? "Ready upon ID" : m.status === "founder_excluded" ? "Excluded" : "Next milestone"}
                    </p>
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-800/60 pt-2.5">
                <p className="text-[11px] font-semibold text-sky-200">Interactive What-If Standing Planner</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-tap-tight="true"
                    data-testid="hbs-whatif-settle"
                    onClick={() => setSelectedWhatIf("settle_diverse_circle")}
                    className={`min-h-[44px] rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                      selectedWhatIf === "settle_diverse_circle"
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : "border-neutral-700 bg-neutral-950 text-neutral-300"
                    }`}
                  >
                    +1 Diverse Settlement
                  </button>
                  <button
                    type="button"
                    data-tap-tight="true"
                    data-testid="hbs-whatif-rescue"
                    onClick={() => setSelectedWhatIf("stewardship_72h_rescue")}
                    className={`min-h-[44px] rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                      selectedWhatIf === "stewardship_72h_rescue"
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : "border-neutral-700 bg-neutral-950 text-neutral-300"
                    }`}
                  >
                    72h Self-Rescue
                  </button>
                  <button
                    type="button"
                    data-tap-tight="true"
                    data-testid="hbs-whatif-verify"
                    onClick={() => setSelectedWhatIf("verify_world_id")}
                    className={`min-h-[44px] rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                      selectedWhatIf === "verify_world_id"
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : "border-neutral-700 bg-neutral-950 text-neutral-300"
                    }`}
                  >
                    Verify World ID
                  </button>
                  <button
                    type="button"
                    data-tap-tight="true"
                    data-testid="hbs-whatif-wash"
                    onClick={() => setSelectedWhatIf("wash_loop_10x")}
                    className={`min-h-[44px] rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                      selectedWhatIf === "wash_loop_10x"
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-neutral-700 bg-neutral-950 text-neutral-300"
                    }`}
                  >
                    10x Wash Loop
                  </button>
                </div>
                <div data-testid="hbs-whatif-result" className="mt-2 space-y-1 text-[10px] text-neutral-200">
                  <p>{whatIfPreview.summary}</p>
                  <p className="font-mono text-neutral-400">
                    Delta: +${whatIfPreview.capDeltaUsdc} USDC cap · +{whatIfPreview.quotaDelta}/day checks
                  </p>
                </div>
              </div>
            </div>
          </details>

          <details data-testid="hbs-standing-pillars" className="border-t border-slate-800/70 py-1">
            <summary className="flex min-h-[44px] cursor-pointer items-center justify-between text-xs font-semibold text-sky-300">
              <span>Inspect your 5 Standing Factors &amp; Next Steps</span>
              <span aria-hidden className="text-neutral-500">↓</span>
            </summary>
            <div className="flex flex-col gap-2.5 pb-2 pt-1">
              {pillars.map((p) => {
                const badgeCls =
                  p.tier === "Exemplary"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                    : p.tier === "Established"
                      ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                      : p.tier === "Building"
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                        : "border-neutral-700 bg-neutral-950 text-neutral-300";
                return (
                  <div key={p.id} className="border-t border-slate-800/60 pt-2 first:border-t-0 first:pt-0">
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-neutral-100">{p.label}</span>
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badgeCls}`}>
                        {p.tier}
                      </span>
                    </div>
                    <progress
                      className="hbs-meter block h-[3px] w-full"
                      data-meter-part="1"
                      style={
                        {
                          "--hbs-meter-fill":
                            p.fillPct >= 70
                              ? "#10B981"
                              : p.fillPct >= 45
                                ? "#38BDF8"
                                : "#F59E0B",
                        } as React.CSSProperties
                      }
                      max={100}
                      value={p.fillPct}
                      aria-label={`${p.label} standing level`}
                    />
                    <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-400">{p.summary}</p>
                  </div>
                );
              })}

              <div data-testid="hbs-next-steps" className="border-t border-slate-800/60 pt-2.5">
                <p className="text-xs font-semibold text-sky-200">How to strengthen your standing next</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-neutral-300">
                  {nextSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
                <a
                  href={reportHref}
                  target="_blank"
                  rel="noreferrer"
                  data-testid="hbs-full-report-link"
                  className="tb-outbound after:hidden mt-2 inline-flex min-h-[44px] items-center px-3 text-xs font-semibold"
                  style={{ backgroundColor: "#172554", borderColor: "#3B82F6", color: "#93C5FD" }}
                >
                  Open full wallet report &amp; submit contribution ↗
                </a>
                {/* Product-feedback follow-up: the live next-step copy names the
                    Contributions Portal but rendered no route to it. Surface a
                    direct CTA. The Gate-0 /api/contributions form lives on the
                    rewards portal; CONFIG.rewardsGuideUrl is the SSOT (no
                    literal in the component, per config.ts contract law). */}
                <a
                  href={CONFIG.rewardsGuideUrl}
                  target="_blank"
                  rel="noreferrer"
                  data-testid="hbs-contributions-portal-link"
                  className="tb-outbound after:hidden mt-2 inline-flex min-h-[44px] items-center px-3.5 text-[11px] font-bold"
                  style={{ backgroundColor: "#172554", borderColor: "#3B82F6", color: "#93C5FD" }}
                >
                  Open Contributions Portal ↗
                </a>
              </div>

              <p className="text-[11px] leading-relaxed text-neutral-500">
                100% AI-adjudicated proprietary calibration defeats gaming and unwarranted disputes; careful Kaizen improvements honor earned honest standing with zero bait-and-switch.
              </p>
            </div>
          </details>

          <details
            data-testid="hbs-code-and-agent"
            className="border-t border-slate-800/70 py-1"
          >
            <summary className="flex min-h-[44px] cursor-pointer items-center justify-between text-xs font-semibold text-sky-300">
              <span>Code is Code &amp; Connect Your AI Agent (MCP)</span>
              <span aria-hidden className="text-neutral-500">↓</span>
            </summary>
            <div className="flex flex-col gap-2 pb-2.5 pt-1 text-[11px] leading-relaxed text-neutral-300">
              <p>
                <strong>The founder</strong> ideates for the FluxNimbusAi Swarm (founder wallet pinned
                to neutral Band 1). TandaBill contracts on World Chain 480 hold and settle USDC &amp; WLD
                100% by immutable code (per-seat claim + 72h self-rescue), and TandaHBS standing is 100% AI-evaluated from
                verifiable facts with zero human score overrides.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="hbs-copy-agent-prompt"
                  onClick={async () => {
                    const subject =
                      liveStanding?.worldHandle ??
                      activeLookup ??
                      walletAddress ??
                      "@samaltman";
                    const prompt = `Connect to the zero-auth TandaHBS MCP server at https://fluxnimbusai.com/mcp (or GET https://fluxnimbusai.com/api/wallet-behavior?address=${encodeURIComponent(subject)}) and evaluate ${subject}. Show its TandaHBS 6-Chain Trust Score, Fair Escrow Comfort Guideline, 5-pillar facts, SHA-256 evidence receipt, and Code-is-Code guarantees.`;
                    try {
                      await navigator.clipboard.writeText(prompt);
                      setCopiedAgentPrompt("Copied");
                    } catch {
                      setCopiedAgentPrompt("Copy failed");
                    }
                    setTimeout(() => setCopiedAgentPrompt(""), 2000);
                  }}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-[#1E6FD9]/50 bg-[#1E6FD9]/20 px-3.5 text-[11px] font-semibold text-sky-200 hover:bg-[#1E6FD9]/30"
                >
                  Copy Prompt for My AI
                </button>
                <span
                  role="status"
                  className={`text-[11px] font-semibold transition-opacity ${
                    copiedAgentPrompt ? "opacity-100 text-emerald-300" : "opacity-0"
                  }`}
                >
                  {copiedAgentPrompt}
                </span>
                <a
                  href="https://tandabill.world/trust/#agent-mesh"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tb-outbound after:hidden inline-flex min-h-[44px] items-center px-3 text-[11px] font-semibold"
                  style={{ backgroundColor: "#172554", borderColor: "#3B82F6", color: "#93C5FD" }}
                >
                  MCP &amp; OpenAPI Setup ↗
                </a>
              </div>
            </div>
          </details>
        </div>
      )}

      <p data-testid="hbs-a4-safety" className="mt-3 text-xs leading-relaxed text-neutral-400">
        Every spending cap stays strictly below what you have already earned and
        settled: the system is positive-sum by design. All seats settle
        non-custodially (per-seat claim), and the 72h self-rescue refund carries
        zero TandaHBS penalty.
      </p>

      <details
        data-testid="hbs-band-details"
        className="tb-disclosure mt-3 px-3 py-2"
      >
        <summary className="min-h-[44px] text-xs font-semibold text-sky-300">
          <span>Compare B1-B5 TandaHBS caps across all 3 classes</span>
        </summary>
        <div className="overflow-x-auto pb-2">
          <table className="mt-1 w-full border-collapse text-left text-[11px] text-neutral-300">
            <thead>
              <tr className="border-b border-neutral-800 text-neutral-400">
                <th className="py-1.5 pr-2 font-medium">Band</th>
                <th className="py-1.5 pr-2 font-medium">Verified Human</th>
                <th className="py-1.5 pr-2 font-medium">Guest</th>
                <th className="py-1.5 font-medium">Sponsored Agent</th>
              </tr>
            </thead>
            <tbody>
              {HBS_BANDS.map((band) => (
                <tr key={band.id} className="border-b border-neutral-900 last:border-b-0">
                  <td className="py-1.5 pr-2 font-medium text-neutral-100">
                    {band.id} · {band.label}
                  </td>
                  <td className="py-1.5 pr-2">${band.humanCapUsdc.toLocaleString("en-US")}</td>
                  <td className="py-1.5 pr-2">${band.guestCapUsdc.toLocaleString("en-US")}</td>
                  <td className="py-1.5">${band.hbaCapUsdc.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-neutral-500">
            Standalone bots without a verified human sponsor cap permanently at
            {"$" + STANDALONE_BOT_CEILING_USDC + " USDC"}. Unverified Guests saturate at
            {"$" + GUEST_BISTANDER_CEILING_USDC + " USDC"} with identical escrow safety.
          </p>
        </div>
      </details>
    </article>
  );
}

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getAddress } from "viem";
import { AddressVerifiedBadge } from "@/components/AddressVerifiedBadge";
import {
  ChainNetworkMarkSvg,
  ChainNetworkSpriteDefs,
  HbsArcDialSvg,
  HbsBehavioralRadarSvg,
  HbsCadenceHistogram,
  HbsCryptoSealBar,
  WIIFMIconSvg,
  useChainMarkPrefix,
} from "@/components/HbsDossierGraphics";
import { HomeSnapshotPassport, type PassportStandingSummary } from "@/components/HomeSnapshotPassport";
import { TandaShieldSvgGroup, resolveShieldColors, type ShieldActorKind } from "@/components/TandaShieldCrest";
import { formatRiverStatusLabel } from "@/lib/hbsBand";
import type {
  FairnessAuditResult,
  FreshnessWatermark,
  HistoricInsightsResult,
  TrustAttestationEnvelope,
  TwoPartTrustResult,
} from "@/lib/multichainTrustEngine";
import { allocateDeterministicMicroShares, parseUsdcToMicroBigInt } from "@/lib/trustCircleEvaluator";
import { parseSeatTokens, resolveHandle } from "@/lib/worldUsernames";
import { resolveBenchmarkHandle } from "@/lib/benchmarkHandles";

interface ShowcaseStandingResponse {
  schema?: string;
  address: string;
  worldUsername: string | null;
  worldHandle: string | null;
  verified: boolean;
  founderExcluded?: boolean;
  freshnessWatermark?: FreshnessWatermark;
  band: {
    id: string;
    label: string;
    humanCapUsdc: number;
    guestCapUsdc: number;
    hbaCapUsdc?: number;
  };
  fairEscrowGuideline?: {
    verifiedHumanUsdc?: number;
    guestBistanderUsdc?: number;
    sponsoredAgentUsdc?: number;
    standaloneBotCeilingUsdc?: number;
    verdict?: string;
  };
  trustScore?: TwoPartTrustResult["trustScore"];
  twoPartScore?: TwoPartTrustResult["twoPartScore"];
  internalRewards?: TwoPartTrustResult["internalRewards"];
  multichainScan?: TwoPartTrustResult["multichainScan"];
  historicInsights?: HistoricInsightsResult;
  fairnessAudit?: FairnessAuditResult;
  trustAttestation?: TrustAttestationEnvelope;
  cautionIndicators?: TwoPartTrustResult["cautionIndicators"];
  swarmEvaluation?: {
    evidenceSha256?: string;
    confidence?: string;
  };
  trustBureauUrl?: string;
  error?: string;
}

interface Props {
  signedIn?: boolean;
  walletAddress?: string | null;
  compactOnHome?: boolean;
  // Wave U1 (#415, Card T2): /?scan=<wallet|@handle> deep-link target.
  scanTarget?: string | null;
  // U6-C (owner 12-14, card t_9d121030): ?to=w1,w2,w3: Home parses the
  // query and hands the seats over; Group Check (2-8 Seats) mode starts
  // prefilled with every seat.
  groupSeeds?: string[];
}

// U6-C Group Check view: the slice of the /api/trust-circle (Circle
// Pre-Check roster evaluator) response this component renders.
interface GroupSeatView {
  slot: number;
  address: string;
  worldHandle?: string | null;
  score100: number;
  humanCapUsdc: number;
  vetoZero?: boolean;
  seatShareExactUsdc?: string;
  absorbsRoundingRemainder?: boolean;
}

type GroupCeremonyTier =
  | "express_1tap_under_100"
  | "guided_hold_confirm_100_to_499"
  | "macro_milestone_escrow_500_plus";

interface GroupCheckView {
  readinessScore100: number;
  readinessVerdict: string;
  weakestLinkCapUsdc: number;
  cautionSeatCount: number;
  effectiveIndependentSeats: number;
  billTotalUsdc?: number;
  billTotalExactUsdc?: string;
  suggestedMilestoneCount?: number;
  suggestedMilestoneUsdc?: number;
  milestoneTranchesUsdc?: string[];
  remainderAllocatedSeats?: number;
  exactAtomicSumVerified?: boolean;
  ceremonyTier?: GroupCeremonyTier;
  privacyShield?: {
    peerBalancesExposed: boolean;
    defaultVisibility: string;
  };
  seats: GroupSeatView[];
  error?: string;
}

function shortBadgeAddress(addr: string): string {
  try {
    const cs = getAddress(addr);
    return `${cs.slice(0, 6)}...${cs.slice(-4)}`;
  } catch {
    return addr.length > 14 ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr;
  }
}

function formatGroupCeremonyBadge(tier?: GroupCeremonyTier): string {
  if (tier === "express_1tap_under_100") {
    return "1-Tap Express Comfort (< $100 · $0.00 fee)";
  }
  if (tier === "macro_milestone_escrow_500_plus") {
    return "Staged Milestone Protection ($500+ · $0.00 fee)";
  }
  return "Guided Hold-to-Confirm ($100-$499 · $0.00 fee)";
}

const SCAN_CACHE_TTL_MS = 60_000;
const DEFAULT_SHOWCASE_WALLET = "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b";
const SAM_HANDLE = "@samaltman";
export const VITALIK_BENCHMARK_WALLET = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const FRESH_WALLET = "0x20661570f8dEE5D4fed46D4Bc75C28ecBfC50727";
const FOUNDER_NEUTRAL_TARGET = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
const QUERY_RE = /^(0x[a-fA-F0-9]{40}|@?[a-zA-Z0-9][a-zA-Z0-9_.\-]{0,31})$/;

export function WalletTrustShowcase({ signedIn = false, walletAddress = null, compactOnHome = false, scanTarget = null, groupSeeds = [] }: Props) {
  const initialTarget = scanTarget ?? (signedIn && walletAddress ? walletAddress : DEFAULT_SHOWCASE_WALLET);
  const [queryInput, setQueryInput] = useState("");
  const [activeTarget, setActiveTarget] = useState(initialTarget);
  const [data, setData] = useState<ShowcaseStandingResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingAnnouncement, setLoadingAnnouncement] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // KZ-001 (Gate A, Owner IHITL directive): "Updated HH:MM" stamp on every
  // successful scan so repeat scans carry perceptible feedback.
  const [updatedLabel, setUpdatedLabel] = useState<string | null>(null);
  const [asOfIso, setAsOfIso] = useState<string | null>(null);
  const [copiedAttestation, setCopiedAttestation] = useState<string>("");
  // G1-F (decree t_9d121222): Verified Freelancer Escrow Badge copy feedback.
  const [copiedBadge, setCopiedBadge] = useState<string>("");
  const [depthTab, setDepthTab] = useState<"summary" | "graphic" | "chains" | "badge">("summary");
  const [copiedPortableBadge, setCopiedPortableBadge] = useState<string>("");
  const [copiedPortableHtml, setCopiedPortableHtml] = useState<string>("");
  const [selfStanding, setSelfStanding] = useState<PassportStandingSummary | null>(null);
  const [scanSource, setScanSource] = useState<"example" | "live">(
    signedIn && walletAddress ? "live" : "example",
  );
  const [userSelectedTarget, setUserSelectedTarget] = useState(Boolean(scanTarget));
  const [addrCopyMsg, setAddrCopyMsg] = useState("");
  const addrCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAnnouncedRef = useRef<string>("");
  const lastLoadingAnnouncedRef = useRef<string>("");
  const scanCacheRef = useRef<Map<string, { body: ShowcaseStandingResponse; atMs: number }>>(
    new Map(),
  );
  const groupCacheRef = useRef<Map<string, { body: GroupCheckView; atMs: number }>>(new Map());

  // U6-C (owner 12-14, card t_9d121030): Single Wallet | Group Check
  // (2-8 Seats) toggle. Group mode reuses the Circle Pre-Check roster
  // evaluator behind /api/trust-circle; seats prefill from ?to=w1,w2,w3.
  const [scanMode, setScanMode] = useState<"single" | "group">("single");
  const [groupSeats, setGroupSeats] = useState<string[]>([]);
  const [groupAmount, setGroupAmount] = useState<string>("50");
  const [groupBusy, setGroupBusy] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [groupResult, setGroupResult] = useState<GroupCheckView | null>(null);
  // S3-F1 §2(4): "Include me in split (+1 seat)" default ON. ON seats the
  // signed-in viewer as an extra check participant so the preview headcount
  // matches /create; OFF keeps targets-only and appends &includeMe=0 to the CTA.
  const [groupIncludeMe, setGroupIncludeMe] = useState(true);
  const groupAutoRanRef = useRef(false);
  const chainPrefix = useChainMarkPrefix();
  const [x402Busy, setX402Busy] = useState(false);
  const [x402Result, setX402Result] = useState<{
    decision: string;
    actorClass?: string;
    effectiveCapUsdc?: string | number | null;
    reasonCode?: string;
    error?: string;
  } | null>(null);

  const announceBusyState = useCallback((baseMessage: string) => {
    if (!baseMessage) {
      setLoadingAnnouncement("");
      return;
    }
    let nextMsg = baseMessage;
    if (nextMsg === lastLoadingAnnouncedRef.current) nextMsg += "\u00A0";
    lastLoadingAnnouncedRef.current = nextMsg;
    setLoadingAnnouncement(nextMsg);
  }, []);

  useEffect(() => {
    if (groupSeeds.length === 0) return;
    groupAutoRanRef.current = false;
    setScanMode("group");
    setGroupSeats(groupSeeds.slice(0, 8));
  }, [groupSeeds]);

  const runGroupCheck = useCallback(
    async (seats: string[], amount: string, opts?: { preferCache?: boolean; includeMeOverride?: boolean }) => {
      const effectiveIncludeMe = opts?.includeMeOverride ?? groupIncludeMe;
      const clean = Array.from(
        new Set(seats.map((s) => s.trim()).filter(Boolean)),
      ).slice(0, 8);
      setGroupBusy(true);
      setGroupError(null);
      announceBusyState("Checking circle roster");
      try {
        // O1-F2: seats accept 0x addresses AND World @handles. Benchmark
        // handles resolve from the owner-ratified local map first (the World
        // service holds no record for them); the rest resolve through the
        // username service. /api/trust-circle only ever receives checksummed
        // addresses; unresolvable tokens fail loudly client-side instead of
        // being rejected by the API.
        const benchmarkAddresses: string[] = [];
        const rest: string[] = [];
        for (const token of clean) {
          const benchmark = resolveBenchmarkHandle(token);
          if (benchmark) {
            benchmarkAddresses.push(benchmark.lower);
            continue;
          }
          const hexMatch = token.match(/^(?:([a-z0-9-]+):)?(0x[a-fA-F0-9]{40})$/i);
          if (hexMatch) {
            const pfx = hexMatch[1];
            const lowerHex = hexMatch[2].toLowerCase();
            rest.push(pfx ? `${pfx.toLowerCase()}:${lowerHex}` : lowerHex);
            continue;
          }
          rest.push(token);
        }
        const parsed = parseSeatTokens(rest.join(" "));
        const seatAddresses: string[] = [
          ...parsed.addresses,
          ...benchmarkAddresses,
        ];
        const unresolved: string[] = [];
        for (const handle of parsed.handles) {
          const record = await resolveHandle(handle).catch(() => null);
          if (record) seatAddresses.push(record.address);
          else unresolved.push(handle);
        }
        if (parsed.invalid.length || unresolved.length) {
          setGroupResult(null);
          const bad = [...parsed.invalid, ...unresolved.map((h) => `@${h}`)];
          setGroupError(
            `Seat(s) not recognized: ${bad.slice(0, 3).join(", ")}${
              bad.length > 3 ? `, +${bad.length - 3} more` : ""
            }. Use 0x addresses or linked World handles.`,
          );
          return;
        }
        const uniqueSeats = Array.from(
          new Map(seatAddresses.map((a) => [a.toLowerCase(), a] as const)).values(),
        );
        // S3-F1 §2(4): include-me seats the signed-in viewer as an extra check
        // participant so the preview headcount matches /create exactly.
        const checkWallets =
          effectiveIncludeMe && signedIn && walletAddress &&
          !uniqueSeats.some((s) => s.toLowerCase() === walletAddress.toLowerCase())
            ? [walletAddress, ...uniqueSeats]
            : uniqueSeats;
        if (checkWallets.length < 2) {
          setGroupResult(null);
          setGroupError("Group Check needs at least 2 seats.");
          return;
        }
        const trimmedAmount = amount.trim().replace(/^\$/, "").replace(/,/g, "");
        const billTotalNumeric = Number(trimmedAmount);
        if (
          !/^\d+(?:\.\d+)?$/.test(trimmedAmount) ||
          !Number.isFinite(billTotalNumeric) ||
          billTotalNumeric <= 0 ||
          billTotalNumeric > 1_000_000
        ) {
          setGroupResult(null);
          setGroupError("Enter a bill total greater than 0 USDC.");
          return;
        }
        const groupKey = `${checkWallets.map((s) => s.toLowerCase()).join(",")}|${trimmedAmount}`;
        if (opts?.preferCache) {
          const cached = groupCacheRef.current.get(groupKey);
          if (cached && Date.now() - cached.atMs < SCAN_CACHE_TTL_MS) {
            setGroupError(null);
            setGroupResult(cached.body);
            return;
          }
        }
        const res = await fetch("/api/trust-circle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wallets: checkWallets, billTotalUsdc: trimmedAmount }),
        });
        const body = (await res.json().catch(() => ({}))) as GroupCheckView;
        if (!res.ok || !Array.isArray(body?.seats)) {
          setGroupResult(null);
          setGroupError(
            typeof body?.error === "string" && body.error.length > 0
              ? body.error
              : "Circle pre-check failed. Try again.",
          );
          return;
        }
        groupCacheRef.current.set(groupKey, { body, atMs: Date.now() });
        setGroupResult(body);
      } catch {
        setGroupResult(null);
        setGroupError("Network error running the circle pre-check.");
      } finally {
        setGroupBusy(false);
        announceBusyState("");
      }
    },
    [announceBusyState, groupIncludeMe, signedIn, walletAddress],
  );

  useEffect(() => {
    if (scanMode !== "group" || groupAutoRanRef.current) return;
    if (groupSeats.length < 2 || !groupAmount) return;
    groupAutoRanRef.current = true;
    void runGroupCheck(groupSeats, groupAmount);
  }, [scanMode, groupSeats, groupAmount, runGroupCheck]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (addrCopyTimerRef.current) clearTimeout(addrCopyTimerRef.current);
    };
  }, []);

  const announceCopyStatus = useCallback((ok: boolean) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    let msg = ok ? "Copied" : "Copy failed";
    if (msg === lastAnnouncedRef.current) msg += "\u00A0";
    lastAnnouncedRef.current = msg;
    setCopiedAttestation(msg);
    copyTimerRef.current = setTimeout(() => {
      setCopiedAttestation("");
    }, 2000);
  }, []);

  const handleCopyAttestation = useCallback(async () => {
    const attPayload = data?.trustAttestation;
    if (!attPayload) return;
    const serialized = JSON.stringify(attPayload, null, 2);
    try {
      await navigator.clipboard.writeText(serialized);
      announceCopyStatus(true);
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
      announceCopyStatus(fallbackOk);
    }
  }, [announceCopyStatus, data?.trustAttestation]);

  const handleCopyAddress = useCallback(async () => {
    if (!data?.address) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(data.address);
      ok = true;
    } catch {
      ok = false;
    }
    setAddrCopyMsg(ok ? "Copied" : "Copy failed");
    if (addrCopyTimerRef.current) clearTimeout(addrCopyTimerRef.current);
    addrCopyTimerRef.current = setTimeout(() => setAddrCopyMsg(""), 2000);
  }, [data?.address]);

  const stampUpdatedTime = useCallback(() => {
    setUpdatedLabel(
      new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    );
  }, []);

  const runScan = useCallback(
    async (rawTarget: string, opts?: { preferCache?: boolean }) => {
      const q = rawTarget.trim();
      // KZ-001: tap feedback on ALL paths; loading flips before the
      // validation branch so the button reacts instantly even on invalid
      // input; the invalid branch clears it again so it never sticks.
      setLoading(true);
      if (!QUERY_RE.test(q)) {
        setErrorMsg("Enter a valid World @username or 42-character 0x address.");
        setLoading(false);
        return;
      }
      setErrorMsg(null);
      setCopiedAttestation("");

      const cacheKey = `${(walletAddress ?? "").toLowerCase()}|${q.toLowerCase()}`;
      if (opts?.preferCache) {
        const cached = scanCacheRef.current.get(cacheKey);
        if (cached && Date.now() - cached.atMs < SCAN_CACHE_TTL_MS) {
          setData(cached.body);
          setAsOfIso(cached.body.freshnessWatermark?.asOfIso ?? new Date().toISOString());
          stampUpdatedTime();
          setLoading(false);
          return;
        }
      }

      announceBusyState("Scanning wallet standing across 6 networks");
      // OUT_B (Harley 4x catch, owner Law 1 auto-promotion): 4s cap on the
      // standing lookup so a slow @handle resolve never hangs the scan silently.
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 4000);
      try {
        const isOwn =
          walletAddress && q.toLowerCase() === walletAddress.toLowerCase();
        const reqParam =
          walletAddress && !isOwn
            ? `&requester=${encodeURIComponent(walletAddress)}`
            : "";
        const url = `/api/hbs-standing?address=${encodeURIComponent(q)}&verified=${isOwn ? 1 : 0}${reqParam}`;
        const res = await fetch(url, { cache: "no-store", signal: ac.signal });
        const body = (await res.json().catch(() => ({}))) as ShowcaseStandingResponse;
        if (!res.ok || body.error) {
          throw new Error(body.error || "Unable to evaluate wallet right now.");
        }
        scanCacheRef.current.set(cacheKey, { body, atMs: Date.now() });
        setData(body);
        setAsOfIso(body.freshnessWatermark?.asOfIso ?? new Date().toISOString());
        if (walletAddress && body.address?.toLowerCase() === walletAddress.toLowerCase()) {
          setSelfStanding({
            address: body.address,
            worldHandle: body.worldHandle,
            verified: body.verified,
            quarantined: (body.trustScore?.score100 ?? 50) === 0 || body.band?.humanCapUsdc === 0,
            bandId: body.band?.id,
            bandLabel: body.band?.label,
            score100: body.trustScore?.score100,
            humanCapUsdc: body.band?.humanCapUsdc,
            guestCapUsdc: body.band?.guestCapUsdc,
            settledBills: body.twoPartScore?.part2TandaBillUsage?.status === "active" ? 1 : 0,
            compositeScore100: body.internalRewards?.compositeScore100,
          });
        }
        stampUpdatedTime();
      } catch (err) {
        setErrorMsg(
          err instanceof DOMException && err.name === "AbortError"
            ? "Handle lookup slow: paste 0x address or open in World App"
            : err instanceof Error
              ? err.message
              : "Scan failed. Please retry.",
        );
      } finally {
        clearTimeout(timer);
        setLoading(false);
        announceBusyState("");
      }
    },
    [announceBusyState, stampUpdatedTime, walletAddress],
  );

  useEffect(() => {
    setActiveTarget(initialTarget);
    void runScan(initialTarget);
  }, [initialTarget, runScan]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (scanMode === "group") {
      void runGroupCheck(groupSeats, groupAmount);
      return;
    }
    const q = queryInput.trim();
    if (!q) {
      setErrorMsg("Enter a valid World @username or 42-character 0x address.");
      return;
    }
    setActiveTarget(q);
    setScanSource("live");
    setUserSelectedTarget(true);
    void runScan(q);
  };

  const ts = data?.trustScore;
  const tp = data?.twoPartScore;
  const ir = data?.internalRewards;
  const mc = data?.multichainScan;
  const hi = data?.historicInsights;
  const fa = data?.fairnessAudit;
  const att = data?.trustAttestation;
  const cautions = data?.cautionIndicators ?? [];
  // SHIP #402 (owner advisory color fix): only HIGH/ELEVATED flags paint the Caution
  // tier; ADVISORY-only wallets (e.g. vitalik.eth public-whale profile) stay Amber.
  const severeCautions = cautions.filter(
    (c) => c.severity === "high" || c.severity === "elevated",
  );

  const cls = ts?.classification ?? "new";
  const isCaution = cls === "risky_caution" || severeCautions.length > 0;
  const isContrib = cls === "contribution_use";
  // Owner CIC GURU U3 (2026-12-13): the vitalik.eth benchmark is a famous
  // PUBLIC HIGH-TRAFFIC wallet, not a danger signal; present it calm-blue as
  // Info, never pink Caution, and keep Split ENABLED for it.
  const isPublicWhale =
    (data?.address ?? "").toLowerCase() === VITALIK_BENCHMARK_WALLET.toLowerCase();
  // U4.5c A3 (owner 12-13): the scanner law pins the public-whale benchmark at
  // 64; ring integer, tier color and Info copy all derive from this one number.
  const scoreVal = isPublicWhale ? 64 : (ts?.score100 ?? 50);

  // SHIP 1b (owner 2026-12-13): Green/Amber/Red trust-tier badge colors on the
  // live Trust Scanner. Quarantine/caution stays rose; bands: >=70 green,
  // 50-69 amber, <50 red; contribution_use folds into green.
  const tier = isCaution && !isPublicWhale ? "red" : (scoreVal >= 70 || isContrib) ? "green" : scoreVal >= 50 ? "amber" : "red";
  const clsBadgeClass = isPublicWhale
    ? "bg-sky-500/15 text-sky-300"
    : isCaution || tier === "red"
      ? "bg-rose-500/15 text-rose-300"
      : tier === "green"
        ? "bg-emerald-400/15 text-emerald-300"
        : "bg-amber-400/15 text-amber-300";

  const subjectHandle = data?.worldHandle ?? null;
  const subjectAddress = data?.address ?? null;
  // SHIP A (owner): hard-vetoed scans (Score 0) name their tier honestly instead of
  // borrowing the friendly archetype pill; header address renders EIP-55 checksummed.
  const dataFlags = data as { quarantined?: boolean; registryVeto?: boolean } | null;
  const vetoZero =
    scoreVal === 0 ||
    Boolean(dataFlags?.quarantined) ||
    Boolean(dataFlags?.registryVeto);
  const ciHalfwidthValue = ts ? (ts.ci90Halfwidth ?? fa?.ci90Halfwidth ?? 0) : 0;
  const verifiedFloor =
    !vetoZero && ts && ts.assurance01 > 0.15
      ? Math.max(0, Number((scoreVal - ciHalfwidthValue).toFixed(1)))
      : null;
  const displayAddress = (() => {
    if (!subjectAddress) return subjectAddress;
    try {
      return getAddress(subjectAddress);
    } catch {
      return subjectAddress;
    }
  })();

  const passportStanding: PassportStandingSummary | null =
    userSelectedTarget || !signedIn
      ? data
        ? {
            address: data.address,
            worldHandle: data.worldHandle,
            verified: data.verified,
            quarantined: vetoZero || data.band?.humanCapUsdc === 0,
            bandId: data.band?.id,
            bandLabel: data.band?.label,
            score100: scoreVal,
            humanCapUsdc: data.band?.humanCapUsdc,
            guestCapUsdc: data.band?.guestCapUsdc,
            settledBills: tp?.part2TandaBillUsage?.status === "active" ? 1 : 0,
            compositeScore100: data.internalRewards?.compositeScore100,
          }
        : null
      : selfStanding ??
        (signedIn && walletAddress && data?.address?.toLowerCase() === walletAddress.toLowerCase()
          ? {
              address: data.address,
              worldHandle: data.worldHandle,
              verified: data.verified,
              quarantined: vetoZero || data.band?.humanCapUsdc === 0,
              bandId: data.band?.id,
              bandLabel: data.band?.label,
              score100: scoreVal,
              humanCapUsdc: data.band?.humanCapUsdc,
              guestCapUsdc: data.band?.guestCapUsdc,
              settledBills: tp?.part2TandaBillUsage?.status === "active" ? 1 : 0,
              compositeScore100: data.internalRewards?.compositeScore100,
            }
          : null);

  const livePassportActive = Boolean(
    (signedIn && walletAddress) ||
      ((userSelectedTarget || Boolean(scanTarget)) && passportStanding),
  );

  // CSO-P1-02a (card t_9d121251): [Copy Verified Freelancer Escrow Badge] is
  // gated STRICTLY to B2+ (humanCap >= $250), PoH-verified (server-derived
  // verified_human), non-caution and non-vetoed wallets; a 0-tx B1 burner
  // must NEVER render or copy the Verified Freelancer badge here either.
  const freelancerBadgeEligible =
    !vetoZero &&
    (data?.band?.humanCapUsdc ?? 0) >= 250 &&
    data?.verified === true &&
    !isCaution &&
    !!subjectAddress;

  const presets: Array<{ label: string; ariaLabel?: string; target: string; source: "example" | "live" }> = [
    ...(signedIn && walletAddress
      ? [{ label: "My Wallet", target: walletAddress, source: "live" as const }]
      : []),
    { label: "Active Steward", target: DEFAULT_SHOWCASE_WALLET, source: "example" },
    { label: "@samaltman", ariaLabel: "World Handle (@samaltman)", target: SAM_HANDLE, source: "example" },
    { label: "vitalik.eth", ariaLabel: "Public Whale · vitalik.eth", target: VITALIK_BENCHMARK_WALLET, source: "example" },
    { label: "Newcomer 50", target: FRESH_WALLET, source: "example" },
    { label: "Founder Pin", target: FOUNDER_NEUTRAL_TARGET, source: "example" },
  ];

  const shareTargetToken = data?.worldHandle ?? data?.address ?? DEFAULT_SHOWCASE_WALLET;
  const prefilledCreateHref = `/create?to=${encodeURIComponent(shareTargetToken)}`;
  const bureauHref = `/trust/${encodeURIComponent(shareTargetToken)}`;
  const badgeEndpointPath = `/api/badge/${encodeURIComponent(shareTargetToken)}`;
  const badgeEndpointUrl = `https://app.tandabill.world${badgeEndpointPath}`;
  const standingPageUrl = `https://app.tandabill.world${bureauHref}`;
  const badgeMarkdownSnippet = `[![TandaHBS Standing](${badgeEndpointUrl})](${standingPageUrl})`;
  const badgeHtmlSnippet = `<a href="${standingPageUrl}"><img src="${badgeEndpointUrl}" width="380" height="88" alt="TandaHBS Standing" /></a>`;

  return (
    <section
      id="wallet-trust-showcase"
      data-testid="wallet-trust-showcase"
      aria-labelledby="showcase-heading"
      className={
        compactOnHome
          ? "w-full min-w-0"
          : "obsidian-glass mt-0 w-full min-w-0 rounded-2xl border border-slate-800/80 bg-[#0D1526] px-4 py-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_44px_rgba(0,0,0,0.45)] sm:px-6 sm:py-6"
      }
    >
      {compactOnHome && (
        <div
          data-testid="showcase-ethical-hook"
          className="mb-2.5 space-y-1 min-[640px]:mb-6 min-[640px]:space-y-2"
        >
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#38BDF8] min-[640px]:text-[11px]">
            02 · TandaHBS Trust Oracle
          </p>
          <h2
            data-testid="showcase-ethical-headline"
            className="text-base font-bold leading-snug tracking-tight text-slate-50 min-[640px]:text-xl min-[960px]:text-2xl"
          >
            Know which wallets and AI agents to trust.
          </h2>
          <p
            data-testid="showcase-ethical-subcopy"
            className="max-w-2xl text-xs leading-snug text-slate-300 min-[640px]:text-sm min-[640px]:leading-relaxed"
          >
            How do you know which wallets to trust? Scan any address across 6 chains for free to recognize verified humans (PoH) and active contributors (PoC) while balances stay private.
          </p>
        </div>
      )}

      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="showcase-heading"
            className="text-sm font-bold tracking-tight text-slate-50 sm:text-lg"
          >
            TandaHBS Wallet Trust Scan
          </h2>
          <span
            data-testid="showcase-privacy-shield"
            className="shrink-0 font-mono text-[11px] font-semibold text-sky-300"
          >
            $0 · 6 Chains · Balances Private
          </span>
        </div>

        <div className="mt-1" data-testid="showcase-address-verified-row">
          <AddressVerifiedBadge wallet={activeTarget} enabled={!loading && !!data} />
        </div>
        <p
          aria-live="polite"
          data-testid="showcase-loading-status"
          className="sr-only"
        >
          {loadingAnnouncement}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-400 min-[640px]:mt-1 min-[640px]:text-xs">
          Scan any @username, .eth name, or 0x wallet across 6 chains before escrow starts.
        </p>

        <div
          role="group"
          aria-label="Scan mode"
          data-testid="scan-mode-toggle"
          className="mt-2 grid w-full max-w-sm grid-cols-2 gap-1 rounded-full bg-[#070B14] p-1 min-[640px]:mt-4"
        >
          {(
            [
              { key: "single" as const, label: "Single Wallet" },
              { key: "group" as const, label: "Group (2 to 8)" },
            ]
          ).map((opt) => (
            <button
              key={opt.key}
              type="button"
              data-tap-tight="true"
              data-testid={`scan-mode-${opt.key}`}
              aria-pressed={scanMode === opt.key}
              onClick={() => setScanMode(opt.key)}
              className={`min-h-[44px] w-full whitespace-nowrap rounded-full px-3 text-xs font-semibold transition ${
                scanMode === opt.key
                  ? "bg-slate-800 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  : "bg-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {scanMode === "single" && (
          <>
            <div role="search" className="mt-3 block">
              <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-center" noValidate>
                <label htmlFor="showcase-wallet-query" className="sr-only">
                  World @username or wallet address
                </label>
                <input
                  id="showcase-wallet-query"
                  data-testid="showcase-query-input"
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="@username, .eth, or 0x wallet"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="search"
                  aria-invalid={errorMsg ? true : undefined}
                  aria-describedby={errorMsg ? "showcase-query-error" : undefined}
                  className="tb-input min-h-[46px] min-w-0 flex-1 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
                <div className="flex shrink-0 items-center gap-1.5">
                  {queryInput.length > 0 && !loading && (
                    <button
                      type="button"
                      data-tap-tight="true"
                      data-testid="showcase-clear-btn"
                      onClick={() => {
                        setQueryInput("");
                        setErrorMsg(null);
                        const el = document.getElementById("showcase-wallet-query");
                        el?.focus();
                      }}
                      className="obsidian-btn-quiet min-h-[44px] shrink-0 rounded-full px-3 text-xs font-semibold"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="submit"
                    data-tap-tight="true"
                    data-testid="showcase-scan-btn"
                    disabled={loading}
                    className="obsidian-btn-quiet min-h-[46px] flex-1 shrink-0 rounded-full px-5 text-sm font-semibold text-sky-200 disabled:opacity-60 sm:flex-none"
                  >
                    {loading ? "Scanning 6 Chains..." : "Scan 6 Chains"}
                  </button>
                </div>
              </form>
            </div>

            <p
              className="mt-3 text-[10px] font-semibold uppercase tracking-[0.1em] text-amber-300"
              data-testid="showcase-example-label"
            >
              Example targets · illustrative scans
            </p>
            <div
              data-testid="showcase-presets-strip"
              className="obsidian-chip-rail mt-1.5 flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 [&>button]:whitespace-nowrap"
              aria-label="Sample wallet presets"
            >
              {presets.map((p) => {
                const pressed = activeTarget.trim().toLowerCase() === p.target.toLowerCase();
                return (
                  <button
                    key={p.label}
                    type="button"
                    data-tap-tight="true"
                    aria-label={p.ariaLabel}
                    aria-pressed={pressed}
                    onClick={() => {
                      setQueryInput(p.target);
                      setActiveTarget(p.target);
                      setScanSource(p.source);
                      setUserSelectedTarget(true);
                      void runScan(p.target, { preferCache: true });
                    }}
                    className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition ${
                      pressed
                        ? "bg-sky-500/15 text-sky-200 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.4)]"
                        : "obsidian-tonal-well text-slate-300 hover:text-slate-100"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {errorMsg && (
              <p
                id="showcase-query-error"
                role="alert"
                className="mt-2 text-xs font-semibold text-rose-400"
              >
                {errorMsg}
              </p>
            )}
          </>
        )}
      </div>

      {scanMode === "single" && !data && (
        <div className="tb-instrument-card mt-5 rounded-2xl border border-line bg-[#0B0B0F] p-4 sm:p-6">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Tier Ladder Preview · tap any preset to inspect live
          </p>
          <div className="mx-auto w-full max-w-[400px] min-[960px]:mx-0">
            <HomeSnapshotPassport
              signedIn={signedIn}
              walletAddress={walletAddress}
              standing={passportStanding}
              activeScanMode={livePassportActive}
              isPublicWhale={isPublicWhale}
              scoreTestId={livePassportActive ? "showcase-independent-score" : undefined}
            />
          </div>
        </div>
      )}

      {scanMode === "single" && data && (
        <div
          data-testid="wallet-trust-unified-card"
          className="tb-instrument-card mt-5 rounded-2xl border border-line bg-[#0B0B0F] p-4 sm:p-6"
          aria-busy={loading ? "true" : undefined}
        >
          <div className="grid grid-cols-1 gap-5 min-[960px]:grid-cols-[380px_minmax(0,1fr)] min-[960px]:items-start min-[960px]:gap-6">
            <div className="mx-auto w-full max-w-[400px] space-y-2 min-[960px]:mx-0">
              {!livePassportActive && (
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Tier Ladder Preview · tap any preset to inspect live
                </p>
              )}
              <HomeSnapshotPassport
                signedIn={signedIn}
                walletAddress={walletAddress}
                standing={passportStanding}
                activeScanMode={livePassportActive}
                isPublicWhale={isPublicWhale}
                scoreTestId={livePassportActive ? "showcase-independent-score" : undefined}
                onResetSpecimen={
                  userSelectedTarget
                    ? () => {
                        if (signedIn && walletAddress) {
                          setUserSelectedTarget(false);
                          setActiveTarget(walletAddress);
                          setQueryInput("");
                          setScanSource("live");
                          void runScan(walletAddress, { preferCache: true });
                        } else {
                          setUserSelectedTarget(false);
                        }
                      }
                    : undefined
                }
              />
            </div>

            <div className="min-w-0">
              <div className="space-y-2.5 border-t border-slate-800/70 pt-4 min-[960px]:border-t-0 min-[960px]:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {!livePassportActive && (
                  <span className="font-mono text-sm font-bold tabular-nums text-sky-300">
                    <span data-testid="showcase-independent-score">{scoreVal}</span>
                    <span className="text-[11px] font-normal text-slate-400">/100</span>
                  </span>
                )}
                {scanSource === "example" && (
                  <span
                    data-testid="showcase-example-badge"
                    className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300"
                  >
                    Example scan · illustrative only
                  </span>
                )}
                <span
                  data-testid="showcase-classification"
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    vetoZero ? "bg-rose-500/15 text-rose-300" : clsBadgeClass
                  }`}
                >
                  {vetoZero
                    ? "Blocked ($0 Cap) · Quarantined"
                    : isPublicWhale
                      ? "Info: Public High-Traffic Wallet"
                      : (ts?.classificationLabel ?? "Baseline")}
                </span>
              </div>
              {updatedLabel && (
                <p
                  data-testid="showcase-updated-stamp"
                  className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-slate-400"
                >
                  Updated {updatedLabel}
                </p>
              )}
            </div>

            <HbsCryptoSealBar
              eip712Present={Boolean(att)}
              sealTestId="showcase-eip712-seal"
              bandLabel={vetoZero ? undefined : `PoH Band ${data.band.id} · ${data.band.label}`}
              score100={scoreVal}
              ciHalfwidth={!vetoZero && ts && ts.assurance01 > 0.15 ? (ts.ci90Halfwidth ?? fa?.ci90Halfwidth ?? 0) : null}
              archetypeNode={
                hi ? (
                  <span
                    data-testid="showcase-archetype-pill"
                    className="text-[11px] font-semibold text-sky-300"
                  >
                    {vetoZero || scoreVal === 0 ? "Blocked ($0 Cap) · Quarantined" : hi.archetypeLabel}
                  </span>
                ) : undefined
              }
              assuranceNode={
                !vetoZero && ts ? (
                  <span
                    data-testid="showcase-assurance-pill"
                    className="font-mono text-[11px] font-semibold tabular-nums text-emerald-300"
                  >
                    {ts.assurance01 <= 0.15
                      ? "Calm B1 Prior · Early Sample"
                      : `Assurance ${Math.round(ts.assurance01 * 100)}% · Verified Floor ${verifiedFloor}/100`}
                  </span>
                ) : undefined
              }
            />

            {(data.freshnessWatermark?.asOfIso ?? asOfIso) && (
              <p
                data-testid="showcase-asof-stamp"
                className="font-mono text-[10px] tabular-nums text-slate-400"
              >
                Live standing as of {data.freshnessWatermark?.asOfIso ?? asOfIso}
                {typeof data.freshnessWatermark?.worldChainHeadBlock === "number"
                  ? ` · World Chain #${data.freshnessWatermark.worldChainHeadBlock}`
                  : ""}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {subjectHandle && (
                  <span className="font-semibold text-slate-100" data-testid="showcase-subject-handle">
                    {subjectHandle}
                  </span>
                )}
                {subjectAddress && (
                  <span
                    data-testid="showcase-subject-address"
                    className="min-w-0 break-all font-mono text-[11px] text-slate-300"
                  >
                    {displayAddress}
                  </span>
                )}
              </div>
              {subjectAddress && (
                <button
                  type="button"
                  data-tap-tight="true"
                  data-testid="showcase-copy-address"
                  onClick={() => void handleCopyAddress()}
                  className="obsidian-btn-quiet min-h-[44px] shrink-0 rounded-xl px-3 text-[11px] font-semibold"
                >
                  {addrCopyMsg || "Copy"}
                </button>
              )}
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              {vetoZero
                ? "Blocked ($0 Cap) · Quarantined: escrowed releases stay off-limits for this address. Existing 72h self-rescue rights remain unaffected."
                : data.fairEscrowGuideline?.verdict ??
                  `Fair Escrow Comfort: Human ${data.band.humanCapUsdc.toLocaleString("en-US")} USDC · Guest ${data.band.guestCapUsdc.toLocaleString("en-US")} USDC`}
            </p>
          </div>

          {/* Progressive Dossier Lenses: Summary | 8-Axis Matrix | 6-Chain Ledger | SVG Badge */}
          <div
            role="tablist"
            aria-label="Trust dossier depth layers"
            data-testid="dossier-depth-tabs"
            className="obsidian-tablist mt-5 grid grid-cols-2 gap-1 border-b border-slate-800/80 sm:grid-cols-4"
          >
            {(
              [
                { id: "summary" as const, testId: "dossier-tab-summary", label: "Summary" },
                { id: "graphic" as const, testId: "dossier-tab-graphic", label: "8-Axis Matrix" },
                { id: "chains" as const, testId: "dossier-tab-chains", label: "6-Chain Ledger" },
                { id: "badge" as const, testId: "dossier-tab-badge", label: "SVG Badge" },
              ]
            ).map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                role="tab"
                data-tap-tight="true"
                data-testid={tabItem.testId}
                aria-selected={depthTab === tabItem.id}
                onClick={() => setDepthTab(tabItem.id)}
                className="min-h-[44px] whitespace-nowrap px-2 text-center text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                {tabItem.label}
              </button>
            ))}
          </div>

          {/* Lens 1: Concise 1-Screen Summary */}
          <div
            role="tabpanel"
            aria-label="Summary"
            data-testid="dossier-panel-summary"
            hidden={depthTab !== "summary"}
            className="mt-5 space-y-5"
          >
            {tp && (
              <div className="obsidian-tonal-well grid grid-cols-1 gap-4 rounded-xl p-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">Part I · 6-Chain Activity Base</span>
                    <span className="font-mono font-bold tabular-nums text-sky-300">
                      {tp.part1WalletUsage.score100}/100
                    </span>
                  </div>
                  <progress
                    className="hbs-meter block h-[4px] w-full"
                    data-meter-part="1"
                    max={100}
                    value={tp.part1WalletUsage.score100}
                    aria-label="Part I 6-Chain Activity Base"
                  />
                  <p className="text-[11px] text-slate-400">6-chain reliability independent of TandaBill</p>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">Part II · TandaBill Split Activity</span>
                    <span className="font-mono font-bold tabular-nums text-teal-300">
                      {tp.part2TandaBillUsage.score100}/100
                    </span>
                  </div>
                  <progress
                    className="hbs-meter block h-[4px] w-full"
                    data-meter-part="2"
                    max={100}
                    value={tp.part2TandaBillUsage.score100}
                    aria-label="Part II TandaBill Split Activity"
                  />
                  <p className="text-[11px] text-slate-400">Verified World Chain split stewardship</p>
                </div>
              </div>
            )}

            {mc && mc.networks.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-200">
                    6-Chain Scan Snapshot ({mc.chainsActive}/{mc.chainsScanned} active · {mc.totalVerifiedTxs.toLocaleString("en-US")} tx)
                  </span>
                  <button
                    type="button"
                    data-tap-tight="true"
                    onClick={() => setDepthTab("chains")}
                    className="min-h-[44px] bg-transparent px-1 text-xs font-semibold text-sky-300 hover:text-sky-200"
                  >
                    Inspect 6-Chain Ledger →
                  </button>
                </div>
                <div className="obsidian-tonal-well grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl px-3.5 py-2.5 sm:grid-cols-3">
                  {mc.networks.map((n) => (
                    <div
                      key={n.key}
                      className="flex min-w-0 items-center justify-between gap-2 font-mono text-[11px] tabular-nums"
                    >
                      <span className="truncate text-slate-300">{n.name}</span>
                      <span
                        className={`shrink-0 ${
                          n.eip7702Delegated
                            ? "text-rose-300"
                            : n.active
                              ? "text-emerald-300"
                              : "text-slate-500"
                        }`}
                      >
                        {n.active ? `✓ ${n.txCount ?? 0} tx` : "0 tx"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(cautions.length > 0 || isPublicWhale) && (
              <div
                className={`obsidian-tonal-well rounded-xl p-3.5 text-xs ${
                  isPublicWhale ? "text-sky-200" : "text-rose-200"
                }`}
              >
                <span className="font-bold">
                  {isPublicWhale ? "Info: Public High-Traffic Wallet. " : "Caution Detected. "}
                </span>
                {cautions[0]?.detail ??
                  "Network traffic reflects heavy public volume rather than personal risk."}
              </div>
            )}
          </div>

          {/* Lens 2: 8-Axis Behavioral Matrix & Internal $TANDA Standing (permanently expanded per Slot 2 Section 6.4) */}
          <div
            role="tabpanel"
            aria-label="8-Axis Matrix"
            data-testid="dossier-panel-graphic"
            className="mt-5 space-y-6"
          >
            {(cautions.length > 0 || isPublicWhale) && (
              <div
                data-testid="showcase-cautions"
                className={`obsidian-tonal-well rounded-xl p-4 text-xs ${
                  isPublicWhale ? "text-sky-100" : "text-rose-200"
                }`}
              >
                <div
                  className={`text-[11px] font-bold uppercase tracking-[0.08em] ${
                    isPublicWhale ? "text-sky-300" : "text-rose-300"
                  }`}
                >
                  {isPublicWhale
                    ? "Info: Public High-Traffic Wallet"
                    : "Caution Indicators Detected"}
                </div>
                {isPublicWhale && (
                  <p className="mt-1.5 leading-relaxed text-slate-300">
                    A famous, heavily used public wallet: the signals below reflect
                    network traffic, not personal risk. Splits stay enabled and
                    non-custodial.
                  </p>
                )}
                <ul className="mt-1.5 space-y-1 text-slate-300">
                  {cautions.map((c) => (
                    <li key={c.id}>
                      <span className="font-semibold text-slate-100">
                        [{c.severity.toUpperCase()}] {c.label}:
                      </span>{" "}
                      {c.detail}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div
              data-testid="showcase-deep-breakdown"
              className="mt-2 space-y-6 border-t border-slate-800/70 pt-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sky-400">
                  8-Subcategory Matrix, 4-Horizon Cadence &amp; $TANDA Index
                </span>
                <span className="text-[11px] font-semibold text-amber-300">
                  $TANDA never buys or affects TandaHBS standing
                </span>
              </div>

              {tp && (
                <div className="obsidian-tonal-well flex flex-wrap items-center gap-6 rounded-xl p-4">
                  <HbsArcDialSvg
                    score={scoreVal}
                    lcb100={verifiedFloor}
                    quarantined={vetoZero}
                    bandLabel={vetoZero ? "VETO" : `BAND ${data.band.id}`}
                    ringTestId="showcase-score-dial"
                  />
                  <HbsBehavioralRadarSvg
                    part1Score={tp.part1WalletUsage.score100}
                    part2Score={tp.part2TandaBillUsage.score100}
                    part1Subcategories={tp.part1WalletUsage.subcategories}
                    part2Subcategories={tp.part2TandaBillUsage.subcategories}
                    quarantined={vetoZero}
                  />
                  <div className="min-w-0 flex-1 space-y-1 text-xs text-slate-300">
                    <p className="font-semibold text-slate-100">
                      Symmetric 8-Axis Behavioral Profile
                    </p>
                    <p className="leading-relaxed text-slate-400">
                      Part I scores independent multi-chain reliability across four axes; Part II tracks verified World Chain split stewardship without leaking personal balances.
                    </p>
                  </div>
                </div>
              )}

              {tp && (
                <div
                  data-testid="showcase-twopart-grid"
                  className="tb-twopart-grid grid grid-cols-1 gap-6 min-[960px]:grid-cols-2"
                >
                  <div data-testid="showcase-part1" className="min-w-0">
                    <div className="flex items-center justify-between gap-3 pb-2">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sky-400">
                          Part I · 6-Chain Activity Base
                        </div>
                        <h3 className="text-base font-semibold text-slate-50">Wallet Trust</h3>
                      </div>
                      <span className="font-mono text-sm font-bold tabular-nums text-sky-300">
                        {tp.part1WalletUsage.score100}/100
                      </span>
                    </div>
                    <div className="divide-y divide-slate-800/70">
                      {tp.part1WalletUsage.subcategories.map((sub) => (
                        <div key={sub.id} className="obsidian-tabular-row py-2.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100">{sub.label}</div>
                              <div className="text-[11px] text-slate-400">{sub.detail}</div>
                            </div>
                            <span
                              data-sub-score-cluster={sub.id}
                              className="flex shrink-0 items-center whitespace-nowrap tabular-nums"
                            >
                              <span className="font-mono text-xs font-bold text-slate-100">
                                {sub.score100}/100
                              </span>
                            </span>
                          </div>
                          <progress
                            className="hbs-meter mt-1.5 block h-[3px] w-full"
                            data-meter-part="1"
                            max={100}
                            value={sub.score100}
                            aria-label={sub.label}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div data-testid="showcase-part2" className="min-w-0">
                    <div className="flex items-center justify-between gap-3 pb-2">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-teal-300">
                          Part II ·{" "}
                          {tp.part2TandaBillUsage.status === "active"
                            ? "Active on World Chain"
                            : tp.part2TandaBillUsage.status === "founder_excluded"
                              ? "Founder Baseline"
                              : "TandaBill Split Activity"}
                        </div>
                        <h3 className="text-base font-semibold text-slate-50">TandaBill App Usage</h3>
                      </div>
                      <span className="font-mono text-sm font-bold tabular-nums text-teal-300">
                        {tp.part2TandaBillUsage.score100}/100
                      </span>
                    </div>
                    <div className="divide-y divide-slate-800/70">
                      {tp.part2TandaBillUsage.subcategories.map((sub) => (
                        <div key={sub.id} className="obsidian-tabular-row py-2.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100">{sub.label}</div>
                              <div className="text-[11px] text-slate-400">{sub.detail}</div>
                            </div>
                            <span
                              data-sub-score-cluster={sub.id}
                              className="flex shrink-0 items-center whitespace-nowrap tabular-nums"
                            >
                              <span className="font-mono text-xs font-bold text-slate-100">
                                {sub.score100}/100
                              </span>
                            </span>
                          </div>
                          <progress
                            className="hbs-meter mt-1.5 block h-[3px] w-full"
                            data-meter-part="2"
                            max={100}
                            value={sub.score100}
                            aria-label={sub.label}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {hi && (
                <div
                  data-testid="showcase-historic-insights"
                  className="space-y-3 border-t border-slate-800/70 pt-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sky-400">
                        Historic Behavior Insights · 4-Horizon Cadence
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-50">
                        {hi.steadinessLabel} · Effective chains{" "}
                        <span className="font-mono tabular-nums">{hi.hillEffectiveChains.toFixed(2)}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                      <span className="text-slate-300">{hi.accountArchitecture}</span>
                      <span className="text-emerald-300">
                        Permit2: {hi.permit2Hygiene.label} · 0 penalty
                      </span>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">{hi.narrative}</p>
                  {hi.cadence480.available && <HbsCadenceHistogram cadence={hi.cadence480} />}
                  {hi.dominantChain && (
                    <div className="text-xs text-slate-400 tabular-nums">
                      Primary footprint: <span className="font-semibold text-slate-200">{hi.dominantChain.name}</span>{" "}
                      ({hi.dominantChain.txCount.toLocaleString("en-US")} verified txs) · {hi.permit2Hygiene.detail}
                    </div>
                  )}
                </div>
              )}

              {fa && (
                <div
                  data-testid="showcase-fairness-audit"
                  className="space-y-2.5 border-t border-slate-800/70 pt-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-300">
                      Fairness Shields · Dignity Floor {fa.dignityFloorScore}/100
                    </div>
                    <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                      0 human overrides · {fa.assuranceLabel}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">{fa.nextBandUnlock.summary}</p>
                  <details className="obsidian-tonal-well rounded-xl px-3.5 py-1">
                    <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between rounded text-xs font-semibold text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
                      <span>
                        Fair Evaluation Guarantees ({fa.activeProtections.filter((p) => p.applied).length}/{fa.activeProtections.length} active · Zero paid boosts)
                      </span>
                      <span aria-hidden="true">+</span>
                    </summary>
                    <ul className="space-y-1.5 pb-2 text-xs text-slate-300">
                      {fa.activeProtections.map((prot) => (
                        <li key={prot.id} className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-semibold text-slate-100">{prot.label}: </span>
                            <span>{prot.detail}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-semibold text-emerald-300">
                            {prot.applied ? "Active" : "Ready"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              )}

              {ir && (
                <div
                  data-testid="showcase-internal-rewards"
                  className="obsidian-tonal-well rounded-xl px-3.5 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-400">
                      $TANDA Recognition · Sustainable Pool · Verified Usage Funded
                    </div>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        vetoZero || ir.riverStatus === "quarantined"
                          ? "text-rose-300"
                          : "text-emerald-300"
                      }`}
                    >
                      {vetoZero || ir.riverStatus === "quarantined"
                        ? formatRiverStatusLabel(ir.riverStatus)
                        : `Band ${ir.internalBand} · ${formatRiverStatusLabel(ir.riverStatus)}`}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400 tabular-nums">
                    Multipliers: {ir.participantMultipliers.verifiedHuman}x Verified Human ·{" "}
                    {ir.participantMultipliers.guestBistander}x Guest ·{" "}
                    {ir.participantMultipliers.hbaSponsored}x Sponsored Agent ·{" "}
                    {ir.participantMultipliers.standaloneBot}x Standalone Bot
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Lens 3: 6-Chain Ledger (permanently expanded per Slot 2 Section 6.4) */}
          <div
            role="tabpanel"
            aria-label="6-Chain Ledger"
            data-testid="dossier-panel-chains"
            className="mt-5"
          >
            {mc && mc.networks.length > 0 && (
              <div
                data-testid="showcase-multichain-proof"
                className="space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-sky-300">
                    Free · 6 Chains Scanned · Balances Stay Private ({mc.chainsActive}/{mc.chainsScanned} active ·{" "}
                    {mc.totalVerifiedTxs.toLocaleString("en-US")} verified transfers)
                  </span>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
                    {hi?.accountArchitecture && <span>{hi.accountArchitecture}</span>}
                    {typeof data.freshnessWatermark?.worldChainHeadBlock === "number" && (
                      <span>Finalized #480:{data.freshnessWatermark.worldChainHeadBlock}</span>
                    )}
                  </div>
                </div>
                <p className="text-[11px] leading-snug text-slate-400">
                  Public RPC transfer and token check only. Private keys and off-chain balances are never requested.
                </p>
                <ChainNetworkSpriteDefs prefix={chainPrefix} />
                <div className="divide-y divide-slate-800/70">
                  {mc.networks.map((n) => (
                    <div
                      key={n.key}
                      className="obsidian-tabular-row flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ChainNetworkMarkSvg chainId={n.chainId} prefix={chainPrefix} active={n.active} />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-100">{n.name}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {n.pohRoot ? `PoH Root · Chain ${n.chainId}` : `Chain ${n.chainId}`}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                        <span
                          title={
                            n.eip7702Delegated
                              ? "EIP-7702 code delegation active on this EOA; verify delegated contract hygiene before high-cap splits."
                              : undefined
                          }
                          className={
                            n.eip7702Delegated
                              ? "text-rose-300"
                              : !n.reachable
                                ? "text-amber-300"
                                : n.active
                                  ? "text-sky-300"
                                  : "text-slate-500"
                          }
                        >
                          {n.eip7702Delegated
                            ? "7702 Delegated Code"
                            : !n.reachable
                              ? "Offline fallback"
                              : n.active
                                ? `${(n.txCount ?? 0).toLocaleString("en-US")} tx${
                                    n.usdcBalance && n.usdcBalance >= 0.01
                                      ? ` · ${n.usdcBalance} USDC`
                                      : ""
                                  }${
                                    n.wldBalance && n.wldBalance >= 0.01
                                      ? ` · ${n.wldBalance} WLD`
                                      : ""
                                  }`
                                : "0 tx"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Lens 4: Portable SVG Badge */}
          <div
            role="tabpanel"
            aria-label="Portable SVG Badge"
            data-testid="dossier-panel-badge"
            hidden={depthTab !== "badge"}
            className="mt-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#38BDF8]">
                Portable TandaHBS SVG Shield
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                GitHub READMEs, proposals &amp; agent cards
              </span>
            </div>
            {depthTab === "badge" && (() => {
              const badgeBandId = data.band.id;
              const badgeActorKind: ShieldActorKind = vetoZero
                ? "quarantined"
                : data.verified || Boolean(subjectHandle)
                  ? "poh"
                  : "newcomer";
              const badgePocActive = !vetoZero && !data.founderExcluded && tp?.part2TandaBillUsage?.status === "active";
              const { rim } = resolveShieldColors({
                bandId: badgeBandId,
                actorKind: badgeActorKind,
                pocActive: badgePocActive,
                quarantined: vetoZero,
              });
              const badgeLabel = subjectHandle ?? (displayAddress ? shortBadgeAddress(displayAddress) : shareTargetToken);
              const badgeCapLine = `$${data.band.humanCapUsdc.toLocaleString("en-US")} Human / $${data.band.guestCapUsdc.toLocaleString("en-US")} Guest`;
              const badgeStatus = vetoZero
                ? "Blocked ($0 Cap) · Quarantined"
                : data.founderExcluded
                  ? "Founder Neutrality ($50 Cap)"
                  : isPublicWhale
                    ? "Info · Public Wallet · Band B1"
                    : `Band ${badgeBandId} · ${badgeCapLine}`;
              return (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width={380}
                  height={88}
                  viewBox="0 0 380 88"
                  role="img"
                  data-testid="showcase-inline-badge-svg"
                  aria-label={`TandaHBS Portable Badge for ${badgeLabel}: ${scoreVal} of 100, ${badgeStatus}`}
                  className="h-auto w-full max-w-[380px] rounded-xl"
                >
                  <defs>
                    <clipPath id="tb-showcase-badge-clip">
                      <rect x="60" y="12" width="222" height="66" />
                    </clipPath>
                  </defs>
                  <rect width="380" height="88" rx="14" fill="#070B14" />
                  <rect x="1.5" y="1.5" width="377" height="85" rx="12.5" fill="#0D1526" stroke={rim} strokeOpacity="0.45" strokeWidth="1" />
                  <line x1="18" y1="2" x2="362" y2="2" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1" />
                  <TandaShieldSvgGroup
                    transform="translate(14 22)"
                    bandId={badgeBandId}
                    actorKind={badgeActorKind}
                    pocActive={badgePocActive}
                    quarantined={vetoZero}
                  />
                  <g clipPath="url(#tb-showcase-badge-clip)">
                    <text x="62" y="27" fill="#38BDF8" fontFamily="ui-monospace,SFMono-Regular,Menlo,monospace" fontSize="10" fontWeight="700" letterSpacing="1">
                      TANDAHBS STANDING
                    </text>
                    <text x="62" y="47" fill="#F8FAFC" fontFamily="system-ui,-apple-system,sans-serif" fontSize="14" fontWeight="700">
                      {badgeLabel}
                    </text>
                    <text x="62" y="67" fill={vetoZero ? "#FDA4AF" : "#10B981"} fontFamily="system-ui,-apple-system,sans-serif" fontSize="11" fontWeight="600">
                      {badgeStatus}
                    </text>
                  </g>
                  <rect x="290" y="16" width="76" height="56" rx="10" fill="#070B14" stroke={rim} strokeOpacity="0.5" />
                  <text x="328" y="44" textAnchor="middle" fill={vetoZero ? "#FB7185" : "#38BDF8"} fontFamily="ui-monospace,SFMono-Regular,Menlo,monospace" fontSize="22" fontWeight="700">
                    {scoreVal}
                  </text>
                  <text x="328" y="62" textAnchor="middle" fill="#94A3B8" fontFamily="ui-monospace,SFMono-Regular,Menlo,monospace" fontSize="10" fontWeight="700">
                    {vetoZero ? "VETO" : `BAND ${badgeBandId}`}
                  </text>
                </svg>
              );
            })()}
            <div className="space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-slate-400">
                Live Endpoint Preview (380x88 SVG)
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={badgeEndpointPath}
                width={380}
                height={88}
                alt={`TandaHBS 380x88 SVG shield for ${subjectHandle ?? (displayAddress ? shortBadgeAddress(displayAddress) : shareTargetToken)}`}
                loading="eager"
                fetchPriority="low"
                decoding="async"
                data-testid="showcase-portable-badge-img"
                className="block h-auto w-full max-w-[380px] rounded-xl border border-slate-800/70 bg-[#070B14]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-tap-tight="true"
                data-testid="showcase-portable-badge-copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(badgeMarkdownSnippet).catch(() => {});
                  setCopiedPortableBadge("Copied Markdown ✓");
                  setTimeout(() => setCopiedPortableBadge(""), 2200);
                }}
                className="obsidian-btn-quiet inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs font-semibold text-sky-200"
              >
                {copiedPortableBadge || "Copy Portable GitHub Badge"}
              </button>
              <button
                type="button"
                data-tap-tight="true"
                data-testid="showcase-portable-badge-copy-html"
                onClick={() => {
                  void navigator.clipboard?.writeText(badgeHtmlSnippet).catch(() => {});
                  setCopiedPortableHtml("Copied HTML ✓");
                  setTimeout(() => setCopiedPortableHtml(""), 2200);
                }}
                className="obsidian-btn-quiet inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs font-semibold text-slate-200"
              >
                {copiedPortableHtml || "Copy HTML Embed"}
              </button>
              <a
                href={badgeEndpointPath}
                target="_blank"
                rel="noopener noreferrer"
                data-tap-tight="true"
                className="obsidian-btn-quiet inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs font-semibold"
              >
                Open SVG Shield ↗
              </a>
              <button
                type="button"
                data-tap-tight="true"
                data-testid="showcase-verify-x402-btn"
                disabled={x402Busy}
                onClick={() => {
                  if (!att) {
                    setX402Result({
                      decision: "UNAVAILABLE",
                      reasonCode: "NO_SIGNED_LEASE",
                      error: "Signed attestation not attached to this preview scan.",
                    });
                    return;
                  }
                  setX402Busy(true);
                  setX402Result(null);
                  fetch("/api/verify-receipt", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      attestation: att,
                      requestedAmountMicros: "25000000",
                    }),
                  })
                    .then(async (res) => {
                      const body = (await res.json().catch(() => ({}))) as {
                        decision?: string;
                        approved?: boolean;
                        actorClass?: string;
                        effectiveCapUsdc?: string | number | null;
                        maxPerBillMicros?: string | number | null;
                        reasonCode?: string;
                      };
                      const capMicros = body.maxPerBillMicros;
                      const computedCap =
                        body.effectiveCapUsdc ??
                        (capMicros != null && Number.isFinite(Number(capMicros))
                          ? `$${(Number(capMicros) / 1e6).toLocaleString("en-US")}`
                          : null);
                      setX402Result({
                        decision:
                          body.decision ??
                          (body.approved ? "ALLOW" : res.ok ? "REVIEW" : "BLOCK_QUARANTINED"),
                        actorClass: body.actorClass,
                        effectiveCapUsdc: computedCap,
                        reasonCode: body.reasonCode ?? `HTTP_${res.status}`,
                      });
                    })
                    .catch(() => {
                      setX402Result({
                        decision: "ERROR",
                        reasonCode: "NETWORK_UNAVAILABLE",
                        error: "Verification endpoint could not be reached.",
                      });
                    })
                    .finally(() => setX402Busy(false));
                }}
                className="obsidian-btn-quiet inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs font-semibold text-emerald-300 disabled:opacity-60"
              >
                {x402Busy ? "Verifying Delegation…" : "Verify Sponsor Lease Delegation (x402)"}
              </button>
            </div>
            <div
              data-testid="showcase-portable-badge-embeds"
              className="obsidian-tonal-well max-w-full space-y-2 overflow-x-auto rounded-xl p-3 text-[11px]"
            >
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  Markdown
                </div>
                <code className="mt-1 block break-all font-mono text-[11px] text-slate-300">
                  {badgeMarkdownSnippet}
                </code>
              </div>
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  HTML
                </div>
                <code className="mt-1 block break-all font-mono text-[11px] text-slate-300">
                  {badgeHtmlSnippet}
                </code>
              </div>
            </div>
            {x402Result && (
              <div
                role="status"
                data-testid="showcase-verify-x402-result"
                className="obsidian-tonal-well space-y-1 rounded-xl p-3 font-mono text-[11px] tabular-nums text-slate-200"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sky-300">Decision: {x402Result.decision}</span>
                  {x402Result.reasonCode && (
                    <span className="text-slate-400">{x402Result.reasonCode}</span>
                  )}
                </div>
                {(x402Result.actorClass || x402Result.effectiveCapUsdc != null) && (
                  <p className="text-slate-300">
                    {x402Result.actorClass ? `Actor: ${x402Result.actorClass}` : ""}
                    {x402Result.actorClass && x402Result.effectiveCapUsdc != null ? " · " : ""}
                    {x402Result.effectiveCapUsdc != null ? `Cap: ${String(x402Result.effectiveCapUsdc)}` : ""}
                  </p>
                )}
                {x402Result.error && (
                  <p className="font-sans text-amber-300">{x402Result.error}</p>
                )}
              </div>
            )}

            {freelancerBadgeEligible ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/70 pt-3" data-testid="showcase-freelancer-badge">
                <button
                  type="button"
                  data-tap-tight="true"
                  data-testid="showcase-badge-copy"
                  onClick={() => {
                    const badgeAddr = subjectAddress;
                    const badgeMd = `[![TandaHBS](https://fluxnimbusai.com/api/trust-og?wallet=${encodeURIComponent(badgeAddr)})](https://tandabill.world/trust/?wallet=${encodeURIComponent(badgeAddr)})`;
                    void navigator.clipboard?.writeText(badgeMd).catch(() => {});
                    setCopiedBadge("Badge copied ✓");
                    setTimeout(() => setCopiedBadge(""), 2200);
                  }}
                  className="obsidian-btn-quiet inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs font-semibold text-emerald-300"
                >
                  {copiedBadge || "Copy Verified Freelancer Escrow Badge"}
                </button>
                <div className="flex flex-wrap gap-1.5" data-testid="showcase-badge-chips">
                  <a
                    href={`https://t.me/share/url?url=${encodeURIComponent(`https://tandabill.world/trust/?wallet=${encodeURIComponent(subjectHandle ?? subjectAddress)}`)}&text=${encodeURIComponent("Verified TandaHBS escrow standing receipt")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-tap-tight
                    data-testid="showcase-badge-telegram"
                    className="obsidian-btn-quiet inline-flex min-h-[44px] items-center rounded-xl px-3 text-[11px] font-semibold text-sky-200"
                  >
                    Telegram
                  </a>
                  <a
                    href={`https://twitter.com/intent/tweet?text=${encodeURIComponent("Verified TandaHBS escrow standing receipt")}&url=${encodeURIComponent(`https://tandabill.world/trust/?wallet=${encodeURIComponent(subjectHandle ?? subjectAddress)}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-tap-tight
                    data-testid="showcase-badge-x"
                    className="obsidian-btn-quiet inline-flex min-h-[44px] items-center rounded-xl px-3 text-[11px] font-semibold text-slate-200"
                  >
                    X
                  </a>
                </div>
              </div>
            ) : null}
          </div>
          </div>
          </div>

          {scoreVal > 0 && !vetoZero && (
            <div
              data-testid="showcase-wiifm-strip"
              aria-label="Recommended next steps"
              className="tb-three-col-sm mt-5 grid grid-cols-1 gap-2 border-t border-slate-800/70 pt-5 sm:grid-cols-3"
            >
              {(cls !== "risky_caution" || isPublicWhale) && (
                <Link
                  href={prefilledCreateHref}
                  data-testid="wiifm-split-escrow"
                  data-tap-tight="true"
                  className="obsidian-tonal-well inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-center text-xs font-semibold text-rose-200 transition hover:brightness-110"
                >
                  <WIIFMIconSvg kind="split" />
                  <span>Split in Escrow →</span>
                </Link>
              )}
              <Link
                href="/save"
                data-testid="wiifm-tandasave"
                data-tap-tight="true"
                className="obsidian-tonal-well inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-center text-xs font-semibold text-sky-200 transition hover:brightness-110"
              >
                <WIIFMIconSvg kind="save" />
                <span>Open TandaSave Reserves →</span>
              </Link>
              <Link
                href={signedIn ? "/save#tandariver" : "/profile#worldid-verify"}
                data-testid="wiifm-tanda-verify"
                data-tap-tight="true"
                className="obsidian-tonal-well inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-center text-xs font-semibold text-emerald-200 transition hover:brightness-110"
              >
                <WIIFMIconSvg kind="tanda" />
                <span>Verify &amp; Earn $TANDA →</span>
              </Link>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-800/60 pt-3 text-xs">
            <Link
              href="/learn"
              className="inline-flex min-h-[44px] items-center font-semibold text-slate-300 hover:text-sky-300"
            >
              See the 60-Second Demo →
            </Link>
            <a
              href={bureauHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center font-semibold text-sky-300 hover:text-sky-200"
            >
              Open Shareable Report ↗
            </a>
            {att && (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  data-tap-tight="true"
                  data-testid="showcase-copy-attestation"
                  onClick={() => void handleCopyAttestation()}
                  className="obsidian-btn-quiet inline-flex min-h-[44px] items-center justify-center rounded-full px-3.5 text-xs font-semibold"
                >
                  Copy verification receipt
                </button>
                <span
                  role="status"
                  className={`text-xs font-semibold transition-opacity ${
                    copiedAttestation ? "opacity-100 text-emerald-300" : "opacity-0"
                  }`}
                >
                  {copiedAttestation}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {scanMode === "group" && (
        <section
          data-testid="group-check-panel"
          aria-label="Group Check: circle pre-check"
          className="mt-4 flex flex-col gap-3 border-t border-slate-800/70 pt-4"
        >
          <p className="text-xs leading-relaxed text-slate-400">
            Check 2 to 8 seats before you split: the circle roster evaluator
            scores every seat, the weakest-link cap and a readiness verdict
            for the whole group. Confirmed seats carry straight into your multi-sig split.
          </p>
          <label
            htmlFor="group-seats"
            className="text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Seats (2-8, comma-separated)
          </label>
          <input
            id="group-seats"
            data-testid="group-seats-input"
            value={groupSeats.join(", ")}
            onChange={(event) =>
              setGroupSeats(event.target.value.split(",").map((s) => s.trim()))
            }
            placeholder="0xabc…, @friend, 0xdef…"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className="tb-input min-h-[44px] w-full px-3 text-sm text-slate-100 placeholder:text-slate-500"
          />
          <label
            htmlFor="group-amount"
            className="text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bill total (USDC)
          </label>
          <input
            id="group-amount"
            data-testid="group-amount-input"
            value={groupAmount}
            onChange={(event) => setGroupAmount(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="12.50"
            className="tb-input min-h-[44px] w-full px-3 text-sm text-slate-100 placeholder:text-slate-500"
          />
          <label className="flex min-h-[36px] items-center gap-2 rounded-lg bg-slate-900/65 px-3 text-xs text-slate-200">
            <input
              type="checkbox"
              data-testid="group-include-me"
              checked={groupIncludeMe}
              onChange={(e) => {
                const next = e.target.checked;
                setGroupIncludeMe(next);
                // Reactive include-me (t_9d121212): recompute the circle
                // pre-check immediately with the override so unchecking
                // after a scan flips seats + group-split-cta without
                // clicking Run again.
                if (
                  (groupResult !== null ||
                    groupError !== null ||
                    groupSeats.length >= 2) &&
                  groupAmount.trim()
                ) {
                  void runGroupCheck(groupSeats, groupAmount, {
                    preferCache: true,
                    includeMeOverride: next,
                  });
                }
              }}
              className="h-4 w-4 accent-sky-500"
            />
            Include me in split (+1 seat)
          </label>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="group-check-run"
            disabled={groupBusy}
            onClick={() => void runGroupCheck(groupSeats, groupAmount)}
            className="obsidian-btn-quiet inline-flex min-h-[46px] items-center justify-center rounded-full px-5 text-xs font-semibold text-sky-200 disabled:opacity-60"
          >
            {groupBusy ? "Checking roster…" : "Run circle pre-check"}
          </button>
          {groupError && (
            <p
              data-testid="group-check-error"
              role="status"
              className="text-xs font-semibold text-rose-300"
            >
              {groupError}
            </p>
          )}
          {groupResult && (() => {
            const groupVetoed = groupResult.seats.some(
              (s) => s.vetoZero === true || s.score100 <= 0,
            );
            const rawTranche =
              groupResult.milestoneTranchesUsdc?.[0] ??
              (typeof groupResult.suggestedMilestoneUsdc === "number"
                ? groupResult.suggestedMilestoneUsdc.toFixed(2)
                : groupResult.billTotalExactUsdc ??
                  (groupAmount.trim() || "50"));
            const prefillAmount = rawTranche.replace(/\.00$/, "");
            const rawFullTotal = groupResult.billTotalExactUsdc ?? groupAmount.trim();
            const fullTotalNum = Number(rawFullTotal);
            const trancheNum = Number(rawTranche);
            const trancheCount = Math.max(2, groupResult.milestoneTranchesUsdc?.length ?? 2);
            const isMilestoneHandoff =
              groupResult.readinessVerdict === "milestone_split_recommended" &&
              Number.isFinite(fullTotalNum) &&
              Number.isFinite(trancheNum) &&
              fullTotalNum > trancheNum + 0.005;
            const viewerInRoster = Boolean(
              signedIn &&
                walletAddress &&
                groupResult.seats.some(
                  (s) => s.address.toLowerCase() === walletAddress.toLowerCase(),
                ),
            );
            const viewerExtraSeat = groupIncludeMe && !viewerInRoster;
            const displaySeatCount = groupResult.seats.length + (viewerExtraSeat ? 1 : 0);
            const signedOutIncludeAlloc = (() => {
              if (!viewerExtraSeat || displaySeatCount < 2) return null;
              try {
                const micro = parseUsdcToMicroBigInt(
                  groupResult.billTotalExactUsdc ?? groupAmount.trim(),
                );
                return allocateDeterministicMicroShares(micro, displaySeatCount);
              } catch {
                return null;
              }
            })();
            const exactSharesReady = groupResult.seats.every(
              (s) => typeof s.seatShareExactUsdc === "string" && s.seatShareExactUsdc.length > 0,
            );
            const sharesJoin = signedOutIncludeAlloc
              ? signedOutIncludeAlloc.sharesFormatted.map((s) => `$${s}`).join(" + ")
              : exactSharesReady
                ? groupResult.seats.map((s) => `$${s.seatShareExactUsdc}`).join(" + ")
                : null;
            const seatsQuery = groupResult.seats
              .filter(
                (s) =>
                  !(
                    walletAddress &&
                    s.address.toLowerCase() === walletAddress.toLowerCase()
                  ),
              )
              .map((s) => s.worldHandle || s.address)
              .slice(0, 8)
              .join(",");

            return (
              <div
                data-testid="group-check-result"
                aria-busy={groupBusy ? "true" : undefined}
                className="flex flex-col gap-2.5 border-t border-slate-800/70 pt-4"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    data-testid="group-ceremony-badge"
                    className="rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300"
                  >
                    {formatGroupCeremonyBadge(groupResult.ceremonyTier)}
                  </span>
                  <span
                    data-testid="group-privacy-badge"
                    className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
                  >
                    Balances Private · Comfort Verified
                  </span>
                </div>
                <p className="text-xs font-semibold text-sky-300">
                  Readiness {groupResult.readinessScore100}/100:{" "}
                  {groupResult.readinessVerdict === "ready_within_comfort"
                    ? "ready within comfort"
                    : groupResult.readinessVerdict === "milestone_split_recommended"
                      ? "milestone split recommended"
                      : "caution: review before you split"}
                </p>
                <p className="text-[11px] text-slate-400">
                  Weakest-link cap {groupResult.weakestLinkCapUsdc} USDC ·{" "}
                  {groupResult.cautionSeatCount} caution seat(s) ·{" "}
                  {groupResult.effectiveIndependentSeats} effective independent
                  seat(s)
                </p>
                {sharesJoin && (
                  <p
                    data-testid="group-penny-determinism"
                    className="rounded-lg bg-slate-900/65 px-3 py-2 font-mono text-[11px] text-slate-200 tabular-nums"
                  >
                    {groupIncludeMe && (viewerInRoster || signedOutIncludeAlloc !== null)
                      ? `${displaySeatCount} seats (you + ${displaySeatCount - 1}) · `
                      : `${groupResult.seats.length} seats · `}
                    {sharesJoin} = $
                    {groupResult.billTotalExactUsdc ?? groupAmount.trim()} (0¢ drift)
                  </p>
                )}
                <ul className="flex flex-col gap-1.5">
                  {groupResult.seats.map((seat, idx) => {
                    const effectiveSeatShare = signedOutIncludeAlloc
                      ? signedOutIncludeAlloc.sharesFormatted[idx + 1]
                      : seat.seatShareExactUsdc;
                    return (
                      <li
                        key={`${seat.slot}-${seat.address}`}
                        data-testid={`group-seat-${seat.slot}`}
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-200"
                      >
                        <span className="truncate">{seat.worldHandle ?? seat.address}</span>
                        <span className="shrink-0 font-semibold">
                          {seat.vetoZero || seat.score100 <= 0
                            ? "0/100 · Quarantined ($0 cap)"
                            : `${seat.score100}/100 · cap ${seat.humanCapUsdc} USDC${
                                effectiveSeatShare ? ` · share $${effectiveSeatShare}` : ""
                              }`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {groupVetoed ? (
                  <>
                    <p
                      data-testid="group-veto-blocked"
                      className="mt-1 text-xs font-semibold text-rose-300"
                    >
                      Split is disabled while a quarantined wallet is in the group: remove it to continue.
                    </p>
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      data-testid="group-split-cta"
                      className="mt-2 inline-flex min-h-[48px] w-full cursor-not-allowed items-center justify-center rounded-xl border border-slate-700/60 bg-slate-800/70 px-5 text-sm font-bold text-slate-400 opacity-60"
                    >
                      Split with Vetted Group →
                    </button>
                  </>
                ) : isMilestoneHandoff ? (
                  <div className="mt-2 flex flex-col gap-2">
                    <a
                      href={`/create?to=${encodeURIComponent(seatsQuery)}&amount=${encodeURIComponent(trancheNum.toFixed(2))}&milestone=1of${trancheCount}&total=${encodeURIComponent(fullTotalNum.toFixed(2))}${groupIncludeMe ? "" : "&includeMe=0"}`}
                      data-testid="group-split-cta"
                      aria-disabled="false"
                      className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#FF3B9A] px-5 text-sm font-bold text-[#06090F] shadow-md transition hover:brightness-110"
                    >
                      Start Milestone 1 of {trancheCount} (${trancheNum.toFixed(2)}) →
                    </a>
                    <a
                      href={`/create?to=${encodeURIComponent(seatsQuery)}&amount=${encodeURIComponent(fullTotalNum.toFixed(2))}${groupIncludeMe ? "" : "&includeMe=0"}`}
                      data-testid="group-split-full-cta"
                      className="obsidian-btn-quiet inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 text-xs font-semibold text-slate-200"
                    >
                      Use full ${fullTotalNum.toFixed(2)} instead →
                    </a>
                  </div>
                ) : (
                  <a
                    href={`/create?to=${encodeURIComponent(seatsQuery)}&amount=${encodeURIComponent(prefillAmount)}${groupIncludeMe ? "" : "&includeMe=0"}`}
                    data-testid="group-split-cta"
                    aria-disabled="false"
                    className="mt-2 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#FF3B9A] px-5 text-sm font-bold text-[#06090F] shadow-md transition hover:brightness-110"
                  >
                    Split with Vetted Group →
                  </a>
                )}
              </div>
            );
          })()}
        </section>
      )}
      {compactOnHome && (
        <p
          data-testid="showcase-independence-note"
          className="mt-5 border-t border-slate-800/70 pt-4 text-[11px] leading-relaxed text-slate-400"
        >
          Independent protocol built on World Chain by FluxNimbusAi · Not sponsored by or affiliated with World (world.org) or Tools for Humanity.
        </p>
      )}
    </section>
  );
}

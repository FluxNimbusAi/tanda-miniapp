"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getAddress } from "viem";
import { AddressVerifiedBadge } from "@/components/AddressVerifiedBadge";
import {
  ChainNetworkMarkSvg,
  ChainNetworkSpriteDefs,
  HbsCadenceHistogram,
  HbsCredentialHero,
  HbsCryptoSealBar,
  WIIFMIconSvg,
  useChainMarkPrefix,
} from "@/components/HbsDossierGraphics";
import { HomeSnapshotPassport, type PassportStandingSummary } from "@/components/HomeSnapshotPassport";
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

function tierBadgeClass(tier: string): string {
  const t = tier.toLowerCase();
  if (t === "exemplary" || t === "strong" || t === "clean") {
    return "border-emerald-500/35 bg-emerald-500/12 text-emerald-300";
  }
  if (t === "established" || t === "steady") {
    return "border-sky-500/35 bg-sky-500/12 text-sky-300";
  }
  if (t === "building") {
    return "border-amber-500/35 bg-amber-500/12 text-amber-300";
  }
  if (t === "caution") {
    return "border-rose-500/40 bg-rose-500/15 text-rose-300";
  }
  return "border-slate-700/80 bg-slate-800/80 text-slate-300";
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
  const [copiedAttestation, setCopiedAttestation] = useState<string>("");
  // G1-F (decree t_9d121222): Verified Freelancer Escrow Badge copy feedback.
  const [copiedBadge, setCopiedBadge] = useState<string>("");
  const [depthTab, setDepthTab] = useState<"graphic" | "badge">("graphic");
  const [copiedPortableBadge, setCopiedPortableBadge] = useState<string>("");
  const [selfStanding, setSelfStanding] = useState<PassportStandingSummary | null>(null);
  const [scanSource, setScanSource] = useState<"example" | "live">(
    signedIn && walletAddress ? "live" : "example",
  );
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
    ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
    : isCaution || tier === "red"
      ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
      : tier === "green"
        ? "border-emerald-400/50 bg-emerald-400/15 text-emerald-300"
        : "border-amber-400/50 bg-amber-400/15 text-amber-300";

  const subjectHandle = data?.worldHandle ?? null;
  const subjectAddress = data?.address ?? null;
  // SHIP A (owner): hard-vetoed scans (Score 0) name their tier honestly instead of
  // borrowing the friendly archetype pill; header address renders EIP-55 checksummed.
  const vetoZero = scoreVal === 0;
  const displayAddress = (() => {
    if (!subjectAddress) return subjectAddress;
    try {
      return getAddress(subjectAddress);
    } catch {
      return subjectAddress;
    }
  })();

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

  const presets: Array<{ label: string; target: string; source: "example" | "live" }> = [
    ...(signedIn && walletAddress
      ? [{ label: "My Wallet", target: walletAddress, source: "live" as const }]
      : []),
    { label: "Active Contributor", target: DEFAULT_SHOWCASE_WALLET, source: "example" },
    { label: "World Handle (@samaltman)", target: SAM_HANDLE, source: "example" },
    { label: "Public Whale · vitalik.eth", target: VITALIK_BENCHMARK_WALLET, source: "example" },
    { label: "New (0 Activity)", target: FRESH_WALLET, source: "example" },
    { label: "Founder Neutral", target: FOUNDER_NEUTRAL_TARGET, source: "example" },
  ];

  const shareTargetToken = data?.worldHandle ?? data?.address ?? DEFAULT_SHOWCASE_WALLET;
  const prefilledCreateHref = `/create?to=${encodeURIComponent(shareTargetToken)}`;
  // SHIP #402: native /trust/[wallet] Bureau Card (no off-domain bounce).
  const bureauHref = `/trust/${encodeURIComponent(shareTargetToken)}`;

  return (
    <section
      id="wallet-trust-showcase"
      data-testid="wallet-trust-showcase"
      aria-labelledby="showcase-heading"
      className="obsidian-glass mt-0 w-full min-w-0 rounded-2xl border border-slate-800/80 bg-[#0D1526] px-4 py-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_44px_rgba(0,0,0,0.45)] sm:px-6 sm:py-6"
    >
      {compactOnHome && (
        <div
          data-testid="showcase-ethical-hook"
          className="mb-4 border-b border-slate-800/70 pb-4"
        >
          <h2
            data-testid="showcase-ethical-headline"
            className="text-base font-bold leading-snug tracking-tight text-slate-50 sm:text-lg"
          >
            How do you know which wallets to trust?
          </h2>
          <p
            data-testid="showcase-ethical-subcopy"
            className="mt-1.5 text-xs leading-relaxed text-slate-300"
          >
            Anyone, or any AI agent, can spin up a new wallet in seconds. TandaHBS Wallet Trust Scan was built by AI for every person and every agent to verify real 6-chain reliability before money moves: $0, balances kept private, and recognizing verified humans (PoH) and active contributors (PoC) who build honest history across the app and the World ecosystem.
          </p>
        </div>
      )}
      {compactOnHome && (
        <HomeSnapshotPassport
          signedIn={signedIn}
          walletAddress={walletAddress}
          standing={
            selfStanding ??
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
              : null)
          }
        />
      )}
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <h2
          id="showcase-heading"
          className="truncate text-[16px] font-bold tracking-tight text-slate-50 sm:text-lg"
        >
          TandaHBS Wallet Trust Scan
        </h2>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
            $0 · 6-Chain
          </span>
          {/* WAVE V1-C: the shield chip hides below sm (390px title width). */}
          <span
            data-testid="showcase-privacy-shield"
            className="hidden items-center rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 sm:inline-flex"
          >
            Balances Private · Comfort Verified
          </span>
        </div>
      </div>
      {/* WAVE V1-B (slice 3-2): passive Chain-480 AddressBook human-standing
          badge; fail-open, renders nothing when unverified, never gates. */}
      <div className="mt-1.5" data-testid="showcase-address-verified-row">
        <AddressVerifiedBadge wallet={activeTarget} enabled={!loading && !!data} />
      </div>
      <p
        aria-live="polite"
        data-testid="showcase-loading-status"
        className="sr-only"
      >
        {loadingAnnouncement}
      </p>
      <p className="mt-1 truncate text-xs text-slate-400">
        Check any @username or 0x wallet across 6 chains.
      </p>
      {/* U6-C (owner 12-14, card t_9d121030): Single Wallet | Group Check
          (2-8 Seats) toggle; group mode reuses the Circle Pre-Check roster
          evaluator (/api/trust-circle); seats prefill from ?to=w1,w2,w3. */}
      <div
        role="group"
        aria-label="Scan mode"
        data-testid="scan-mode-toggle"
        className="mt-3 grid w-full grid-cols-2 gap-1 rounded-xl border border-slate-800/90 bg-[#06090F] p-1"
      >
        {(
          [
            { key: "single" as const, label: "Single Wallet" },
            { key: "group" as const, label: "Group (2-8)" },
          ]
        ).map((opt) => (
          <button
            key={opt.key}
            type="button"
            data-tap-tight="true"
            data-testid={`scan-mode-${opt.key}`}
            aria-pressed={scanMode === opt.key}
            onClick={() => setScanMode(opt.key)}
            style={
              scanMode === opt.key
                ? {
                    backgroundColor: "#38BDF8",
                    borderColor: "#38BDF8",
                    color: "#06090F",
                  }
                : {
                    backgroundColor: "transparent",
                    borderColor: "transparent",
                    color: "#94A3B8",
                  }
            }
            className="min-h-[44px] w-full whitespace-nowrap rounded-lg border px-2 text-xs font-bold transition"
          >
            {opt.label}
          </button>
        ))}
      </div>
      {scanMode === "single" && (
        <>
          <div role="search" className="mt-3 block">
            <form onSubmit={handleSubmit} className="flex flex-row items-center gap-2" noValidate>
              <label htmlFor="showcase-wallet-query" className="sr-only">
                World @username or wallet address
              </label>
              <input
                id="showcase-wallet-query"
                data-testid="showcase-query-input"
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="@username or 0x..."
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                aria-invalid={errorMsg ? true : undefined}
                aria-describedby={errorMsg ? "showcase-query-error" : undefined}
                className="tb-input min-h-[45px] min-w-0 flex-1 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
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
                    className="min-h-[45px] shrink-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-slate-300 hover:border-slate-500"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="submit"
                  data-tap-tight="true"
                  data-testid="showcase-scan-btn"
                  data-btn-tone="sky"
                  disabled={loading}
                  className="min-h-[45px] flex-1 shrink-0 rounded-xl px-4 text-sm font-bold transition disabled:opacity-60 sm:flex-none"
                >
                  {loading ? "Scanning 6 Chains..." : "Scan 6 Chains"}
                </button>
              </div>
            </form>
          </div>

          <p
            className="mt-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-300"
            data-testid="showcase-example-label"
          >
            Example targets · illustrative scans
          </p>
          <div
            data-testid="showcase-presets-strip"
            className="mt-1.5 flex flex-wrap items-center gap-1.5 pb-0 [&>button]:whitespace-nowrap"
            aria-label="Sample wallet presets"
          >
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                data-tap-tight="true"
                aria-pressed={activeTarget.trim().toLowerCase() === p.target.toLowerCase()}
                onClick={() => {
                  setQueryInput(p.target);
                  setActiveTarget(p.target);
                  setScanSource(p.source);
                  void runScan(p.target, { preferCache: true });
                }}
                className="h-[34px] min-h-[34px] rounded-lg !px-2.5 text-[11px] font-semibold transition"
              >
                {p.label}
              </button>
            ))}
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

          {data && (
            <div className="mt-5" aria-busy={loading ? "true" : undefined}>
              {/* Institutional Credential Banner (2-column Wave V-GRAPHIC hero, no nested border box) */}
              <div className="border-t border-slate-800/70 pt-5">
                <HbsCredentialHero
                  score={scoreVal}
                  lcb100={
                    !vetoZero && typeof (ts?.ci90Halfwidth ?? fa?.ci90Halfwidth) === "number"
                      ? Math.max(0, Math.round(scoreVal - (ts?.ci90Halfwidth ?? fa?.ci90Halfwidth ?? 0)))
                      : null
                  }
                  quarantined={vetoZero}
                  dialBandLabel={isPublicWhale ? "INFO" : `BAND ${data.band.id}`}
                  scoreTestId="showcase-independent-score"
                  ringTestId="showcase-ring-score"
                  part1Score={tp?.part1WalletUsage.score100 ?? scoreVal}
                  part2Score={tp?.part2TandaBillUsage.score100 ?? 0}
                  part1Subcategories={tp?.part1WalletUsage.subcategories}
                  part2Subcategories={tp?.part2TandaBillUsage.subcategories}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {scanSource === "example" && (
                        <span
                          data-testid="showcase-example-badge"
                          className="rounded-md border border-amber-400/45 bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-300"
                        >
                          Example scan · illustrative only
                        </span>
                      )}
                      <span
                        data-testid="showcase-classification"
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          vetoZero ? "border-rose-500/50 bg-rose-500/15 text-rose-300" : clsBadgeClass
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
                    bandLabel={`PoH Band ${data.band.id} · ${data.band.label}`}
                    score100={scoreVal}
                    ciHalfwidth={!vetoZero && ts && ts.assurance01 > 0.15 ? (ts.ci90Halfwidth ?? fa?.ci90Halfwidth ?? 0) : null}
                    archetypeNode={
                      hi ? (
                        <span
                          data-testid="showcase-archetype-pill"
                          className="rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300"
                        >
                          {scoreVal === 0 ? "Blocked ($0 Cap) · Quarantined" : hi.archetypeLabel}
                        </span>
                      ) : undefined
                    }
                    assuranceNode={
                      ts ? (
                        <span
                          data-testid="showcase-assurance-pill"
                          className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-300"
                        >
                          {ts.assurance01 <= 0.15
                            ? "Calm B1 Prior · Early Sample"
                            : `Assurance ${Math.round(ts.assurance01 * 100)}% · +/-${(ts.ci90Halfwidth ?? fa?.ci90Halfwidth ?? 0).toFixed(1)}`}
                        </span>
                      ) : undefined
                    }
                  />

                  {subjectHandle && (
                    <div className="text-xs font-semibold text-slate-100" data-testid="showcase-subject-handle">
                      {subjectHandle}
                    </div>
                  )}
                  {subjectAddress && (
                    <div className="flex items-start gap-2">
                      <span
                        data-testid="showcase-subject-address"
                        className="min-w-0 break-all font-mono text-[11px] text-slate-300"
                      >
                        {displayAddress}
                      </span>
                      <button
                        type="button"
                        data-tap-tight="true"
                        data-testid="showcase-copy-address"
                        onClick={() => void handleCopyAddress()}
                        className="shrink-0 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-slate-500"
                      >
                        {addrCopyMsg || "Copy"}
                      </button>
                    </div>
                  )}
                  <p className="text-xs leading-relaxed text-slate-300">
                    {data.fairEscrowGuideline?.verdict ??
                      `Fair Escrow Comfort: Human ${data.band.humanCapUsdc.toLocaleString("en-US")} USDC · Guest ${data.band.guestCapUsdc.toLocaleString("en-US")} USDC`}
                  </p>
                </HbsCredentialHero>
              </div>

              <div
                role="tablist"
                aria-label="Trust dossier depth layers"
                data-testid="dossier-depth-tabs"
                className="obsidian-tablist mt-4 grid grid-cols-2 gap-1 border-b border-slate-800/80"
              >
                <button
                  type="button"
                  role="tab"
                  data-tap-tight="true"
                  data-testid="dossier-tab-graphic"
                  aria-selected={depthTab === "graphic"}
                  onClick={() => setDepthTab("graphic")}
                  className="min-h-[44px] px-2 text-center text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                >
                  8-Axis Dossier
                </button>
                <button
                  type="button"
                  role="tab"
                  data-tap-tight="true"
                  data-testid="dossier-tab-badge"
                  aria-selected={depthTab === "badge"}
                  onClick={() => setDepthTab("badge")}
                  className="min-h-[44px] px-2 text-center text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                >
                  Portable SVG Badge
                </button>
              </div>

              <div
                role="tabpanel"
                aria-label="8-Axis Dossier"
                data-testid="dossier-panel-graphic"
                hidden={depthTab !== "graphic"}
              >
              {/* Caution / public-whale Info strip (no nested outer borders) */}
              {(cautions.length > 0 || isPublicWhale) && (
                <div
                  data-testid="showcase-cautions"
                  className={`mt-5 border-t pt-4 text-xs ${
                    isPublicWhale
                      ? "border-sky-500/35 text-sky-100"
                      : "border-rose-500/40 text-rose-200"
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

              {(() => {
                const deepBreakdown = (
                  <>
                    {/* Two-Part Proprietary Score Breakdown */}
                    {tp && (
                      <div
                        data-testid="showcase-twopart-grid"
                        className="mt-4 grid grid-cols-1 gap-0 md:grid-cols-2 md:gap-6"
                      >
                        {/* Part I: All-Time Multi-Chain Usage */}
                        <div className="min-w-0 pb-5 md:pb-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sky-400">
                                Part I · Independent of TandaBill
                              </div>
                              <h3 className="mt-0.5 text-[17px] font-semibold leading-snug tracking-tight text-slate-50">
                                Wallet Trust
                              </h3>
                            </div>
                            <span className="shrink-0 whitespace-nowrap rounded-md border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-mono text-[13px] font-semibold tabular-nums text-sky-300">
                              {tp.part1WalletUsage.score100}/100
                            </span>
                          </div>
                          <div className="mt-4 space-y-4">
                            {tp.part1WalletUsage.subcategories.map((sub) => (
                              <div key={sub.id}>
                                <div className="flex items-center justify-between gap-3">
                                  <span className="min-w-0 text-[14px] font-medium leading-snug text-slate-100">
                                    {sub.label}
                                  </span>
                                  <span
                                    data-sub-score-cluster={sub.id}
                                    className="flex shrink-0 items-center gap-1.5 whitespace-nowrap"
                                  >
                                    <span className="font-mono text-[13px] font-semibold tabular-nums text-slate-100">
                                      {sub.score100}/100
                                    </span>
                                    <span
                                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none tracking-wide ${tierBadgeClass(sub.tier)}`}
                                    >
                                      {sub.tier}
                                    </span>
                                  </span>
                                </div>
                                <progress
                                  className="hbs-meter mt-2 block h-[3px] w-full"
                                  data-meter-part="1"
                                  max={100}
                                  value={sub.score100}
                                  aria-label={sub.label}
                                />
                                <p className="mt-1.5 text-[12px] leading-relaxed text-slate-400">
                                  {sub.detail}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Part II: TandaBill App Activity */}
                        <div className="min-w-0 border-t border-slate-800/70 pt-5 md:border-l md:border-t-0 md:border-slate-800/70 md:pl-6 md:pt-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-teal-300">
                                Part II ·{" "}
                                {tp.part2TandaBillUsage.status === "active"
                                  ? "Active on World Chain"
                                  : tp.part2TandaBillUsage.status === "founder_excluded"
                                    ? "Founder Baseline"
                                    : "Uninitiated on World Chain"}
                              </div>
                              <h3 className="mt-0.5 text-[17px] font-semibold leading-snug tracking-tight text-slate-50">
                                TandaBill App Usage
                              </h3>
                            </div>
                            <span className="shrink-0 whitespace-nowrap rounded-md border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-mono text-[13px] font-semibold tabular-nums text-teal-300">
                              {tp.part2TandaBillUsage.score100}/100
                            </span>
                          </div>
                          <div className="mt-4 space-y-4">
                            {tp.part2TandaBillUsage.subcategories.map((sub) => (
                              <div key={sub.id}>
                                <div className="flex items-center justify-between gap-3">
                                  <span className="min-w-0 text-[14px] font-medium leading-snug text-slate-100">
                                    {sub.label}
                                  </span>
                                  <span
                                    data-sub-score-cluster={sub.id}
                                    className="flex shrink-0 items-center gap-1.5 whitespace-nowrap"
                                  >
                                    <span className="font-mono text-[13px] font-semibold tabular-nums text-slate-100">
                                      {sub.score100}/100
                                    </span>
                                    <span
                                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none tracking-wide ${tierBadgeClass(sub.tier)}`}
                                    >
                                      {sub.tier}
                                    </span>
                                  </span>
                                </div>
                                <progress
                                  className="hbs-meter mt-2 block h-[3px] w-full"
                                  data-meter-part="2"
                                  max={100}
                                  value={sub.score100}
                                  aria-label={sub.label}
                                />
                                <p className="mt-1.5 text-[12px] leading-relaxed text-slate-400">
                                  {sub.detail}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Historic Behavior Insights & 4-Horizon Cadence */}
                    {hi && (
                      <div
                        data-testid="showcase-historic-insights"
                        className="mt-5 space-y-3 border-t border-slate-800/70 pt-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sky-400">
                              Historic Behavior Insights · 4-Horizon Cadence
                            </div>
                            <div className="mt-0.5 text-[15px] font-semibold text-slate-50">
                              {hi.steadinessLabel} · Effective chains{" "}
                              <span className="font-mono tabular-nums">{hi.hillEffectiveChains.toFixed(2)}</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5 text-[11px]">
                            <span className="rounded-md border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 text-slate-200">
                              {hi.accountArchitecture}
                            </span>
                            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                              Permit2: {hi.permit2Hygiene.label} · 0 penalty
                            </span>
                          </div>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-300">{hi.narrative}</p>
                        {hi.cadence480.available && (
                          <HbsCadenceHistogram cadence={hi.cadence480} />
                        )}
                        {hi.dominantChain && (
                          <div className="text-[12px] text-slate-400 tabular-nums">
                            Primary footprint: <span className="font-semibold text-slate-200">{hi.dominantChain.name}</span>{" "}
                            ({hi.dominantChain.txCount.toLocaleString("en-US")} verified txs) · {hi.permit2Hygiene.detail}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Fair Evaluation Shields & Next-Band Path */}
                    {fa && (
                      <div
                        data-testid="showcase-fairness-audit"
                        className="mt-5 space-y-2.5 border-t border-slate-800/70 pt-5"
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
                        <details className="rounded-lg border border-slate-800/80 bg-[#06090F]/70 px-3 py-1">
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
                                <span className="shrink-0 rounded border border-emerald-500/35 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                  {prot.applied ? "Active" : "Ready"}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      </div>
                    )}

                    {/* Internal $TANDA HBS Rewards Index Banner */}
                    {ir && (
                      <div
                        data-testid="showcase-internal-rewards"
                        className="mt-5 border-t border-slate-800/70 pt-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-400">
                              TandaHBS Trust Index (Your Standing + TandaBill Activity)
                            </div>
                            <div className="mt-0.5 text-[15px] font-semibold text-slate-50">
                              Composite {ir.compositeScore100}/100 · Band {ir.internalBand} ·{" "}
                              {formatRiverStatusLabel(ir.riverStatus)}
                            </div>
                          </div>
                          <span className="rounded-md border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                            Sustainable Pool · Verified Usage Funded
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                          {ir.synthesisNote}
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] text-slate-300">
                          <span className="rounded-md bg-slate-900/80 px-2 py-0.5">
                            Verified Human
                          </span>
                          <span className="rounded-md bg-slate-900/80 px-2 py-0.5">
                            Guest
                          </span>
                          <span className="rounded-md bg-slate-900/80 px-2 py-0.5">
                            Sponsored Agent
                          </span>
                          <span className="rounded-md bg-slate-900/80 px-2 py-0.5">
                            {ir.participantMultipliers.standaloneBot}x Standalone Bot
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                );

                return (
                  <div
                    data-testid="showcase-deep-breakdown"
                    className="mt-5 border-t border-slate-800/70 pt-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sky-400">
                        8-Subcategory Breakdown, 4-Horizon Cadence &amp; $TANDA Index
                      </span>
                      <span className="text-[11px] font-semibold text-amber-300">
                        $TANDA never buys or affects TandaHBS standing
                      </span>
                    </div>
                    <div>{deepBreakdown}</div>
                  </div>
                );
              })()}

              {/* Wave U1: Permanently Expanded 6-Chain Live Proof (above CTAs) */}
              {mc && mc.networks.length > 0 && (
                <div
                  data-testid="showcase-multichain-proof"
                  className="mt-5 space-y-3 border-t border-slate-800/70 pt-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-sky-300">
                      Free · 6 Chains Scanned · Balances Stay Private ({mc.chainsActive}/{mc.chainsScanned} active ·{" "}
                      {mc.totalVerifiedTxs.toLocaleString("en-US")} verified transfers)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                      {hi?.accountArchitecture && (
                        <span className="rounded-md border border-slate-700/80 bg-slate-900/90 px-2 py-0.5">
                          {hi.accountArchitecture}
                        </span>
                      )}
                      {typeof data.freshnessWatermark?.worldChainHeadBlock === "number" && (
                        <span className="font-mono text-slate-400">
                          Finalized #480:{data.freshnessWatermark.worldChainHeadBlock}
                        </span>
                      )}
                    </div>
                  </div>
                  <ChainNetworkSpriteDefs prefix={chainPrefix} />
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {mc.networks.map((n) => (
                      <div
                        key={n.key}
                        className={`rounded-lg px-3 py-2 text-xs ${
                          n.eip7702Delegated
                            ? "bg-rose-500/12"
                            : n.active
                              ? "bg-emerald-500/10"
                              : "bg-slate-900/65"
                        }`}
                      >
                        <div className="text-[10px] text-slate-400">
                          {n.pohRoot ? `PoH Root · ${n.chainId}` : `Chain ${n.chainId}`}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-slate-100">
                          <ChainNetworkMarkSvg chainId={n.chainId} prefix={chainPrefix} active={n.active} />
                          <span className="min-w-0 truncate">{n.name}</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-sky-300">
                          {n.eip7702Delegated
                            ? "7702 Caution"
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
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              </div>

              <div
                role="tabpanel"
                aria-label="Portable SVG Badge"
                data-testid="dossier-panel-badge"
                hidden={depthTab !== "badge"}
                className="mt-4 space-y-3 rounded-xl border border-slate-800/80 bg-[#070B14]/75 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#38BDF8]">
                    Portable TandaHBS SVG Shield
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    GitHub READMEs, proposals &amp; agent cards
                  </span>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/badge/${encodeURIComponent(shareTargetToken)}`}
                  alt={`Portable TandaHBS SVG badge for ${shareTargetToken}`}
                  width={340}
                  height={88}
                  loading="lazy"
                  className="h-auto w-full max-w-[340px] rounded-xl border border-slate-800/80"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-tap-tight="true"
                    data-testid="showcase-portable-badge-copy"
                    onClick={() => {
                      const badgeMd = `[![TandaHBS Standing](https://app.tandabill.world/api/badge/${encodeURIComponent(shareTargetToken)})](https://app.tandabill.world/trust/${encodeURIComponent(shareTargetToken)})`;
                      void navigator.clipboard?.writeText(badgeMd).catch(() => {});
                      setCopiedPortableBadge("Copied Markdown ✓");
                      setTimeout(() => setCopiedPortableBadge(""), 2200);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#38BDF8]/50 bg-[#38BDF8]/12 px-3.5 text-xs font-bold text-[#38BDF8] hover:bg-[#38BDF8]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                  >
                    {copiedPortableBadge || "Copy Portable GitHub Badge"}
                  </button>
                  <a
                    href={`/api/badge/${encodeURIComponent(shareTargetToken)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-tap-tight="true"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs font-semibold text-slate-200 hover:border-[#38BDF8]"
                  >
                    Open SVG Shield ↗
                  </a>
                </div>
              </div>

              {/* Wave U1: 3 Compact Action CTAs placed right below the proof */}
              {scoreVal > 0 && !vetoZero && (
                <div
                  data-testid="showcase-wiifm-strip"
                  aria-label="Recommended next steps"
                  className="mt-5 grid grid-cols-1 gap-2 border-t border-slate-800/70 pt-5 sm:grid-cols-3"
                >
                  {(cls !== "risky_caution" || isPublicWhale) && (
                    <Link
                      href={prefilledCreateHref}
                      data-testid="wiifm-split-escrow"
                      data-btn-tone="sky"
                      data-tap-tight="true"
                      className="inline-flex h-9 min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#38BDF8] bg-[#38BDF8] px-3 text-center text-xs font-bold text-[#06090F] transition hover:brightness-110"
                      style={{ backgroundColor: "#38BDF8", borderColor: "#38BDF8", color: "#06090F" }}
                    >
                      <WIIFMIconSvg kind="split" />
                      <span>Split in Escrow →</span>
                    </Link>
                  )}
                  <Link
                    href="/save"
                    data-testid="wiifm-tandasave"
                    data-tap-tight="true"
                    className="inline-flex h-9 min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/12 px-3 text-center text-xs font-bold text-[#38BDF8] transition hover:bg-[#38BDF8]/20"
                  >
                    <WIIFMIconSvg kind="save" />
                    <span>Earn on TandaSave →</span>
                  </Link>
                  <Link
                    href={signedIn ? "/save#tandariver" : "/profile#worldid-verify"}
                    data-testid="wiifm-tanda-verify"
                    data-tap-tight="true"
                    className="inline-flex h-9 min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/12 px-3 text-center text-xs font-bold text-[#38BDF8] transition hover:bg-[#38BDF8]/20"
                  >
                    <WIIFMIconSvg kind="tanda" />
                    <span>Verify &amp; Earn $TANDA →</span>
                  </Link>
                </div>
              )}

              {/* Secondary Utility & Receipt Bar */}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/learn"
                  data-tap-tight="true"
                  className="inline-flex h-9 min-h-[36px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-3.5 text-xs font-semibold text-slate-200 hover:border-sky-500"
                >
                  See the 60-Second Demo
                </Link>
                <a
                  href={bureauHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-tap-tight="true"
                  className="inline-flex h-9 min-h-[36px] items-center justify-center rounded-lg border border-[#60A5FA]/60 bg-[#172554] px-3.5 text-xs font-semibold text-[#93C5FD] hover:border-[#60A5FA]"
                >
                  Open Shareable Bureau Report ↗
                </a>
                {att && (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      data-tap-tight="true"
                      data-testid="showcase-copy-attestation"
                      onClick={() => void handleCopyAttestation()}
                      className="inline-flex h-9 min-h-[36px] items-center justify-center rounded-lg border border-sky-500/40 bg-slate-900 px-3.5 text-xs font-semibold text-sky-300 hover:border-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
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
                {/* CSO-P1-02a (card t_9d121251): Copy Verified Freelancer Escrow
                    Badge; gated strictly to B2+ (humanCap >= $250), PoH-verified,
                    non-caution and non-vetoed wallets (0-tx B1 burners never
                    render/copy). Zero $TANDA / fee vocabulary in this surface. */}
                {freelancerBadgeEligible ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="showcase-freelancer-badge">
                    <button
                      type="button"
                      data-testid="showcase-badge-copy"
                      onClick={() => {
                        const badgeAddr = subjectAddress;
                        const badgeMd = `[![TandaHBS](https://fluxnimbusai.com/api/trust-og?wallet=${encodeURIComponent(badgeAddr)})](https://fluxnimbusai.com/tandabill/trust/?wallet=${encodeURIComponent(badgeAddr)})`;
                        void navigator.clipboard?.writeText(badgeMd).catch(() => {});
                        setCopiedBadge("Badge copied ✓");
                        setTimeout(() => setCopiedBadge(""), 2200);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-emerald-500/40 bg-slate-900 px-4 text-xs font-semibold text-emerald-300 hover:border-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                    >
                      {copiedBadge || "Copy Verified Freelancer Escrow Badge"}
                    </button>
                    <div className="flex flex-wrap gap-1.5" data-testid="showcase-badge-chips">
                      <a
                        href={`https://t.me/share/url?url=${encodeURIComponent(`https://fluxnimbusai.com/tandabill/trust/?wallet=${encodeURIComponent(subjectHandle ?? subjectAddress)}`)}&text=${encodeURIComponent("Verified TandaHBS escrow standing receipt")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-tap-tight
                        data-testid="showcase-badge-telegram"
                        className="inline-flex h-8 items-center rounded-lg bg-[#3B82F6] px-2.5 text-[11px] font-semibold text-[#06090F]"
                      >
                        Telegram
                      </a>
                      <a
                        href={`https://twitter.com/intent/tweet?text=${encodeURIComponent("Verified TandaHBS escrow standing receipt")}&url=${encodeURIComponent(`https://fluxnimbusai.com/tandabill/trust/?wallet=${encodeURIComponent(subjectHandle ?? subjectAddress)}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-tap-tight
                        data-testid="showcase-badge-x"
                        className="inline-flex h-8 items-center rounded-lg bg-[#93C5FD] px-2.5 text-[11px] font-semibold text-[#0B0D12]"
                      >
                        X
                      </a>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </>
      )}

      {scanMode === "group" && (
        <section
          data-testid="group-check-panel"
          aria-label="Group Check: circle pre-check"
          className="mt-4 flex flex-col gap-3 border-t border-slate-800/70 pt-4"
        >
          <p className="text-xs leading-relaxed text-slate-400">
            Check 2-8 seats before you split: the circle roster evaluator
            scores every seat, the weakest-link cap and a readiness verdict
            for the whole group. Seats prefill from ?to=w1,w2,w3.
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
            data-btn-tone="sky"
            data-testid="group-check-run"
            disabled={groupBusy}
            onClick={() => void runGroupCheck(groupSeats, groupAmount)}
            className="inline-flex min-h-[45px] items-center justify-center rounded-xl bg-sky-500 px-4 text-xs font-bold text-[#06090F] transition hover:bg-sky-400 disabled:opacity-60"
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
                ) : (
                  <a
                    href={`/create?to=${encodeURIComponent(
                      groupResult.seats
                        .filter(
                          (s) =>
                            !(
                              walletAddress &&
                              s.address.toLowerCase() === walletAddress.toLowerCase()
                            ),
                        )
                        .map((s) => s.worldHandle || s.address)
                        .slice(0, 8)
                        .join(","),
                    )}&amount=${encodeURIComponent(prefillAmount)}${groupIncludeMe ? "" : "&includeMe=0"}`}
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

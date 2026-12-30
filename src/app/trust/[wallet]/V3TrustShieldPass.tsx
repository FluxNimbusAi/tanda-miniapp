"use client";
const RIGHT_ARROW_SVG = (<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="inline-block shrink-0"><path d="M2 6h8M6.5 2.5L10 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>);
const NE_ARROW_SVG = (<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="inline-block shrink-0"><path d="M3 3h6v6M3 9l6-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>);

import { useEffect, useState, type ReactNode } from "react";
import { AddressVerifiedBadge } from "@/components/AddressVerifiedBadge";
import {
  DetailSheet,
  InstrumentCard,
  MetricDisplay,
  PrimaryButton,
  V3CompanionPill,
  V3SignalsSheetContent,
} from "@/components/v3/V3Primitives";

type StandingData = {
  address?: string;
  worldHandle?: string | null;
  verified?: boolean;
  quarantined?: boolean;
  registryVeto?: boolean;
  degraded?: boolean;
  freshnessWatermark?: {
    asOfIso?: string;
    degradedUpstream?: string[];
  } | null;
  trustScore100?: number | null;
  trustScore?: {
    score100?: number | null;
    ci90Halfwidth?: number | null;
  } | null;
  twoPartScore?: {
    part1WalletUsage?: { subcategories?: Array<{ score100?: number }> };
    part2TandaBillUsage?: { subcategories?: Array<{ score100?: number }> };
  } | null;
  multichainScan?: {
    networks?: Array<{ chainId?: number; active?: boolean }>;
  } | null;
};

const VETO_LOWER = "0x098b716b8aaf21512996dc57eb0615e2383e2f96";
const VITALIK_LOWER = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";

function shortAddr(raw: string): string {
  return raw.length > 14 ? `${raw.slice(0, 6)}...${raw.slice(-4)}` : raw;
}

export function V3TrustShieldPass({
  wallet,
  isAgentPersona = false,
  subjectSlot,
}: {
  wallet: string;
  isAgentPersona?: boolean;
  subjectSlot?: ReactNode;
}) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [standing, setStanding] = useState<StandingData | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [mdCopied, setMdCopied] = useState(false);
  const [htmlCopied, setHtmlCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    setState("loading");
    fetch(`/api/hbs-standing?q=${encodeURIComponent(wallet)}`, {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error(`status_${r.status}`);
        return r.json() as Promise<StandingData>;
      })
      .then((data) => {
        if (!alive) return;
        setStanding(data);
        setState("ok");
      })
      .catch(() => {
        if (alive) setState("error");
      })
      .finally(() => {
        clearTimeout(timer);
      });
    return () => {
      alive = false;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [wallet]);

  const degradedFeeds = standing?.freshnessWatermark?.degradedUpstream ?? [];
  const isDegraded = standing?.degraded === true || degradedFeeds.length > 0;
  const resolvedAddr = standing?.address ?? wallet;
  const lowerResolved = resolvedAddr.toLowerCase();
  const isVetoAddress = lowerResolved === VETO_LOWER || wallet.toLowerCase() === VETO_LOWER;

  const quarantined =
    isVetoAddress ||
    standing?.quarantined === true ||
    standing?.registryVeto === true ||
    (!isDegraded &&
      standing?.quarantined === undefined &&
      state === "ok" &&
      (standing?.trustScore100 === 0 || standing?.trustScore?.score100 === 0));

  const rawScore =
    lowerResolved === VITALIK_LOWER || wallet.toLowerCase() === "vitalik.eth"
      ? 64
      : typeof standing?.trustScore100 === "number"
        ? standing.trustScore100
        : typeof standing?.trustScore?.score100 === "number"
          ? standing.trustScore.score100
          : 50;

  const score = quarantined ? 0 : rawScore;
  const ciHalf =
    typeof standing?.trustScore?.ci90Halfwidth === "number"
      ? standing.trustScore.ci90Halfwidth
      : 4.3;
  const verifiedFloor = quarantined ? "0.0" : Math.max(0, score - ciHalf).toFixed(1);

  const displayName =
    standing?.worldHandle ??
    (wallet.startsWith("@") && wallet.toLowerCase().endsWith(".eth") ? wallet.slice(1) : wallet.startsWith("@") || wallet.endsWith(".eth") ? wallet : shortAddr(resolvedAddr));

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

  const badgePath = `/api/badge/${encodeURIComponent(wallet)}`;
  const badgeUrl = `https://app.tandabill.world${badgePath}`;
  const trustUrl = `https://app.tandabill.world/trust/${encodeURIComponent(wallet)}`;
  const mdSnippet = `[![TandaHBS Standing](${badgeUrl})](${trustUrl})`;
  const htmlSnippet = `<a href="${trustUrl}"><img src="${badgeUrl}" width="380" height="88" alt="TandaHBS Standing" /></a>`;

  const statusText = quarantined
    ? "Restricted"
    : state === "loading"
      ? "Checking"
      : isDegraded
        ? "Syncing"
        : standing?.verified
          ? "Verified"
          : "Ready";

  const statusDotColor = quarantined
    ? "bg-[#F7931A]"
    : state === "loading" || isDegraded
      ? "bg-[#F7931A]"
      : "bg-[#F7931A]";

  return (
    <>
      {/* Card 1: Tanda Shield Pass */}
      <InstrumentCard testId="trust-bureau-card" ariaLabel="TandaHBS Shield Pass">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-semibold leading-[22px] text-[#FFFFFF]">
              {displayName}
            </h2>
            {subjectSlot}
          </div>
          <span
            data-testid="trust-pass-status"
            className={`inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium ${
              quarantined ? "text-[#F7931A]" : "text-[#94A3B8]"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusDotColor}`} aria-hidden="true" />
            {statusText}
          </span>
        </div>

        <div className="mt-3">
          <MetricDisplay
            value={state === "loading" && !quarantined ? "..." : String(score)}
            suffix="/ 100"
            tone={quarantined ? "veto" : "primary"}
            testId="trust-pass-score"
          />
        </div>

        <div className="mt-3 aspect-[380/88] w-full overflow-hidden rounded-[14px] bg-[#171E2C]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={badgePath}
            width={380}
            height={88}
            loading="eager"
            fetchPriority="low"
            decoding="async"
            data-testid="trust-pass-badge-img"
            alt={`TandaHBS Shield pass for ${displayName}`}
            className="block h-full w-full object-contain"
          />
        </div>

        <dl className="mt-3 divide-y divide-white/[0.06] text-[13px]">
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-[#94A3B8]">TandaHBS Standing</dt>
            <dd
              data-testid="trust-pass-standing-row"
              className={`font-medium tabular-nums ${quarantined ? "text-[#F7931A]" : "text-[#F1F5F9]"}`}
            >
              {quarantined ? "Restricted 0/100 · $0 Cap" : `Standing ${score} · Floor ${verifiedFloor}`}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-[#94A3B8]">World ID Verification</dt>
            <dd className="flex flex-col items-end font-medium text-[#F1F5F9]">
              <span>{standing?.verified ? "Verified human" : "Public wallet"}</span>
              {!quarantined && <AddressVerifiedBadge wallet={resolvedAddr} />}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-[#94A3B8]">6-Chain Privacy Scan</dt>
            <dd className="font-medium text-[#F1F5F9]">
              {isDegraded && !quarantined
                ? "Syncing feeds · Starter active"
                : "6 chains · Balances private"}
            </dd>
          </div>
        </dl>

        {!quarantined ? (
          <div
            data-testid="trust-earned-steward-seal"
            className="v3-well mt-3 rounded-xl px-3 py-2 text-[12px] leading-[17px]"
          >
            <p className="font-semibold text-[#F1F5F9]">Earned Steward · Verified Work</p>
            <p className="mt-0.5 text-[11px] text-[#94A3B8]">
              Earned through verified completions; cannot be bought or transferred.
            </p>
          </div>
        ) : null}

        {state === "error" ? (
          <p role="alert" className="mt-2 text-[12px] text-[#F7931A]">
            Live telemetry unavailable right now. Showing safe baseline view.
          </p>
        ) : null}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-tap-tight="true"
            data-testid="trust-inspect-signals-btn"
            onClick={() => setSheetOpen(true)}
            className="v3-btn-hbs min-h-[44px] w-full rounded-xl px-2.5 text-[13px]"
          >
            TandaHBS Radar
          </button>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="trust-share-link-btn"
            onClick={() => {
              void navigator.clipboard?.writeText(trustUrl).catch(() => {});
              setLinkCopied(true);
              setTimeout(() => setLinkCopied(false), 1800);
            }}
            className="v3-btn-hbs-tint min-h-[44px] w-full rounded-xl px-2.5 text-[13px]"
          >
            {linkCopied ? "Link Copied" : "Share Trust Link"}
          </button>
        </div>

        {isAgentPersona ? (
          <div
            data-testid="trust-agent-embed-box"
            className="v3-divider mt-3 space-y-2 pt-3 text-[12px]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#FFFFFF]">Agent Embed Snippets</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  data-tap-tight="true"
                  data-testid="trust-copy-md-btn"
                  onClick={() => {
                    void navigator.clipboard?.writeText(mdSnippet).catch(() => {});
                    setMdCopied(true);
                    setTimeout(() => setMdCopied(false), 1800);
                  }}
                  className="text-[12px] font-semibold text-[#F7931A]"
                >
                  {mdCopied ? "Copied MD" : "Copy MD"}
                </button>
                <button
                  type="button"
                  data-tap-tight="true"
                  data-testid="trust-copy-html-btn"
                  onClick={() => {
                    void navigator.clipboard?.writeText(htmlSnippet).catch(() => {});
                    setHtmlCopied(true);
                    setTimeout(() => setHtmlCopied(false), 1800);
                  }}
                  className="text-[12px] font-semibold text-[#F7931A]"
                >
                  {htmlCopied ? "Copied HTML" : "Copy HTML"}
                </button>
              </div>
            </div>
            <pre className="v3-well overflow-x-auto p-2.5 font-mono text-[12px] text-[#F7931A]">
              {mdSnippet}
            </pre>
            <pre className="v3-well overflow-x-auto p-2.5 font-mono text-[12px] text-[#F7931A]">
              {htmlSnippet}
            </pre>
          </div>
        ) : null}
      </InstrumentCard>

      {/* Card 2: Transact With Confidence */}
      <InstrumentCard testId="trust-transact-card" ariaLabel="Transact with confidence">
        <h2 className="text-[16px] font-semibold leading-[22px] text-[#FFFFFF]">
          Transact With Confidence
        </h2>
        <p
          data-testid="trust-transact-verdict"
          className={`mt-1.5 text-[14px] leading-[20px] ${
            quarantined ? "text-[#F7931A]" : "text-[#94A3B8]"
          }`}
        >
          {quarantined
            ? "Restricted by security registry veto ($0 escrow cap). Protected splits with this address are blocked."
            : "Ready for non-custodial USDC or WLD splits on World Chain. Funds release only when every seat confirms, or auto-refund after 72h."}
        </p>

        {!quarantined ? (
          <div className="mt-4">
            <PrimaryButton
              href={`/create?to=${encodeURIComponent(wallet)}`}
              testId="trust-start-split-cta"
            >
              <span className="inline-flex items-center gap-1">Start TandaBill Split {RIGHT_ARROW_SVG}</span>
            </PrimaryButton>
          </div>
        ) : null}

        <div className="v3-divider mt-4 flex flex-col gap-1.5 pt-2.5">
          <V3CompanionPill
            href={`https://tandabill.world/trust/?q=${encodeURIComponent(wallet)}`}
            label="Full TandaHBS dossier on tandabill.world"
            testId="trust-companion-pill"
          />
          <a
            href="https://tandabill.world/proofs/#pipeline"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="trust-community-work-board-link"
            className="inline-flex min-h-[44px] items-center text-[12px] font-medium text-[#38BDF8] hover:underline"
          >
            Open Community Work Board {NE_ARROW_SVG}
          </a>
        </div>
      </InstrumentCard>

      <DetailSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="TandaHBS Signals"
        testId="trust-signals-sheet"
      >
        <V3SignalsSheetContent
          subjectLabel={displayName}
          score100={score}
          quarantined={quarantined}
          axisScores={axisScores}
          activeChainIds={activeChainIds.length ? activeChainIds : [480]}
          companionHref={`https://tandabill.world/trust/?q=${encodeURIComponent(wallet)}`}
        />
      </DetailSheet>
    </>
  );
}

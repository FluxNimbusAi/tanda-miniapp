"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import type {
  FairnessAuditResult,
  HistoricInsightsResult,
  TrustAttestationEnvelope,
} from "@/lib/multichainTrustEngine";
import {
  verifyTrustAttestationClient,
  type AttestationVerificationResult,
  type CircleReadinessEvaluation,
} from "@/lib/trustCircleEvaluator";

export interface TrustDossierStudioProps {
  viewerAddress?: string | null;
  viewerUsername?: string | null;
}

type StudioTabId = "dossier" | "circle" | "verifier";

const TABS: ReadonlyArray<{ id: StudioTabId; label: string }> = [
  { id: "dossier", label: "Historic Dossier" },
  { id: "circle", label: "Circle Pre-Check" },
  { id: "verifier", label: "Receipt Verifier" },
];

type DossierStandingResponse = {
  address: string;
  worldHandle?: string | null;
  verified?: boolean;
  founderExcluded?: boolean;
  band: {
    id: string;
    label: string;
    humanCapUsdc: number;
    guestCapUsdc: number;
    hbaCapUsdc: number;
    effectiveCapUsdc?: number;
    standaloneCapUsdc?: number;
  };
  trustScore?: {
    score100: number;
    assurance01?: number;
    ci90Halfwidth?: number;
    classification: string;
    classificationLabel: string;
  };
  historicInsights?: HistoricInsightsResult;
  fairnessAudit?: FairnessAuditResult;
  trustAttestation?: TrustAttestationEnvelope;
  cautionIndicators?: Array<{
    id: string;
    severity: string;
    label: string;
    detail: string;
  }>;
  quota?: {
    dailyLimit: number;
    used24h: number;
    remaining24h: number;
    selfLookupExempt: boolean;
  };
  nextSteps?: string[];
  error?: string;
};

const EXAMPLE_WALLETS = [
  "0x1111111111111111111111111111111111111111",
  "0x2222222222222222222222222222222222222222",
].join("\n");

function formatVerdictLabel(verdict: CircleReadinessEvaluation["readinessVerdict"]): string {
  if (verdict === "ready_within_comfort") return "Ready Within Comfort";
  if (verdict === "milestone_split_recommended") return "Milestone Split Recommended";
  return "Caution Review Recommended";
}

function verdictBadgeClasses(verdict: CircleReadinessEvaluation["readinessVerdict"]): string {
  if (verdict === "ready_within_comfort") {
    return "border-emerald-500/40 bg-emerald-500/15 text-emerald-400";
  }
  if (verdict === "milestone_split_recommended") {
    return "border-sky-500/40 bg-sky-500/15 text-sky-500";
  }
  return "border-amber-500/40 bg-amber-500/15 text-amber-400";
}

export function TrustDossierStudio({
  viewerAddress = null,
  viewerUsername = null,
}: TrustDossierStudioProps) {
  const initialQuery = useMemo(() => {
    if (viewerUsername && viewerUsername.trim()) {
      return viewerUsername.startsWith("@") ? viewerUsername : `@${viewerUsername}`;
    }
    if (viewerAddress && /^0x[a-fA-F0-9]{40}$/.test(viewerAddress)) {
      return viewerAddress;
    }
    return "0x1111111111111111111111111111111111111111";
  }, [viewerAddress, viewerUsername]);

  const [activeTab, setActiveTab] = useState<StudioTabId>("dossier");
  const tabRefs = useRef<Partial<Record<StudioTabId, HTMLButtonElement | null>>>({});

  // Tab 1: Historic Dossier state
  const [dossierQuery, setDossierQuery] = useState<string>(initialQuery);
  const [dossier, setDossier] = useState<DossierStandingResponse | null>(null);
  const [dossierLoading, setDossierLoading] = useState<boolean>(false);
  const [dossierError, setDossierError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string>("");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyLastMsgRef = useRef<string>("");

  // Tab 2: Circle Pre-Check state
  const [circleWalletsText, setCircleWalletsText] = useState<string>(() =>
    viewerAddress && /^0x[a-fA-F0-9]{40}$/.test(viewerAddress)
      ? `${viewerAddress}\n0x2222222222222222222222222222222222222222`
      : EXAMPLE_WALLETS,
  );
  const [billTotalUsdc, setBillTotalUsdc] = useState<string>("150");
  const [circleResult, setCircleResult] = useState<CircleReadinessEvaluation | null>(null);
  const [circleLoading, setCircleLoading] = useState<boolean>(false);
  const [circleError, setCircleError] = useState<string | null>(null);

  // Tab 3: Receipt Verifier state
  const [verifierJson, setVerifierJson] = useState<string>("");
  const [verification, setVerification] = useState<AttestationVerificationResult | null>(null);
  const [verifierHint, setVerifierHint] = useState<string>("");

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function fetchDossier(queryText: string) {
    const trimmed = queryText.trim();
    if (!trimmed) {
      setDossierError("Enter a 0x wallet address or World @username.");
      return;
    }
    setDossierLoading(true);
    setDossierError(null);
    try {
      const res = await fetch(`/api/hbs-standing?q=${encodeURIComponent(trimmed)}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as DossierStandingResponse;
      if (!res.ok) {
        setDossierError(json.error ?? "Unable to scan wallet standing right now.");
        return;
      }
      setDossier(json);
    } catch {
      setDossierError("Network issue while fetching TandaHBS standing.");
    } finally {
      setDossierLoading(false);
    }
  }

  useEffect(() => {
    void fetchDossier(initialQuery);
  }, [initialQuery]);

  function activateTab(tabId: StudioTabId, moveFocus: boolean) {
    setActiveTab(tabId);
    const btn = tabRefs.current[tabId];
    if (btn) {
      if (moveFocus) btn.focus();
      if (typeof btn.scrollIntoView === "function") {
        btn.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      activateTab(TABS[nextIdx].id, true);
    }
  }

  async function handleCopyReceipt() {
    if (!dossier?.trustAttestation) return;
    const serialized = JSON.stringify(dossier.trustAttestation, null, 2);
    const reportStatus = (ok: boolean) => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      let msg = ok ? "Copied" : "Copy failed";
      if (msg === copyLastMsgRef.current) msg += "\u00A0";
      copyLastMsgRef.current = msg;
      setCopyStatus(msg);
      copyTimerRef.current = setTimeout(() => setCopyStatus(""), 2000);
    };

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(serialized);
        reportStatus(true);
        return;
      }
      throw new Error("clipboard_unavailable");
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
  }

  async function handleCircleSubmit() {
    const seats = circleWalletsText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const total = Number(billTotalUsdc);
    if (seats.length < 2 || seats.length > 8) {
      setCircleError("Enter between 2 and 8 participant wallets or @usernames.");
      return;
    }
    if (!Number.isFinite(total) || total <= 0 || total > 1_000_000) {
      setCircleError("Enter a bill total between 0.01 and 1,000,000 USDC.");
      return;
    }
    setCircleLoading(true);
    setCircleError(null);
    try {
      const res = await fetch("/api/trust-circle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallets: seats, billTotalUsdc: total }),
      });
      const json = (await res.json()) as CircleReadinessEvaluation & { error?: string };
      if (!res.ok) {
        setCircleError(json.error ?? "Circle evaluation failed.");
        return;
      }
      setCircleResult(json);
    } catch {
      setCircleError("Network issue while evaluating circle roster.");
    } finally {
      setCircleLoading(false);
    }
  }

  function handleLoadCurrentReceipt() {
    if (!dossier?.trustAttestation) {
      setVerifierHint("Scan a wallet in Historic Dossier first to load an envelope.");
      return;
    }
    const raw = JSON.stringify(dossier.trustAttestation, null, 2);
    setVerifierJson(raw);
    setVerification(verifyTrustAttestationClient(raw));
    setVerifierHint("Loaded active EIP-712 TrustAttestation from Historic Dossier.");
  }

  function handleVerifyReceipt() {
    setVerification(verifyTrustAttestationClient(verifierJson));
    setVerifierHint("Verified envelope digest and EIP-712 domain against canonical JSON.");
  }

  function handleSimulateTamper() {
    const sourceText =
      verifierJson.trim() ||
      (dossier?.trustAttestation ? JSON.stringify(dossier.trustAttestation, null, 2) : "");
    if (!sourceText) {
      setVerifierHint("Load or paste an attestation envelope before running a tamper check.");
      return;
    }
    try {
      const cloned = JSON.parse(sourceText) as Record<string, unknown>;
      const td =
        (cloned.typedData as Record<string, unknown> | undefined) ??
        (cloned.typed_data as Record<string, unknown> | undefined);
      const msg = td?.message as Record<string, unknown> | undefined;
      if (msg) {
        const cur = typeof msg.score100 === "number" ? msg.score100 : 50;
        msg.score100 = cur === 99 ? 98 : 99;
      } else {
        cloned.tamperedField = "modified_score";
      }
      const nextRaw = JSON.stringify(cloned, null, 2);
      setVerifierJson(nextRaw);
      setVerification(verifyTrustAttestationClient(nextRaw));
      setVerifierHint("Modified score100 without re-signing digestSha256; digest mismatch surfaced below.");
    } catch {
      setVerifierHint("Current input is not valid JSON; load a clean envelope first.");
    }
  }

  const scoreValue = dossier?.trustScore?.score100 ?? null;
  const ciHalfwidth = dossier?.trustScore?.ci90Halfwidth ?? null;
  const assurancePct =
    dossier?.trustScore?.assurance01 !== undefined
      ? Math.round(dossier.trustScore.assurance01 * 100)
      : null;

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4" data-testid="trust-dossier-studio">
      <section className="shield-rim rounded-2xl p-4" aria-label="TandaHBS Trust Studio overview">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-micro font-semibold uppercase tracking-wider text-sky-500">
              TandaHBS Wallet Trust Scan · EIP-712 Oracle v3
            </p>
            <h1 className="text-title font-bold text-foreground">
              Historic Dossier &amp; Circle Pre-Check
            </h1>
          </div>
          <span className="rounded-full border border-card-edge bg-surface-2 px-3 py-1 text-micro font-semibold text-sky-500">
            $0.00 MVP Fee · Non-Punitive
          </span>
        </div>
        <p className="mt-1.5 text-body text-slate-400">
          Inspect multi-chain wallet cadence, bounded confidence intervals, canonical PSTI band ceilings,
          2–8 seat circle readiness, and client-side EIP-712 receipt authenticity.
        </p>
      </section>

      {/* Accessible WAI-ARIA Tablist (Modern Web Guidance) */}
      <div
        role="tablist"
        aria-label="TandaHBS Trust Studio sections"
        className="grid grid-cols-3 gap-1.5 border-b border-line"
      >
        {TABS.map((tab, idx) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`trust-tab-${tab.id}`}
              data-testid={`trust-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`trust-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => activateTab(tab.id, false)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`relative min-h-[44px] px-1.5 py-2 text-center text-xs sm:text-body font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                selected
                  ? "text-sky-500 after:absolute after:inset-x-2 after:bottom-0 after:border-b-2 after:border-sky-500"
                  : "text-slate-400 hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Historic Dossier */}
      <section
        role="tabpanel"
        id="trust-panel-dossier"
        data-testid="trust-panel-dossier"
        aria-labelledby="trust-tab-dossier"
        hidden={activeTab !== "dossier"}
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
      >
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void fetchDossier(dossierQuery);
          }}
        >
          <div className="flex-1">
            <label htmlFor="trust-dossier-query" className="block text-label font-semibold text-foreground">
              Wallet address or World @username
            </label>
            <input
              id="trust-dossier-query"
              data-testid="trust-dossier-input"
              type="text"
              value={dossierQuery}
              onChange={(e) => setDossierQuery(e.target.value)}
              placeholder="@username or 0x..."
              className="mt-1 min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-body text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            />
          </div>
          <button
            type="submit"
            data-testid="trust-dossier-submit"
            disabled={dossierLoading}
            className="min-h-[44px] rounded-xl border border-card-edge bg-surface-2 px-4 py-2 text-body font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:opacity-60"
          >
            {dossierLoading ? "Scanning..." : "Run Trust Scan"}
          </button>
        </form>

        {dossierError ? (
          <div
            role="alert"
            data-testid="trust-dossier-error"
            className="rounded-xl border border-action-edge bg-surface-2 p-3 text-body text-rose-500"
          >
            {dossierError}
          </div>
        ) : null}

        {dossier ? (
          <div className="flex flex-col gap-3" data-testid="trust-dossier-results">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase tracking-wider text-slate-400">
                  Trust Score &amp; 90% CI
                </p>
                <p className="mt-1 text-display font-bold text-sky-500 money">
                  {scoreValue ?? "--"}
                  <span className="text-body font-normal text-slate-400">
                    {ciHalfwidth !== null ? ` ± ${ciHalfwidth.toFixed(1)}` : ""}
                  </span>
                </p>
                <p className="text-label text-slate-400">
                  {dossier.trustScore?.classificationLabel ?? "Baseline"}
                  {assurancePct !== null ? ` · Assurance ${assurancePct}%` : ""}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase tracking-wider text-slate-400">
                  Canonical Band &amp; Caps
                </p>
                <p className="mt-1 text-title font-bold text-foreground">
                  {dossier.band.id} · {dossier.band.label}
                </p>
                <p className="text-label text-slate-400 money">
                  Human ${dossier.band.humanCapUsdc.toLocaleString("en-US")} · Guest $
                  {dossier.band.guestCapUsdc.toLocaleString("en-US")} · Agent $
                  {dossier.band.hbaCapUsdc.toLocaleString("en-US")}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase tracking-wider text-slate-400">
                  Permit2 &amp; Cadence
                </p>
                <p className="mt-1 text-body font-semibold text-foreground">
                  {dossier.historicInsights?.permit2Hygiene.label ?? "Permit2 Checked"}
                </p>
                <p className="text-label text-slate-400">
                  {dossier.historicInsights?.archetypeLabel ?? "Clean Slate"} · Hill chains{" "}
                  {dossier.historicInsights?.hillEffectiveChains ?? 0}
                </p>
              </div>
            </div>

            {dossier.historicInsights ? (
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-body font-bold text-foreground">Historic Narrative &amp; Permit2 Hygiene</h2>
                  <span className="text-micro text-slate-400">
                    {dossier.historicInsights.accountArchitecture} · {dossier.historicInsights.steadinessLabel}
                  </span>
                </div>
                <p className="mt-1 text-body text-slate-400">{dossier.historicInsights.narrative}</p>
                <p className="mt-1 text-label text-slate-400">
                  {dossier.historicInsights.permit2Hygiene.detail}
                </p>
              </div>
            ) : null}

            {dossier.fairnessAudit ? (
              <div className="rounded-xl border border-line bg-surface-2 p-3" data-testid="trust-fairness-ledger">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-body font-bold text-foreground">
                    Fairness Guarantees ({dossier.fairnessAudit.activeProtections.length} Protections)
                  </h2>
                  <span className="text-micro text-emerald-400">
                    Floor {dossier.fairnessAudit.dignityFloorScore}/100 · No Paid Boosts
                  </span>
                </div>
                <p className="mt-1 text-label text-sky-500">
                  Next unlock ({dossier.fairnessAudit.nextBandUnlock.nextBandId}):{" "}
                  {dossier.fairnessAudit.nextBandUnlock.summary}
                </p>
                <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {dossier.fairnessAudit.activeProtections.map((prot) => (
                    <li
                      key={prot.id}
                      className="rounded-lg border border-line bg-surface p-2 text-label text-slate-400"
                    >
                      <span className="font-semibold text-foreground">{prot.label}: </span>
                      {prot.detail}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {dossier.cautionIndicators && dossier.cautionIndicators.length > 0 ? (
              <div className="rounded-xl border border-amber-500/40 bg-surface-2 p-3">
                <h2 className="text-body font-bold text-amber-400">Active Caution Indicators</h2>
                <ul className="mt-1.5 flex flex-col gap-1.5">
                  {dossier.cautionIndicators.map((c) => (
                    <li key={c.id} className="text-label text-slate-400">
                      <span className="font-semibold text-amber-400">{c.label} ({c.severity}): </span>
                      {c.detail}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {dossier.trustAttestation ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-2 p-3">
                <button
                  type="button"
                  data-testid="copy-attestation-button"
                  onClick={() => void handleCopyReceipt()}
                  className="min-h-[44px] rounded-xl border border-card-edge bg-surface px-4 py-2 text-body font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                >
                  Copy Signed Receipt
                </button>
                <span
                  role="status"
                  aria-live="polite"
                  data-testid="copy-attestation-status"
                  className="text-label font-semibold text-emerald-400"
                >
                  {copyStatus}
                </span>
                <span className="ml-auto text-micro text-slate-400 font-mono">
                  digest {dossier.trustAttestation.digestSha256.slice(0, 14)}…
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Tab 2: Circle Pre-Check */}
      <section
        role="tabpanel"
        id="trust-panel-circle"
        data-testid="trust-panel-circle"
        aria-labelledby="trust-tab-circle"
        hidden={activeTab !== "circle"}
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
      >
        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor="circle-wallets-input" className="block text-label font-semibold text-foreground">
              Circle participant seats (2–8 addresses or @usernames, one per line)
            </label>
            <textarea
              id="circle-wallets-input"
              data-testid="circle-wallets-input"
              rows={4}
              value={circleWalletsText}
              onChange={(e) => setCircleWalletsText(e.target.value)}
              className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-body font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="sm:w-48">
              <label htmlFor="circle-bill-total" className="block text-label font-semibold text-foreground">
                Bill total (USDC)
              </label>
              <input
                id="circle-bill-total"
                data-testid="circle-bill-total-input"
                type="number"
                min="1"
                max="1000000"
                step="1"
                value={billTotalUsdc}
                onChange={(e) => setBillTotalUsdc(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-body text-foreground money focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              />
            </div>

            <button
              type="button"
              data-testid="circle-evaluate-button"
              disabled={circleLoading}
              onClick={() => void handleCircleSubmit()}
              className="min-h-[44px] rounded-xl border border-card-edge bg-surface-2 px-4 py-2 text-body font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:opacity-60"
            >
              {circleLoading ? "Evaluating Circle..." : "Evaluate Circle Standing"}
            </button>

            <Link
              href="/create"
              data-cta
              data-testid="circle-create-cta"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-body font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              Start Split at /create
            </Link>
          </div>
        </div>

        {circleError ? (
          <div
            role="alert"
            data-testid="circle-error"
            className="rounded-xl border border-action-edge bg-surface-2 p-3 text-body text-rose-500"
          >
            {circleError}
          </div>
        ) : null}

        {circleResult ? (
          <div className="flex flex-col gap-3" data-testid="circle-results">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3">
              <div>
                <p className="text-micro uppercase tracking-wider text-slate-400">
                  Circle Readiness Score
                </p>
                <p className="text-display font-bold text-sky-500 money">
                  {circleResult.readinessScore100}/100
                </p>
              </div>
              <span
                data-testid="circle-verdict-badge"
                className={`rounded-full border px-3 py-1 text-label font-semibold ${verdictBadgeClasses(circleResult.readinessVerdict)}`}
              >
                {formatVerdictLabel(circleResult.readinessVerdict)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase text-slate-400">Independent Seats</p>
                <p className="mt-1 text-body font-bold text-foreground money">
                  {circleResult.effectiveIndependentSeats} / {circleResult.seatCount}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase text-slate-400">Weakest-Link Cap</p>
                <p className="mt-1 text-body font-bold text-foreground money">
                  ${circleResult.weakestLinkCapUsdc.toLocaleString("en-US")} USDC
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase text-slate-400">Milestone Plan</p>
                <p className="mt-1 text-body font-bold text-foreground money">
                  {circleResult.suggestedMilestoneCount} x ${circleResult.suggestedMilestoneUsdc.toFixed(2)} USDC
                </p>
              </div>
            </div>

            <ul className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface-2 p-3">
              {circleResult.recommendations.map((rec, i) => (
                <li key={i} className="text-label text-slate-400">
                  {rec}
                </li>
              ))}
            </ul>

            <div className="flex flex-col gap-2">
              {circleResult.seats.map((seat) => (
                <div
                  key={`${seat.slot}-${seat.address}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3 text-label"
                >
                  <div>
                    <p className="font-semibold text-foreground">
                      Seat {seat.slot}: {seat.worldHandle ?? `${seat.address.slice(0, 10)}…${seat.address.slice(-4)}`}
                    </p>
                    <p className="text-slate-400">
                      {seat.bandId} · Score {seat.score100} (LB90 {seat.lowerBound90}) · Cap $
                      {seat.humanCapUsdc.toLocaleString("en-US")} USDC
                    </p>
                  </div>
                  <span
                    className={
                      seat.cautionCount > 0 ? "font-semibold text-amber-400" : "font-semibold text-emerald-400"
                    }
                  >
                    {seat.cautionCount > 0 ? `${seat.cautionCount} caution` : "Clear"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* Tab 3: Receipt Verifier */}
      <section
        role="tabpanel"
        id="trust-panel-verifier"
        data-testid="trust-panel-verifier"
        aria-labelledby="trust-tab-verifier"
        hidden={activeTab !== "verifier"}
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
      >
        <div>
          <label htmlFor="receipt-verifier-input" className="block text-label font-semibold text-foreground">
            EIP-712 TrustAttestation JSON envelope
          </label>
          <textarea
            id="receipt-verifier-input"
            data-testid="verifier-json-input"
            rows={7}
            value={verifierJson}
            onChange={(e) => setVerifierJson(e.target.value)}
            placeholder='{"schema":"tandahbs-eip712-attestation/v3", ...}'
            className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-label font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="verifier-verify-button"
            onClick={handleVerifyReceipt}
            className="min-h-[44px] rounded-xl border border-card-edge bg-surface-2 px-3.5 py-2 text-body font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            Verify Receipt
          </button>
          <button
            type="button"
            data-testid="verifier-load-button"
            onClick={handleLoadCurrentReceipt}
            className="min-h-[44px] rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-body font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            Load Current Receipt
          </button>
          <button
            type="button"
            data-testid="verifier-tamper-button"
            onClick={handleSimulateTamper}
            className="min-h-[44px] rounded-xl border border-action-edge bg-surface-2 px-3.5 py-2 text-body font-semibold text-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            Simulate Tamper Check
          </button>
        </div>

        {verifierHint ? (
          <p className="text-label text-slate-400" data-testid="verifier-hint">
            {verifierHint}
          </p>
        ) : null}

        {verification ? (
          <div
            data-testid="verifier-results"
            className={`flex flex-col gap-2 rounded-xl border p-3 ${
              verification.valid ? "border-emerald-500/40 bg-surface-2" : "border-action-edge bg-surface-2"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p
                data-testid="verifier-validity-label"
                className={`text-body font-bold ${
                  verification.valid ? "text-emerald-400" : "text-rose-500"
                }`}
              >
                {verification.valid
                  ? "Authentic EIP-712 Receipt Verified"
                  : verification.tampered
                    ? "Tampered or Digest Mismatch Detected"
                    : "Receipt Not Valid"}
              </p>
              <span className="text-micro text-slate-400">
                {verification.expired ? "Expired" : `TTL ${verification.remainingTtlSec}s`}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-label text-slate-400">
              <p>
                Subject: <span className="font-mono text-foreground">{verification.subject ?? "unknown"}</span>
              </p>
              <p>
                Band / Score:{" "}
                <span className="font-semibold text-foreground">
                  {verification.bandId ?? "--"} · {verification.score100 ?? "--"}
                </span>
              </p>
              <p>
                Digest match:{" "}
                <span className="font-semibold text-foreground">
                  {verification.digestMatch ? "Match" : "Mismatch"}
                </span>
              </p>
              <p>
                Chains decoded:{" "}
                <span className="font-semibold text-foreground">
                  {verification.activeChains.length > 0
                    ? verification.activeChains.map((c) => c.name).join(", ")
                    : "None"}
                </span>
              </p>
            </div>

            <p className="text-label text-slate-400">
              Cautions decoded:{" "}
              {verification.decodedCautions.length > 0
                ? verification.decodedCautions.join(", ")
                : "None"}
            </p>
            {verification.reasons.length > 0 ? (
              <p className="text-label text-rose-500" data-testid="verifier-reasons">
                Reasons: {verification.reasons.join(", ")}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}

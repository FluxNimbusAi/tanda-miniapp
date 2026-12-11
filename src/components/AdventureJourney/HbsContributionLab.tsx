"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  deriveHbsProfile,
  HBS_BANDS,
  type HbsActorClass,
  type HbsBandId,
} from "@/lib/hbsBand";
import type {
  CeFrictionTopic,
  CeLocale,
  SymbioticKaizenItem,
} from "@/lib/ceKaizenAirlock";

export interface SavedPassportReceipt {
  receiptId: string;
  reaction: string;
  persona: string;
  createdAtIso: string;
  eligibility: string;
}

interface HbsContributionLabProps {
  locale?: CeLocale;
  savedReceipts: readonly SavedPassportReceipt[];
  onSimulatedGrowth?: () => void;
  onJumpToKaizenIdea?: (topic: CeFrictionTopic) => void;
}

const ACTOR_LABELS: Record<HbsActorClass, { short: string; note: string }> = {
  verified_human: {
    short: "Verified Human",
    note: "World ID verified · B1 ($50) to B5 ($15,000) · 1.00x Phase-1 River recognition",
  },
  guest_bistander: {
    short: "Guest / BiStander",
    note: "Zero-shame open access ($25-$500 cap) · 0.40x provisional credit unlocks retroactively",
  },
  hba_sponsored: {
    short: "Sponsored HBA",
    note: "Bounded human mandate ($0 on B1-B2 · $150 B3 · $750 B4 · $2,500 B5)",
  },
  standalone_bot: {
    short: "Solo Bot",
    note: "Unverified autonomous rail · $250 permanent ceiling · 0.0 River weight",
  },
};

const BAND_PRESET_STATES: Record<
  HbsBandId,
  {
    settledBills: number;
    distinctCounterparties: number;
    cleanEpochs: number;
    earnedStandingUsdc: number;
  }
> = {
  B1: { settledBills: 0, distinctCounterparties: 0, cleanEpochs: 0, earnedStandingUsdc: 0 },
  B2: { settledBills: 3, distinctCounterparties: 2, cleanEpochs: 2, earnedStandingUsdc: 400 },
  B3: { settledBills: 10, distinctCounterparties: 4, cleanEpochs: 4, earnedStandingUsdc: 2200 },
  B4: { settledBills: 25, distinctCounterparties: 8, cleanEpochs: 8, earnedStandingUsdc: 6500 },
  B5: { settledBills: 60, distinctCounterparties: 15, cleanEpochs: 16, earnedStandingUsdc: 18500 },
};

const LAB_TITLES: Record<CeLocale, string> = {
  en: "Grow Your TandaHBS & Contribution Path",
  es: "Crece tu TandaHBS y Camino de Aporte",
  pt: "Evolua seu TandaHBS e Contribuicoes",
  id: "Tingkatkan TandaHBS & Jalur Kontribusi",
};

export function HbsContributionLab({
  locale = "en",
  savedReceipts,
  onSimulatedGrowth,
  onJumpToKaizenIdea,
}: HbsContributionLabProps) {
  const [actorClass, setActorClass] = useState<HbsActorClass>("verified_human");
  const [settledBills, setSettledBills] = useState<number>(0);
  const [distinctCounterparties, setDistinctCounterparties] = useState<number>(0);
  const [cleanEpochs, setCleanEpochs] = useState<number>(0);
  const [earnedStandingUsdc, setEarnedStandingUsdc] = useState<number>(0);
  const [victimSelfRescueRefunds, setVictimSelfRescueRefunds] = useState<number>(0);

  const [queueBusy, setQueueBusy] = useState<boolean>(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [liveQueue, setLiveQueue] = useState<{
    submissions: number;
    prEligibleCount: number;
    hbsSimCount: number;
    items: SymbioticKaizenItem[];
  } | null>(null);
  const [passportCopyStatus, setPassportCopyStatus] = useState<string | null>(null);

  const profile = useMemo(
    () =>
      deriveHbsProfile({
        actorClass,
        settledBills,
        cleanEpochs,
        distinctCounterparties,
        earnedStandingUsdc,
        victimSelfRescueRefunds,
        mandate:
          actorClass === "hba_sponsored"
            ? {
                active: true,
                mandateCapUsdc: 2500,
                rolling24hRemainingUsdc: 5000,
                concurrentSplits: 1,
              }
            : null,
      }),
    [
      actorClass,
      settledBills,
      cleanEpochs,
      distinctCounterparties,
      earnedStandingUsdc,
      victimSelfRescueRefunds,
    ],
  );

  const nextBandInfo = useMemo(() => {
    if (actorClass === "standalone_bot" && profile.band.order >= 2) {
      return "Standalone bots permanently cap at $250 USDC (B2). Add a human sponsor mandate to unlock higher caps.";
    }
    const nextSpec = HBS_BANDS.find((b) => b.order === profile.band.order + 1);
    if (!nextSpec) {
      return "Top B5 tier active ($15,000 Human / $500 Guest ceiling). Continue honest peer settlements and stewardship.";
    }
    const needBills = Math.max(0, nextSpec.minSettledBills - settledBills);
    const needPeers = Math.max(0, nextSpec.minCounterparties - distinctCounterparties);
    const needEpochs = Math.max(0, nextSpec.minCleanEpochs - cleanEpochs);
    return `Next milestone ${nextSpec.id} (${nextSpec.label} · $${nextSpec.humanCapUsdc.toLocaleString("en-US")} Human / $${nextSpec.guestCapUsdc} Guest): ${needBills} more settled splits, ${needPeers} more distinct peers, ${needEpochs} more clean epochs.`;
  }, [actorClass, profile.band.order, settledBills, distinctCounterparties, cleanEpochs]);

  function applyPreset(bandId: HbsBandId) {
    const preset = BAND_PRESET_STATES[bandId];
    setSettledBills(preset.settledBills);
    setDistinctCounterparties(preset.distinctCounterparties);
    setCleanEpochs(preset.cleanEpochs);
    setEarnedStandingUsdc(preset.earnedStandingUsdc);
    onSimulatedGrowth?.();
  }

  function simulateSplit() {
    setSettledBills((prev) => prev + 1);
    setDistinctCounterparties((prev) => prev + 1);
    setCleanEpochs((prev) => prev + 1);
    setEarnedStandingUsdc((prev) => prev + 350);
    onSimulatedGrowth?.();
  }

  function simulateA4SelfRescue() {
    setVictimSelfRescueRefunds((prev) => prev + 1);
    onSimulatedGrowth?.();
  }

  async function loadSymbioticQueue() {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const res = await fetch("/api/ce-kaizen", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        totals?: {
          submissions?: number;
          prEligibleCount?: number;
          hbsSimCount?: number;
        };
        symbioticKaizenQueue?: SymbioticKaizenItem[];
      } | null;
      if (!res.ok || !data?.totals) {
        setQueueError("Could not load live /api/ce-kaizen digest right now.");
        return;
      }
      setLiveQueue({
        submissions: Number(data.totals.submissions ?? 0),
        prEligibleCount: Number(data.totals.prEligibleCount ?? 0),
        hbsSimCount: Number(data.totals.hbsSimCount ?? 0),
        items: Array.isArray(data.symbioticKaizenQueue) ? data.symbioticKaizenQueue.slice(0, 4) : [],
      });
    } catch {
      setQueueError("Network error reading live Kaizen hotspots.");
    } finally {
      setQueueBusy(false);
    }
  }

  async function copyPassportSummary() {
    const latest = savedReceipts[0];
    if (!latest) return;
    const summary = [
      "TandaBill CE & Contribution Passport",
      `Latest Receipt: ${latest.receiptId}`,
      `Persona: ${latest.persona} | Eligibility: ${latest.eligibility}`,
      `Total Saved Receipts: ${savedReceipts.length}`,
      `Simulated Standing Preview: ${profile.band.id} (${profile.band.label}) · $${profile.effectiveCapUsdc} cap`,
      "Portal: https://fluxnimbusai.com/tandabill/rewards/#contribute",
    ].join("\n");
    try {
      await navigator.clipboard?.writeText(summary);
      setPassportCopyStatus(`Copied passport proof (${latest.receiptId}) to clipboard.`);
    } catch {
      setPassportCopyStatus(`Ready to share: ${latest.receiptId}`);
    }
  }

  return (
    <details
      data-testid="cyoa-hbs-growth-lab"
      className="mt-3 rounded-xl border border-sky-500/35 bg-neutral-950/75 px-3 py-1"
    >
      <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-sky-200">
        <span>{LAB_TITLES[locale]} · B1 ($50) to B5 ($15,000)</span>
        <span className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] text-sky-200">
          {profile.band.id} · ${profile.effectiveCapUsdc.toLocaleString("en-US")}
        </span>
      </summary>

      <div className="flex flex-col gap-3 pb-3 pt-1">
        <div
          data-testid="cyoa-hbs-sim-panel"
          className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-3"
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
            Interactive TandaHBS Pathfinder
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-neutral-300">
            Test how honest settlements with unique friends grow per-bill comfort caps under Positive-Sum Trust Inequality and [A4] 72h rescue immunity.
          </p>

          <div
            role="group"
            aria-label="Choose actor class"
            className="mt-2 grid grid-cols-2 gap-1.5"
          >
            {(["verified_human", "guest_bistander", "hba_sponsored", "standalone_bot"] as const).map(
              (cls) => {
                const selected = actorClass === cls;
                return (
                  <button
                    key={cls}
                    type="button"
                    data-testid={`cyoa-hbs-actor-${cls}`}
                    aria-pressed={selected}
                    onClick={() => setActorClass(cls)}
                    className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition-colors ${
                      selected
                        ? "border-sky-400 bg-sky-400 text-slate-950 font-bold"
                        : "border-neutral-700 bg-neutral-950 text-neutral-200 hover:border-sky-400/60"
                    }`}
                  >
                    {ACTOR_LABELS[cls].short}
                  </button>
                );
              },
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-neutral-300">{ACTOR_LABELS[actorClass].note}</p>

          <div
            role="group"
            aria-label="Simulate TandaHBS milestone"
            className="mt-2 grid grid-cols-5 gap-1"
          >
            {HBS_BANDS.map((band) => {
              const active = profile.band.id === band.id;
              return (
                <button
                  key={band.id}
                  type="button"
                  data-testid={`cyoa-hbs-preset-${band.id}`}
                  aria-pressed={active}
                  onClick={() => applyPreset(band.id)}
                  className={`min-h-[44px] rounded-lg border px-1 font-mono text-[11px] font-bold transition-colors ${
                    active
                      ? "border-emerald-400 bg-emerald-400 text-slate-950"
                      : "border-neutral-700 bg-neutral-950 text-neutral-200 hover:border-emerald-400/60"
                  }`}
                >
                  {band.id}
                </button>
              );
            })}
          </div>

          <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            <button
              type="button"
              data-testid="cyoa-hbs-add-split"
              onClick={simulateSplit}
              className="min-h-[44px] rounded-xl bg-sky-500 px-3 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400"
            >
              +1 Settled Split &amp; New Peer
            </button>
            <button
              type="button"
              data-testid="cyoa-hbs-test-a4"
              onClick={simulateA4SelfRescue}
              className="min-h-[44px] rounded-xl border border-amber-400/50 bg-amber-500/10 px-3 text-xs font-semibold text-amber-200 transition-colors hover:border-amber-300"
            >
              +1 72h Self-Rescue ([A4] Test)
            </button>
          </div>

          <div
            data-testid="cyoa-hbs-readout"
            role="status"
            className="mt-2 rounded-xl border border-neutral-800 bg-neutral-950/85 p-2.5 text-[11px]"
          >
            <div className="flex flex-wrap items-center justify-between gap-1 font-mono">
              <span className="font-bold text-emerald-300">
                {profile.band.id} · {profile.band.label}
              </span>
              <span className="font-bold text-sky-300 tabular-nums">
                Comfort Cap: ${profile.effectiveCapUsdc.toLocaleString("en-US")} USDC
              </span>
            </div>
            <p className="mt-1 font-mono text-[10px] text-neutral-300 tabular-nums">
              {settledBills} settled · {distinctCounterparties} peers · {cleanEpochs} clean epochs
            </p>
            <p className="mt-1 text-neutral-300">
              Positive-Sum Trust: unlocked escrow caps stay strictly below earned cooperative standing (${earnedStandingUsdc.toLocaleString("en-US")} simulated).
            </p>
            {victimSelfRescueRefunds > 0 && (
              <p
                data-testid="cyoa-hbs-a4-proof"
                className="mt-1.5 rounded-lg border border-emerald-500/35 bg-emerald-950/35 px-2 py-1 text-emerald-200"
              >
                [A4] Zero-Penalty Exit Verified: {profile.a4.victimRefundCount} self-rescue refund(s) · ${profile.a4.standingPenaltyUsdc} standing penalty · {profile.a4.epochPenalty} epoch penalty
              </p>
            )}
            <p data-testid="cyoa-hbs-next-band" className="mt-1.5 text-sky-200">
              {nextBandInfo}
            </p>
          </div>
        </div>

        <div
          data-testid="cyoa-contribution-lanes"
          className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-3"
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            4 Verified Paths to Earn TandaHBS
          </p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex flex-col justify-between gap-2 rounded-xl border border-neutral-800 bg-neutral-950/70 p-2.5 text-[11px]">
              <div>
                <p className="font-bold text-neutral-100">1. Settle Multi-Friend Splits</p>
                <p className="mt-0.5 text-neutral-300">
                  65% concave peer work + 20% peer diversity (self-loops net to ~0).
                </p>
              </div>
              <Link
                href="/create?preset=micro"
                data-testid="cyoa-contrib-split-cta"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Start 0.01 USDC Split -&gt;
              </Link>
            </div>

            <div className="flex flex-col justify-between gap-2 rounded-xl border border-neutral-800 bg-neutral-950/70 p-2.5 text-[11px]">
              <div>
                <p className="font-bold text-neutral-100">2. Ship UX &amp; Code Kaizen</p>
                <p className="mt-0.5 text-neutral-300">
                  Submit a 12+ char note below. Merged fixes earn PR-verified credit (0 raw click pts).
                </p>
              </div>
              <button
                type="button"
                data-testid="cyoa-launch-kaizen-idea"
                onClick={() => onJumpToKaizenIdea?.("hbs-progression")}
                className="min-h-[44px] rounded-xl bg-sky-500 px-3 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                Draft PR-Eligible Idea
              </button>
            </div>

            <div className="flex flex-col justify-between gap-2 rounded-xl border border-neutral-800 bg-neutral-950/70 p-2.5 text-[11px]">
              <div>
                <p className="font-bold text-neutral-100">3. Public-Good Stewardship</p>
                <p className="mt-0.5 text-neutral-300">
                  5% stewardship credit for settling ready splits or helping expired groups self-rescue.
                </p>
              </div>
              <Link
                href="/bills"
                data-testid="cyoa-contrib-steward-cta"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-700 bg-neutral-900 px-3 text-xs font-semibold text-sky-200 hover:border-sky-400"
              >
                Stewardship Quests (/bills) -&gt;
              </Link>
            </div>

            <div className="flex flex-col justify-between gap-2 rounded-xl border border-neutral-800 bg-neutral-950/70 p-2.5 text-[11px]">
              <div>
                <p className="font-bold text-neutral-100">4. Contributions Portal</p>
                <p className="mt-0.5 text-neutral-300">
                  98% Community River / 2% POL / 0% Founder Phase-1 Shadow Ledger transparency.
                </p>
              </div>
              <a
                href="https://fluxnimbusai.com/tandabill/rewards/#contribute"
                target="_blank"
                rel="noreferrer"
                data-testid="cyoa-contrib-portal-cta"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 text-xs font-semibold text-sky-200 hover:border-sky-300"
              >
                Open Contributions Portal ↗
              </a>
            </div>
          </div>
        </div>

        <div
          data-testid="cyoa-live-kaizen-board"
          className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-3 text-[11px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-neutral-100">
              Live Symbiotic Kaizen Queue &amp; Contribution Passport
            </span>
            <button
              type="button"
              data-testid="cyoa-load-live-queue"
              disabled={queueBusy}
              onClick={() => void loadSymbioticQueue()}
              className="min-h-[44px] rounded-xl border border-sky-500/45 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:border-sky-300 disabled:opacity-50"
            >
              {queueBusy ? "Loading Hotspots..." : "Refresh Live Queue"}
            </button>
          </div>

          {queueError && (
            <p role="status" className="mt-1.5 text-amber-300">
              {queueError}
            </p>
          )}

          {liveQueue && (
            <div data-testid="cyoa-live-queue-summary" className="mt-2 space-y-1 text-neutral-300">
              <p className="font-mono text-[10px] text-sky-200 tabular-nums">
                {liveQueue.submissions} pulses · {liveQueue.prEligibleCount} PR-eligible · {liveQueue.hbsSimCount} HBS sims
              </p>
              {liveQueue.items.length === 0 ? (
                <p className="text-emerald-300">0 open friction hotspots right now.</p>
              ) : (
                <ul className="space-y-1">
                  {liveQueue.items.map((item) => (
                    <li key={item.key} className="rounded-lg border border-neutral-800 bg-neutral-950/75 px-2.5 py-1.5">
                      <span className="font-mono font-bold text-sky-300">{item.key}</span> ({item.frictionCount}) -&gt;{" "}
                      <span className="text-neutral-200">{item.targetAppSurface}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {savedReceipts.length > 0 && (
            <div className="mt-2.5 flex flex-col gap-1.5 border-t border-neutral-800 pt-2">
              <button
                type="button"
                data-testid="cyoa-copy-receipt-proof"
                onClick={() => void copyPassportSummary()}
                className="min-h-[44px] w-full rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:border-emerald-300"
              >
                Copy Contribution Passport Proof ({savedReceipts[0].receiptId})
              </button>
              {passportCopyStatus && (
                <p data-testid="cyoa-passport-copy-status" role="status" className="text-emerald-300">
                  {passportCopyStatus}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </details>
  );
}

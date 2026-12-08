"use client";

import { useEffect, useMemo, useState } from "react";
import {
  GUEST_BISTANDER_CEILING_USDC,
  HBS_BANDS,
  STANDALONE_BOT_CEILING_USDC,
  assessBillComfort,
  deriveHbsProfile,
  type HbsActorClass,
  type HbsHistoryInput,
} from "@/lib/hbsBand";

export interface HbsTrustCardProps {
  variant?: "profile" | "create";
  verified?: boolean;
  initialClass?: HbsActorClass;
  history?: Partial<HbsHistoryInput>;
  billTotalUsdc?: number | null;
}

type UiClassChoice = "verified_human" | "guest_bistander" | "hba_sponsored";

const DEFAULT_HISTORY_BY_CLASS: Record<UiClassChoice, Omit<HbsHistoryInput, "actorClass">> = {
  verified_human: {
    settledBills: 0,
    cleanEpochs: 0,
    distinctCounterparties: 0,
    earnedStandingUsdc: 120,
    victimSelfRescueRefunds: 0,
  },
  guest_bistander: {
    settledBills: 25,
    cleanEpochs: 8,
    distinctCounterparties: 8,
    earnedStandingUsdc: 2500,
    victimSelfRescueRefunds: 1,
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

export function HbsTrustCard({
  variant = "profile",
  verified = false,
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

  const profile = useMemo(() => {
    const base = DEFAULT_HISTORY_BY_CLASS[selectedClass];
    const mergedMandate =
      selectedClass === "hba_sponsored"
        ? {
            ...(history?.mandate ?? base.mandate!),
            revoked: hbaRevoked,
          }
        : undefined;
    return deriveHbsProfile({
      actorClass: selectedClass,
      settledBills: history?.settledBills ?? base.settledBills,
      cleanEpochs: history?.cleanEpochs ?? base.cleanEpochs,
      distinctCounterparties:
        history?.distinctCounterparties ?? base.distinctCounterparties,
      earnedStandingUsdc: history?.earnedStandingUsdc ?? base.earnedStandingUsdc,
      victimSelfRescueRefunds:
        history?.victimSelfRescueRefunds ?? base.victimSelfRescueRefunds,
      initiatedDefaults: history?.initiatedDefaults ?? 0,
      mandate: mergedMandate,
    });
  }, [selectedClass, hbaRevoked, history]);

  const comfort = useMemo(() => {
    if (effectiveBillTotal === null || !Number.isFinite(effectiveBillTotal) || effectiveBillTotal <= 0) {
      return null;
    }
    return assessBillComfort(profile, effectiveBillTotal);
  }, [profile, effectiveBillTotal]);

  const rootTestId =
    variant === "create" ? "hbs-trust-card-create" : "hbs-trust-card-profile";

  return (
    <article
      data-testid={rootTestId}
      className="shield-rim rounded-2xl bg-neutral-900/60 p-4 text-neutral-200"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-neutral-100">
          TandaHBS comfort &amp; safety caps
        </h2>
        <span
          data-testid="hbs-active-band"
          className="inline-flex items-center rounded-full border border-[#1E6FD9]/60 bg-[#1E6FD9]/15 px-2.5 py-0.5 text-xs font-medium text-sky-300"
        >
          {profile.band.id} · {profile.band.label} · up to $
          {profile.effectiveCapUsdc.toLocaleString("en-US")} USDC
        </span>
      </header>

      <div
        role="group"
        aria-label="TandaHBS participant class"
        className="mt-3 flex flex-wrap gap-2"
      >
        <button
          type="button"
          data-testid="hbs-class-verified"
          aria-pressed={selectedClass === "verified_human"}
          onClick={() => {
            setUserPickedClass(true);
            setSelectedClass("verified_human");
          }}
          className={`min-h-[44px] rounded-full border px-3 text-xs font-medium transition-colors ${
            selectedClass === "verified_human"
              ? "border-[#1E6FD9] bg-[#1E6FD9]/20 text-sky-200"
              : "border-neutral-700 bg-neutral-950/60 text-neutral-300"
          }`}
        >
          Verified Human
        </button>
        <button
          type="button"
          data-testid="hbs-class-guest"
          aria-pressed={selectedClass === "guest_bistander"}
          onClick={() => {
            setUserPickedClass(true);
            setSelectedClass("guest_bistander");
          }}
          className={`min-h-[44px] rounded-full border px-3 text-xs font-medium transition-colors ${
            selectedClass === "guest_bistander"
              ? "border-[#1E6FD9] bg-[#1E6FD9]/20 text-sky-200"
              : "border-neutral-700 bg-neutral-950/60 text-neutral-300"
          }`}
        >
          Guest / BiStander
        </button>
        <button
          type="button"
          data-testid="hbs-class-hba"
          aria-pressed={selectedClass === "hba_sponsored"}
          onClick={() => {
            setUserPickedClass(true);
            setHbaRevoked(false);
            setSelectedClass("hba_sponsored");
          }}
          className={`min-h-[44px] rounded-full border px-3 text-xs font-medium transition-colors ${
            selectedClass === "hba_sponsored"
              ? "border-[#1E6FD9] bg-[#1E6FD9]/20 text-sky-200"
              : "border-neutral-700 bg-neutral-950/60 text-neutral-300"
          }`}
        >
          Bounded HBA
        </button>
      </div>

      <p data-testid="hbs-class-summary" className="mt-3 text-xs leading-relaxed text-neutral-300">
        {selectedClass === "verified_human" && (
          <>
            Verified Humans span B1–B5 from $50 up to $15,000 USDC per bill, gated by
            earned on-chain closes. Cold start begins calmly at B1 ($50) with zero judgment.
          </>
        )}
        {selectedClass === "guest_bistander" && (
          <>
            Guest / BiStander friends split freely with zero judgment and equal escrow
            safety. Unverified wallets scale across $25 / $100 / $300 / $500 / $500 up to a
            hard ${GUEST_BISTANDER_CEILING_USDC} USDC per-bill ceiling.
          </>
        )}
        {selectedClass === "hba_sponsored" && (
          <>
            Bounded Human-Backed Agents operate strictly inside{" "}
            <code>min(mandate, band, rolling 24h / n)</code> (standalone bots cap permanently
            at ${STANDALONE_BOT_CEILING_USDC} USDC). Sponsor revoke drops the active agent cap
            to $0 instantly.
          </>
        )}
      </p>

      {selectedClass === "hba_sponsored" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="hbs-hba-revoke-toggle"
            aria-pressed={hbaRevoked}
            onClick={() => setHbaRevoked((prev) => !prev)}
            className="min-h-[44px] rounded-full border border-neutral-700 bg-neutral-950/70 px-3 text-xs font-medium text-neutral-200"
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

      <p data-testid="hbs-a4-safety" className="mt-2 text-xs leading-relaxed text-neutral-400">
        Positive Sum Trust Inequality: every cap stays strictly below earned history. All
        seats settle non-custodially via <code>claimSettlement()</code>, and using the 72h{" "}
        <code>refundExpired()</code> self-rescue carries zero TandaHBS penalty.
      </p>

      <details
        data-testid="hbs-band-details"
        className="mt-3 rounded-xl border border-neutral-800 bg-neutral-950/60 px-3 py-1"
      >
        <summary className="flex min-h-[44px] cursor-pointer items-center justify-between text-xs font-semibold text-sky-300">
          <span>Compare B1–B5 TandaHBS caps across all 3 classes</span>
          <span aria-hidden className="text-neutral-500">
            ↓
          </span>
        </summary>
        <div className="overflow-x-auto pb-2">
          <table className="mt-1 w-full border-collapse text-left text-[11px] text-neutral-300">
            <thead>
              <tr className="border-b border-neutral-800 text-neutral-400">
                <th className="py-1.5 pr-2 font-medium">Band</th>
                <th className="py-1.5 pr-2 font-medium">Verified Human</th>
                <th className="py-1.5 pr-2 font-medium">Guest / BiStander</th>
                <th className="py-1.5 font-medium">Bounded HBA</th>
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
            Standalone bots without a verified human sponsor cap permanently at $
            {STANDALONE_BOT_CEILING_USDC} USDC. Unverified Guests saturate at $
            {GUEST_BISTANDER_CEILING_USDC} USDC with identical escrow safety.
          </p>
        </div>
      </details>
    </article>
  );
}

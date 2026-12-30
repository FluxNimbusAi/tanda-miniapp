"use client";

import Link from "next/link";
import { useState } from "react";
import {
  InstrumentCard,
  MetricDisplay,
  SegmentedControl,
} from "@/components/v3/V3Primitives";

export interface TryDinnerTableHeroProps {
  isAgentPersona?: boolean;
  onStartSafePractice?: () => void;
  practiceHref?: string;
  headingLevel?: "h1" | "h2";
  topSlot?: React.ReactNode;
}

type BeatKey = "escrow" | "confirm" | "settle";

const BEATS: Record<BeatKey, { title: string; detail: string; amount: string }> = {
  escrow: {
    title: "1. Escrow $30",
    detail: "Each person signs a 5-minute (300s) exact-share Permit2 authorization for their $10 share at $0.00 fee.",
    amount: "30.00",
  },
  confirm: {
    title: "2. Confirm or 72h Refund",
    detail: "Confirm seats together, or auto-refund unfilled shares after 72 hours.",
    amount: "10.00",
  },
  settle: {
    title: "3. Settle & claim",
    detail: "Confirmed funds release directly to the host with an on-chain receipt.",
    amount: "30.00",
  },
};

const BEAT_OPTIONS = [
  { value: "escrow" as const, label: "1. Escrow", testId: "try-beat-escrow" },
  { value: "confirm" as const, label: "2. Confirm", testId: "try-beat-confirm" },
  { value: "settle" as const, label: "3. Settle", testId: "try-beat-settle" },
];

export function TryDinnerTableHero({
  isAgentPersona = false,
  onStartSafePractice,
  practiceHref = "/create?preset=micro&amount=0.01",
  headingLevel = "h2",
  topSlot,
}: TryDinnerTableHeroProps) {
  const [beat, setBeat] = useState<BeatKey>("escrow");
  const [glassBoxOpen, setGlassBoxOpen] = useState<boolean>(isAgentPersona);
  const HeadingTag = headingLevel;
  const active = BEATS[beat];

  return (
    <InstrumentCard testId="try-dinner-table-hero" ariaLabel="Interactive practice table">
      {topSlot ? <div className="mb-4">{topSlot}</div> : null}
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#94A0B8]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#EC4899]" aria-hidden="true" />
          Practice table · No real funds required
        </p>
      </div>

      <div className="mt-3">
        <MetricDisplay value={active.amount} prefix="$" suffix="USDC" tone="primary" />
      </div>

      <div className="mt-4">
        <SegmentedControl
          options={BEAT_OPTIONS}
          value={beat}
          onChange={setBeat}
          ariaLabel="Practice split steps"
          testId="try-beat-control"
        />
      </div>

      <div className="mt-4 space-y-1">
        <HeadingTag
          id="try-dinner-table-heading"
          className="text-[16px] font-semibold leading-[22px] tracking-[-0.01em] text-[#FFFFFF]"
        >
          {active.title}
        </HeadingTag>
        <p className="text-[14px] leading-[20px] text-[#94A3B8]">
          {active.detail}
        </p>
      </div>

      <div className="mt-4">
        {onStartSafePractice ? (
          <button
            type="button"
            data-testid="try-safe-practice-cta"
            onClick={onStartSafePractice}
            className="v3-btn-pink-tint inline-flex min-h-[48px] w-full items-center justify-center rounded-xl text-[13px]"
          >
            Try $0.01 TandaBill Split →
          </button>
        ) : (
          <Link
            href={practiceHref}
            data-testid="try-safe-practice-cta"
            className="v3-btn-pink-tint inline-flex min-h-[48px] w-full items-center justify-center rounded-xl text-[13px]"
          >
            Try $0.01 TandaBill Split →
          </Link>
        )}
      </div>

      <div className="v3-well mt-4 px-3 py-1">
        <button
          type="button"
          data-tap-tight="true"
          aria-expanded={glassBoxOpen}
          data-testid="try-glass-box-toggle"
          onClick={() => setGlassBoxOpen((prev) => !prev)}
          className="flex min-h-[36px] w-full items-center justify-between border-0 bg-transparent text-left text-[12px] font-medium text-[#94A3B8] hover:text-[#FFFFFF]"
        >
          <span>Protocol parameters</span>
          <span className="font-semibold text-[#FFFFFF]">{glassBoxOpen ? "Hide" : "Show"}</span>
        </button>

        {glassBoxOpen && (
        <dialog open={glassBoxOpen} aria-label="Protocol parameters" data-testid="try-glass-box-dialog" className="v3-detail-sheet" onClick={(e) => { if (e.target === e.currentTarget) setGlassBoxOpen(false); }}>
          <div className="mb-3 flex items-center justify-between gap-2"><span className="text-[14px] font-semibold text-[#FFFFFF]">Protocol parameters</span><button type="button" data-tap-tight="true" onClick={() => setGlassBoxOpen(false)} className="min-h-[36px] rounded-lg px-3 text-[12px] font-semibold text-[#F1F5F9]">Close</button></div>
          <div
            data-testid="try-glass-box-panel"
            className="space-y-1.5 border-0 pb-2 text-[12px] leading-[18px] text-[#94A3B8]"
          >
<p>
              Whitepaper v3.6.1: 60% Build & Kaizen, 15% Diverse Escrow, and 25% Active Stewardship off-chain recognition.
              Phase 2 TANDA remains unlaunched and held under human review, $0 transferable token today.
            </p>
            <p>
              5-minute (300s) exact-share Permit2 authorization, 1h settlement hold, and auto-refunds after 72h if unfilled.
            </p>
          </div>
        </dialog>
      )}
      </div>
    </InstrumentCard>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";

export interface TryDinnerTableHeroProps {
  isAgentPersona?: boolean;
  onStartSafePractice?: () => void;
  practiceHref?: string;
  headingLevel?: "h1" | "h2";
}

const VERIFIED_PATHS = [
  {
    title: "Run a $0.01 practice split",
    detail: "Test the live World Chain flow with one cent prefilled before dinner.",
  },
  {
    title: "Approve only your exact share",
    detail: "Short 5-minute Permit2 bounds lock your exact seat total with no open allowances.",
  },
  {
    title: "Direct host settlement on final seat",
    detail: "Once every seat funds escrow, settlement releases straight to the recipient.",
  },
  {
    title: "72-hour self-rescue protection",
    detail: "If anyone stalls, reclaim your own deposit after 72 hours with zero penalty.",
  },
] as const;

export function TryDinnerTableHero({
  isAgentPersona = false,
  onStartSafePractice,
  practiceHref = "/create?preset=micro&amount=0.01",
  headingLevel = "h2",
}: TryDinnerTableHeroProps) {
  const [glassBoxOpen, setGlassBoxOpen] = useState<boolean>(isAgentPersona);
  const HeadingTag = headingLevel;

  return (
    <section
      data-testid="try-dinner-table-hero"
      aria-labelledby="try-dinner-table-heading"
      className="tb-v3-card w-full space-y-5"
    >
      <header className="space-y-1.5">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#38BDF8]">
          <span className="h-2 w-2 rounded-full bg-[#10B981]" aria-hidden="true" />
          Live on World Chain · 480
        </p>
        <HeadingTag
          id="try-dinner-table-heading"
          className="text-[17px] font-semibold leading-snug tracking-tight text-[#F8FAFC]"
        >
          Split the tab without getting stuck holding the bill.
        </HeadingTag>
        <p className="text-[13px] leading-snug text-[#8B95A8]">
          Lock exact shares at $0.00 fee. Settle together or self-rescue after 72 hours.
        </p>
      </header>

      {onStartSafePractice ? (
        <button
          type="button"
          data-cta=""
          data-testid="try-safe-practice-cta"
          onClick={onStartSafePractice}
          className="flex min-h-[48px] w-full items-center justify-center rounded-full bg-[#EC4899] px-5 text-sm font-bold text-[#070B14] transition hover:brightness-110"
        >
          Try Safe $0.01 Practice Split
        </button>
      ) : (
        <Link
          href={practiceHref}
          data-cta=""
          data-testid="try-safe-practice-cta"
          className="flex min-h-[48px] w-full items-center justify-center rounded-full bg-[#EC4899] px-5 text-center text-sm font-bold text-[#070B14] transition hover:brightness-110"
        >
          Try Safe $0.01 Practice Split
        </Link>
      )}

      <ol className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
        {VERIFIED_PATHS.map((item, idx) => (
          <li key={item.title} className="flex items-start gap-3 py-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/[0.06] font-mono text-xs font-bold tabular-nums text-[#38BDF8]">
              {idx + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-[#F8FAFC]">{item.title}</p>
              <p className="text-[12px] leading-snug text-[#8B95A8]">{item.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="border-t border-white/[0.06] pt-2">
        <button
          type="button"
          data-tap-tight="true"
          aria-expanded={glassBoxOpen}
          data-testid="try-glass-box-toggle"
          onClick={() => setGlassBoxOpen((prev) => !prev)}
          className="flex min-h-[44px] w-full items-center justify-between text-left text-xs font-medium text-[#8B95A8] transition hover:text-[#F8FAFC]"
        >
          <span>Inspect Glass-Box Invariants</span>
          <span className="font-mono text-[#38BDF8]">
            {glassBoxOpen ? "Hide" : "Expand"}
          </span>
        </button>

        {glassBoxOpen && (
          <div
            data-testid="try-glass-box-panel"
            className="space-y-2 pb-1 text-[12px] leading-snug text-[#8B95A8]"
          >
            <p>
              TandaNomics v3.1 (Phase 1): 40% Kaizen, 35% Diverse Escrow, and 25% TandaSave off-chain recognition pools.
              Phase 2 token contracts remain PAUSED_NO_GO with $0 extractable market value today.
            </p>
            <p>
              Single-bill 300s Permit2 bounds, 1-hour settlement hold, pull-claim payouts, and unpausable 72-hour refundExpired() rescue.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

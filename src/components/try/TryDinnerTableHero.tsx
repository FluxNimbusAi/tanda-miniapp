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
    detail: "Test the live World Chain 480 flow with one cent prefilled before using it at dinner.",
  },
  {
    title: "Approve only your exact share",
    detail: "Short 5-minute Permit2 bounds lock your exact seat total without open-ended wallet allowances.",
  },
  {
    title: "Direct host settlement on final seat",
    detail: "Once the final seat funds escrow, settlement releases straight to the recipient with zero custody middlemen.",
  },
  {
    title: "72-hour self-rescue protection",
    detail: "If someone stalls, any funded participant can reclaim their own deposit after 72 hours with zero standing penalty.",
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
      className="obsidian-glass w-full space-y-5 rounded-2xl border border-slate-400/15 bg-[#0D1526]/95 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] sm:p-5"
    >
      <header className="space-y-2">
        <span className="inline-block rounded-full border border-sky-400/25 bg-sky-400/10 px-3 py-1 font-mono text-[11px] font-semibold text-sky-300">
          Live on World Chain · 480
        </span>
        <HeadingTag
          id="try-dinner-table-heading"
          className="text-xl font-semibold leading-snug tracking-tight text-slate-50 sm:text-2xl"
        >
          Split the tab without getting stuck holding the bill.
        </HeadingTag>
        <p className="text-sm leading-relaxed text-slate-300">
          Everyone locks their share up front in non-custodial escrow at a $0.00 fee.
          When every seat is funded, settlement clears on-chain. If a group stalls, you pull your own funds back.
        </p>
      </header>

      {onStartSafePractice ? (
        <button
          type="button"
          data-testid="try-safe-practice-cta"
          onClick={onStartSafePractice}
          className="obsidian-btn-primary flex min-h-[48px] w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold transition"
        >
          Try Safe $0.01 Practice Split
        </button>
      ) : (
        <Link
          href={practiceHref}
          data-testid="try-safe-practice-cta"
          className="obsidian-btn-primary flex min-h-[48px] w-full items-center justify-center rounded-xl px-4 py-3 text-center text-sm font-semibold transition"
        >
          Try Safe $0.01 Practice Split
        </Link>
      )}

      <div className="obsidian-tonal-well space-y-3 rounded-2xl border border-slate-400/10 bg-[#070B14]/75 p-4">
        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          4 Verified Paths on Chain 480
        </h3>
        <ol className="space-y-3">
          {VERIFIED_PATHS.map((item, idx) => (
            <li key={item.title} className="flex items-start gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-sky-400/25 bg-[#0D1526] font-mono text-xs font-bold tabular-nums text-sky-300">
                {idx + 1}
              </span>
              <div className="min-w-0 text-sm">
                <p className="font-medium text-slate-100">{item.title}</p>
                <p className="text-xs leading-relaxed text-slate-400">{item.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="rounded-2xl border border-slate-400/15 bg-[#070B14]/90">
        <button
          type="button"
          aria-expanded={glassBoxOpen}
          data-testid="try-glass-box-toggle"
          onClick={() => setGlassBoxOpen((prev) => !prev)}
          className="flex min-h-[44px] w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-slate-300 transition hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
        >
          <span>Inspect Glass-Box Invariants &amp; Provenance</span>
          <span className="font-mono text-slate-400">
            {glassBoxOpen ? "Hide" : "Expand"}
          </span>
        </button>

        {glassBoxOpen && (
          <div
            data-testid="try-glass-box-panel"
            className="space-y-3 border-t border-slate-400/10 px-4 py-4 text-xs leading-relaxed text-slate-400"
          >
            <div>
              <p className="font-semibold text-slate-200">TandaNomics v3.1 (Phase 1 Recognition)</p>
              <p>
                40% Kaizen, 35% Diverse Escrow, and 25% TandaSave off-chain recognition pools.
                Phase 2 token contracts remain PAUSED_NO_GO with $0 extractable market value today.
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-200">Zero-Custody Guarantees</p>
              <p>
                Single-bill 300s Permit2 bounds, 1-hour settlement hold, pull-claim payouts,
                and unpausable 72-hour refundExpired() rescue at a $0.00 fee.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

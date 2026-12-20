"use client";

import { useState } from "react";

// SHIP B (owner 3-hour directive): live TandaSave Reserves segmented view inside
// /bills — replaces the dead design/tandasave.html mock with real Next.js UI.
// Honest mechanics only: no invented balances, no APY promises, no paid yield
// boosts (World App policy). Economics: 0% fee on principal while reserves
// accumulate; 5% fee applies only to Phase-2 yield earned, disclosed pre-sign.
const PHASES = [
  {
    id: "p1",
    label: "Phase 1 — Reserves Accumulate",
    status: "live",
    detail:
      "USDC & WLD reserves pool into a non-custodial, multi-sig-held balance. Funds never leave your control: the pool contract holds them, and every withdrawal path runs through your signatures.",
  },
  {
    id: "p2",
    label: "Phase 2 — MultiSig Yield Routing",
    status: "planned",
    detail:
      "Idle reserves route through audited MultiSig vault strategies at the vault reported rate, non custodial. Zero paid boosts per World App policy: any rate comes from protocol mechanics only, never from purchased placement.",
  },
  {
    id: "p3",
    label: "Phase 3 — Community Distribution",
    status: "planned",
    detail:
      "Yield accrues to the TandaSave contributor pool as $TANDA PoC credit — community-gift mechanics, never a checkout fee. Checkout settlement stays 100% USDC & WLD escrow.",
  },
];

export function TandaSaveReserves() {
  const [segment, setSegment] = useState<"splits" | "reserves">("reserves");
  return (
    <section
      data-testid="tandasave-reserves-section"
      className="mt-6 rounded-2xl border border-line bg-surface-2/60 p-4"
      aria-label="TandaSave Reserves"
    >
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="TandaSave segments">
        <button
          type="button"
          role="tab"
          aria-selected={segment === "splits"}
          data-testid="tandasave-tab-splits"
          onClick={() => setSegment("splits")}
          className={`min-h-[44px] rounded-full px-3 text-xs font-semibold ${
            segment === "splits"
              ? "border border-sky-500/50 bg-sky-500/15 text-sky-300"
              : "border border-slate-600/60 bg-background text-slate-400"
          }`}
        >
          Active Splits
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={segment === "reserves"}
          data-testid="tandasave-tab-reserves"
          onClick={() => setSegment("reserves")}
          className={`min-h-[44px] rounded-full px-3 text-xs font-semibold ${
            segment === "reserves"
              ? "border border-emerald-400/50 bg-emerald-400/15 text-emerald-300"
              : "border border-slate-600/60 bg-background text-slate-400"
          }`}
        >
          TandaSave Reserves
        </button>
      </div>

      {segment === "splits" ? (
        <div data-testid="tandasave-splits-panel" className="mt-3 space-y-2">
          <p className="text-sm text-slate-200">Your escrowed splits live above.</p>
          <p className="text-xs opacity-70">
            Active Splits keep the TandaBill contract: held safely per bill until settled or
            auto-refunded after 72h. TandaSave reserves are a separate, non-custodial pool.
          </p>
        </div>
      ) : (
        <div data-testid="tandasave-reserves-panel" className="mt-3 space-y-3">
          <h3 className="text-sm font-semibold text-slate-100">
            TandaSave Reserves — non-custodial USDC & WLD
          </h3>
          {PHASES.map((p) => (
            <div
              key={p.id}
              data-testid={`tandasave-phase-${p.id}`}
              className="rounded-xl border border-slate-700/50 bg-background/60 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-100">{p.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    p.status === "live"
                      ? "border border-emerald-400/50 bg-emerald-400/15 text-emerald-300"
                      : "border border-slate-600/60 bg-background text-slate-400"
                  }`}
                >
                  {p.status === "live" ? "Live mechanics view" : "Planned · not live"}
                </span>
              </div>
              <p className="mt-1 text-xs opacity-80">{p.detail}</p>
            </div>
          ))}
          <p className="text-[11px] opacity-70">
            0% fee on principal while reserves accumulate; the 5% fee applies only to vault reported rate gains in Phase 2 (MultiSig routing, non custodial), disclosed before you sign and never conflated with TandaBill&apos;s
            zero-fee escrow. 0 paid boosts per World App policy.
          </p>
        </div>
      )}
    </section>
  );
}
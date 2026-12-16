"use client";

// TandaRiverShowcase — the 4th Pillar: $TANDA · TandaRiver community token.
// AI-designed, AI-governed, non-crypto-bro. TFH Store Review safe: zero presale/ICO,
// zero paid score boosts, $0 checkout fee. Same Obsidian Black / Neon Pink (#FF3B9A) /
// Baby Blue (#38BDF8) / Bitcoin Orange (#F7931A) card language as TandaSave · Earn.
//
// Pull-claim only (never push-airdropped); unclaimed/forfeited burn deflationarily;
// TandaHBS reward benefits drop instantly on wash/spam/exploit (asymmetric anti-gaming).

import { useState } from "react";
import { AddressVerifiedBadge } from "@/components/AddressVerifiedBadge";

const PINK = "#FF3B9A";
const BABY_BLUE = "#38BDF8";
const ORANGE = "#F7931A";

type Tab = "claim" | "earn" | "fairness";

function Metric({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent: string }) {
  return (
    <div className="rounded-xl p-3" style={{ border: "1px solid #26262e", background: "#141419" }}>
      <p className="text-[10px] uppercase tracking-wide" style={{ color: "#8a8a93" }}>{label}</p>
      <p className="mt-1 text-sm font-bold" style={{ color: accent }}>{value}</p>
      {sub && <p className="mt-0.5 text-[10px]" style={{ color: "#6a6a73" }}>{sub}</p>}
    </div>
  );
}

export function TandaRiverShowcase({ address }: { address?: string | null }) {
  const [tab, setTab] = useState<Tab>("claim");
  // Pull-claimable PoC balance: "0 $TANDA · Next epoch" until claimed; never push-airdropped.
  const claimable = "0 $TANDA";
  const claimSub = "Next epoch";

  return (
    <section
      id="tandariver"
      data-testid="tandariver-showcase"
      className="mt-4 scroll-mt-4 rounded-2xl border border-line p-4"
      style={{ background: "#0B0B0F" }}
      aria-label="$TANDA TandaRiver Showcase"
    >
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-bold" style={{ color: "#F5F5F7" }}>$TANDA · TandaRiver</h2>
        <AddressVerifiedBadge wallet={address} />
      </div>
      {!address && (
        <p className="mt-1 text-[10px]" style={{ color: "#6a6a73" }}>
          Browse freely; connect World ID any time to check your ENS & TandaHBS standing.
        </p>
      )}
      <p className="mt-1 text-[11px]" style={{ color: "#8a8a93" }}>
        AI-designed, AI-governed community token — mined by Proof-of-Contribution, pull-claimed, deflationary. Zero presale, zero paid boosts, $0 checkout fee.
      </p>

      {/* 2x2 metric grid */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Metric label="Claimable $TANDA" value={claimable} sub={claimSub} accent="#34D399" />
        <Metric label="River Standing" value="Band 1 · Active" sub="Live TandaHBS reward eligibility" accent={BABY_BLUE} />
        <Metric label="Kaizen & PoC Score" value="Verified receipts" sub="Feedback + diverse-circle stewardship" accent={ORANGE} />
        <Metric label="Supply Model" value="33,000,000 fixed cap" sub="PoC Mined · Pull-Claim · Deflationary" accent={BABY_BLUE} />
      </div>

      {/* 3 interactive tabs */}
      <div role="tablist" aria-label="TandaRiver actions" className="mt-4 flex gap-2">
        {([["claim","Claim $TANDA"],["earn","Earn via Kaizen"],["fairness","Fairness & Tokenomics"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`tandariver-tab-${k}`} data-tap-tight
            onClick={() => setTab(k)}
            className="min-h-[34px] flex-1 rounded-lg px-2 text-[11px] font-bold"
            style={tab === k ? { background: "#38BDF8", color: "#0B0B0F" } : { border: "1px solid #26262e", background: "#141419", color: "#8a8a93" }}>
            {label}
          </button>
        ))}
      </div>

      <div data-testid={`tandariver-panel-${tab}`} className="mt-3 rounded-xl p-3" style={{ border: "1px solid #26262e", background: "#141419" }}>
        {tab === "claim" && (
          <div className="space-y-2">
            <p className="text-xs font-bold" style={{ color: "#F5F5F7" }}>Pull-claim your PoC credit</p>
            <p className="text-[11px]" style={{ color: "#c9c9d1" }}>
              Claimable balance: {claimable} ({claimSub}). $TANDA is never push-airdropped — you pull-claim, re-verifying TandaHBS standing at claim time.
            </p>
            <p className="text-[11px]" style={{ color: "#8a8a93" }}>
              Pull-claims bring builders back to check results; unclaimed stale allocations and slashed gaming pools burn deflationarily.
            </p>
            <button type="button" data-testid="tandariver-claim-cta"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-bold"
              style={{ background: "#26262e", color: "#8a8a93" }}>
              Claim $TANDA (next epoch)
            </button>
          </div>
        )}
        {tab === "earn" && (
          <div className="space-y-2">
            <p className="text-xs font-bold" style={{ color: "#F5F5F7" }}>Earn via Kaizen</p>
            <p className="text-[11px]" style={{ color: "#c9c9d1" }}>
              One-tap path to submit high-signal UX feedback and bug catches, plus diverse-split stewardship — the only way $TANDA is mined.
            </p>
            <a href="https://fluxnimbusai.com/tandabill/rewards/#contribute" target="_blank" rel="noopener noreferrer"
              data-testid="tandariver-earn-cta"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-bold"
              style={{ backgroundColor: "#172554", border: "1px solid rgba(96,165,250,0.6)", color: "#93C5FD" }}>
              Contribute & Earn via Kaizen ↗
            </a>
          </div>
        )}
        {tab === "fairness" && (
          <ul className="space-y-1.5 text-[11px]" style={{ color: "#c9c9d1" }}>
            <li>• Mined only via Proof-of-Contribution & pooled from commercial agent/ecosystem fees — basic P2P splits stay $0 fee.</li>
            <li>• Pull-claims re-verify TandaHBS at claim time.</li>
            <li>• Deflationary: unclaimed and forfeited allocations burn.</li>
            <li>• Asymmetric Anti-Gaming Shield: positive contributions grow standing; wash loops, spam or exploit attempts instantly drop proprietary TandaHBS reward benefits.</li>
            <li>• Fixed cap 33,000,000 $TANDA. PoC pools: 40% Kaizen / 35% Diverse Escrow / 25% TandaSave.</li>
            <li>• $TANDA never buys or affects TandaHBS standing.</li>
          </ul>
        )}
      </div>
    </section>
  );
}
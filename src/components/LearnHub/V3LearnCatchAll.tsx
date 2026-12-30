"use client";

import { useEffect, useState, type ReactNode } from "react";
import { parseCreateUrlPrefill, type CreateUrlPrefill } from "@/lib/createUrlPrefill";
import Link from "next/link";
import { TryDinnerTableHero } from "@/components/try/TryDinnerTableHero";

const ARROW_SVG = (<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10m-4-4l4 4-4 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>);
import {
  InstrumentCard,
  SegmentedControl,
  V3CompanionPill,
} from "@/components/v3/V3Primitives";

type LearnMode = "practice" | "pillars" | "tanda" | "faq";

const MODE_OPTIONS = [
  { value: "practice" as const, label: "Practice", testId: "learn-mode-practice" },
  { value: "pillars" as const, label: "3 Pillars", testId: "learn-mode-pillars" },
  { value: "tanda" as const, label: "River", testId: "learn-mode-tanda" },
  { value: "faq" as const, label: "FAQ & Safety", testId: "learn-mode-faq" },
];

export function V3LearnCatchAll({
  practiceSlot,
  isAgentPersona = false,
  faqUrl,
}: {
  practiceSlot?: ReactNode;
  isAgentPersona?: boolean;
  faqUrl: string;
}) {
  const [mode, setMode] = useState<LearnMode>("practice");
  const [invite, setInvite] = useState<CreateUrlPrefill | null>(null);
  useEffect(() => { try { const p = parseCreateUrlPrefill(window.location.search); if (p.invited) setInvite(p); } catch {} }, []);

  const modeControl = (
    <SegmentedControl
      options={MODE_OPTIONS}
      value={mode}
      onChange={setMode}
      ariaLabel="Learn topics"
      testId="learn-mode-control"
    />
  );

  return (
    <>
      {invite && (() => {
        const qs = new URLSearchParams({ invited: '1' });
        if (invite.ref) qs.append('ref', invite.ref);
        if (invite.total) qs.append('total', invite.total);
        if (invite.seats) qs.append('seats', String(invite.seats));
        if (invite.token) qs.append('token', invite.token);
        return (
          <InstrumentCard testId="learn-invited-banner" ariaLabel="Invited split summary">
            <div className="space-y-2">
              <p className="text-[13px] font-semibold text-[#F1F5F9]">Invited split</p>
              <div className="text-[12px] text-[#94A3B8]">
                {invite.ref && <span>Ref: {invite.ref}</span>}
                {invite.amount && <span>Amount: {invite.amount}</span>}
                {invite.total && <span>Total: {invite.total}</span>}
                {invite.token && <span>Token: {invite.token}</span>}
                {invite.seats && <span>Seats: {invite.seats}</span>}
              </div>
              <Link href={`/create?${qs.toString()}`} className="v3-btn-pink-tint inline-flex min-h-[44px] items-center justify-center rounded-xl px-3 text-[13px] font-semibold">
                Open Invited Split
              </Link>
            </div>
          </InstrumentCard>
        );
      })()}
      {mode === "practice" ? (
        <>
          {practiceSlot ? (
            <InstrumentCard testId="learn-practice-wrapper" ariaLabel="Learn modes">
              <div className="mb-4">{modeControl}</div>
              {practiceSlot}
            </InstrumentCard>
          ) : (
            <TryDinnerTableHero isAgentPersona={isAgentPersona} topSlot={modeControl} />
          )}

          <InstrumentCard testId="learn-core-guarantees" ariaLabel="Three core escrow rules">
            <ul className="divide-y divide-white/[0.06]">
              <li className="flex items-center gap-3 pb-2.5">
                <span className="w-5 shrink-0 text-[12px] font-semibold tabular-nums text-[#FFFFFF]">
                  01
                </span>
                <span className="text-[14px] text-[#F1F5F9]">
                  TandaHBS screens risky wallets first
                </span>
              </li>
              <li className="flex items-center gap-3 py-2.5">
                <span className="w-5 shrink-0 text-[12px] font-semibold tabular-nums text-[#FFFFFF]">
                  02
                </span>
                <span className="text-[14px] text-[#F1F5F9]">
                  Smart contract holds funds, never Tanda
                </span>
              </li>
              <li className="flex items-center gap-3 pt-2.5">
                <span className="w-5 shrink-0 text-[12px] font-semibold tabular-nums text-[#FFFFFF]">
                  03
                </span>
                <span className="text-[14px] text-[#F1F5F9]">
                  Unfilled bills allow self-refund at 72h
                </span>
              </li>
            </ul>
          </InstrumentCard>

          
        </>
      ) : null}

      {mode === "pillars" ? (
        <InstrumentCard testId="learn-pillars-card" ariaLabel="Three Tanda Pillars">
          <div className="mb-4">{modeControl}</div>
          <div className="divide-y divide-white/[0.06]">
            <div className="flex items-start justify-between gap-3 pb-4">
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold text-[#F7931A]">TandaHBS</h2>
                <p className="mt-1 text-[13px] leading-[19px] text-[#94A3B8]">
                  Private 6-chain wallet trust scan, World ID humanity checks, and portable SVG standing badges.
                </p>
              </div>
              <Link
                href="/"
                className="v3-btn-hbs-tint inline-flex min-h-[40px] shrink-0 items-center rounded-xl px-3 text-[12px]"
              >
                TandaHBS {ARROW_SVG}
              </Link>
            </div>

            <div className="flex items-start justify-between gap-3 py-4">
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold text-[#EC4899]">TandaBill</h2>
                <p className="mt-1 text-[13px] leading-[19px] text-[#94A3B8]">
                  $0 fee non-custodial USDC or WLD group escrow splits on World Chain 480 with 72h self-rescue.
                </p>
              </div>
              <Link
                href="/create"
                className="v3-btn-pink-tint inline-flex min-h-[40px] shrink-0 items-center rounded-xl px-3 text-[12px]"
              >
                TandaBill {ARROW_SVG}
              </Link>
            </div>

            <div className="flex items-start justify-between gap-3 pt-4">
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold text-[#38BDF8]">TandaSave</h2>
                <p className="mt-1 text-[13px] leading-[19px] text-[#94A3B8]">
                  Direct Morpho Re7 vault access on World Chain 480 with 0% lockup and live variable reserve rates.
                </p>
              </div>
              <Link
                href="/save"
                className="v3-btn-zima-tint inline-flex min-h-[40px] shrink-0 items-center rounded-xl px-3 text-[12px]"
              >
                TandaSave {ARROW_SVG}
              </Link>
            </div>
          </div>

          <div className="v3-divider mt-4 pt-2.5">
            <V3CompanionPill
              href="https://tandabill.world/learn/"
              label="Full 3-pillar guide on tandabill.world ↗"
              testId="learn-companion-pill"
            />
          </div>
        </InstrumentCard>
      ) : null}

      {mode === "tanda" ? (
        <InstrumentCard testId="learn-tanda-card" ariaLabel="Whitepaper v3.6.1 overview">
          <div className="mb-4">{modeControl}</div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-semibold text-[#FFFFFF]">TANDA Community River</h2>
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#94A3B8]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EAB308]" aria-hidden="true" />
              Phase 1 Off-Chain Ledger (No Token Live)
            </span>
          </div>

          <dl className="mt-4 divide-y divide-white/[0.06] text-[13px]">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#94A3B8]">Fixed lifetime cap</dt>
              <dd className="font-semibold tabular-nums text-[#FFFFFF]">33,000,000 TANDA</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#94A3B8]">River recognition split</dt>
              <dd className="font-semibold tabular-nums text-[#FFFFFF]">40% / 35% / 25%</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#94A3B8]">Checkout fee law</dt>
              <dd className="font-semibold tabular-nums text-[#FFFFFF]">$0.00 Sacred Checkout</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#94A3B8]">On-chain status</dt>
              <dd className="text-right font-semibold text-[#EAB308]">Unlaunched · Human review</dd>
            </div>
          </dl>

          <p className="mt-3 text-[13px] leading-[19px] text-[#94A3B8]">
            Recognition tracks 60% Build & Kaizen, 15% Diverse Escrow, and 25% Active Stewardship (idle deposits earn 0 TANDA).
            Phase 2 TANDA remains unlaunched and held under human review, $0 transferable token today.
          </p>

          <div className="v3-divider mt-4 pt-2.5">
            <V3CompanionPill
              href="https://tandabill.world/whitepaper/"
              label="Read Whitepaper & TandaNomics ↗"
              testId="learn-companion-pill"
            />
          </div>
        </InstrumentCard>
      ) : null}

      {mode === "faq" ? (
        <InstrumentCard testId="learn-faq-card" ariaLabel="Frequently asked questions">
          <div className="mb-4">{modeControl}</div>
          <div className="divide-y divide-white/[0.06] text-[13px]">
            <div className="pb-2.5.5">
              <h2 className="font-semibold text-[#FFFFFF]">Who holds escrow funds?</h2>
              <p className="mt-1 leading-[19px] text-[#94A3B8]">
                Verified Chain-480 smart contracts hold USDC or WLD after a 5-minute (300s) exact-share Permit2 authorization. Unfilled bills refund at 72h.
              </p>
            </div>
            <div className="py-2.5.5">
              <h2 className="font-semibold text-[#FFFFFF]">EVM wallet vs World ID vs PoH?</h2>
              <p className="mt-1 leading-[19px] text-[#94A3B8]">
                Wallet login enables splits, World ID verifies account identity, and PoH adds humanity standing inside TandaHBS.
              </p>
            </div>
            <div className="pt-2.5.5">
              <h2 className="font-semibold text-[#FFFFFF]">Can AI agents check standing?</h2>
              <p className="mt-1 leading-[19px] text-[#94A3B8]">
                Yes. Keyless MCP 1.1.0 endpoints serve public TandaHBS proofs and Chain-480 receipts at fluxnimbusai.com/mcp.
              </p>
            </div>
          </div>

          <div className="v3-divider mt-4 flex flex-wrap items-center justify-between gap-2 pt-2.5">
            <V3CompanionPill
              href="https://tandabill.world/whitepaper/"
              label="Whitepaper & TandaNomics ↗"
              testId="learn-companion-pill"
            />
            <div className="flex items-center gap-3">
              <a
                href="https://tandabill.world/support/"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="learn-help-rescue-link"
                className="v3-companion-link"
              >
                Help &amp; 72h Rescue
              </a>
              <a
                href={faqUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="v3-companion-link"
              >
                Help &amp; FAQ ↗
              </a>
            </div>
          </div>
        </InstrumentCard>
      ) : null}
    </>
  );
}

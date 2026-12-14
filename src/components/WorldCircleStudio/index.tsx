"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { probeCapability } from "@/lib/capability";
import { CONFIG } from "@/lib/config";
import type { HbsBandId } from "@/lib/hbsBand";
import {
  CULTURAL_CIRCLE_PRESETS,
  evaluateAgentLeash,
  evaluateCircleHarmony,
  evaluateCryptoSkepticChallenge,
  parseNaturalLanguageSplitIntent,
  type CirclePresetId,
  type SettlementAsset,
  type SkepticChallengeId,
} from "@/lib/worldCommunityPulse";

type StudioMode = "circle" | "redteam" | "agent";

const BAND_ORDER: readonly HbsBandId[] = ["B1", "B2", "B3", "B4", "B5"];

export function WorldCircleStudio({
  signedIn = false,
  walletAddress = null,
}: {
  signedIn?: boolean;
  walletAddress?: string | null;
}) {
  const [inWorldApp, setInWorldApp] = useState(false);
  const [mode, setMode] = useState<StudioMode>("circle");

  const [presetId, setPresetId] = useState<CirclePresetId>("en_roommates");
  const [bandStep, setBandStep] = useState<number>(2);
  const [billAmount, setBillAmount] = useState<number>(60);
  const [asset, setAsset] = useState<SettlementAsset>("USDC");
  const [verifiedSeats, setVerifiedSeats] = useState<number>(2);
  const [guestSeats, setGuestSeats] = useState<number>(2);
  const [simulateRescue72h, setSimulateRescue72h] = useState<boolean>(false);
  const [retroactiveWorldIdUnlock, setRetroactiveWorldIdUnlock] = useState<boolean>(true);
  const [taxInput, setTaxInput] = useState<string>("");
  const [tipInput, setTipInput] = useState<string>("");
  const [roundOffset, setRoundOffset] = useState<number>(0);
  const [nlIntentInput, setNlIntentInput] = useState<string>("");
  const [nlStatus, setNlStatus] = useState<string | null>(null);

  const [challengeId, setChallengeId] = useState<SkepticChallengeId>("wash_pair_10x");

  const [sponsorBandStep, setSponsorBandStep] = useState<number>(4);
  const [mandateUsdc, setMandateUsdc] = useState<number>(500);
  const [concurrentSplits, setConcurrentSplits] = useState<number>(2);
  const [revoked, setRevoked] = useState<boolean>(false);

  useEffect(() => {
    setInWorldApp(probeCapability() === "worldapp");
  }, []);

  const bandId = BAND_ORDER[bandStep - 1] ?? "B2";
  const sponsorBandId = BAND_ORDER[sponsorBandStep - 1] ?? "B4";

  const circleEval = useMemo(
    () =>
      evaluateCircleHarmony({
        presetId,
        bandId,
        billAmount,
        asset,
        verifiedSeats,
        guestSeats,
        simulateRescue72h,
        retroactiveWorldIdUnlock,
        roundOffset,
        taxAmount: taxInput,
        tipAmount: tipInput,
      }),
    [
      presetId,
      bandId,
      billAmount,
      asset,
      verifiedSeats,
      guestSeats,
      simulateRescue72h,
      retroactiveWorldIdUnlock,
      roundOffset,
      taxInput,
      tipInput,
    ],
  );

  const skepticEval = useMemo(
    () => evaluateCryptoSkepticChallenge(challengeId),
    [challengeId],
  );

  const agentEval = useMemo(
    () =>
      evaluateAgentLeash({
        sponsorBandId,
        mandateUsdc,
        rolling24hRemainingUsdc: 1200,
        concurrentSplits,
        revoked,
      }),
    [sponsorBandId, mandateUsdc, concurrentSplits, revoked],
  );

  const applyPreset = (id: CirclePresetId) => {
    const p = CULTURAL_CIRCLE_PRESETS[id];
    setPresetId(id);
    setBandStep(BAND_ORDER.indexOf(p.defaultBand) + 1);
    setBillAmount(p.defaultAmount);
    setAsset(p.defaultAsset);
    setVerifiedSeats(p.defaultVerifiedSeats);
    setGuestSeats(p.defaultGuestSeats);
    setTaxInput("");
    setTipInput("");
    setRoundOffset(0);
    setNlStatus(null);
  };

  const applyNaturalLanguageIntent = () => {
    const parsed = parseNaturalLanguageSplitIntent(nlIntentInput);
    if (!parsed.valid) {
      setNlStatus("Enter an amount and seats (e.g. Split 180 USDC with @sam and @maya tax 12 tip 24).");
      return;
    }
    const baseNum = Number(parsed.baseAmountFormatted);
    if (Number.isFinite(baseNum) && baseNum > 0) {
      setBillAmount(baseNum);
    }
    setAsset(parsed.asset);
    setTaxInput(parsed.taxFormatted === "0.00" ? "" : parsed.taxFormatted);
    setTipInput(parsed.tipFormatted === "0.00" ? "" : parsed.tipFormatted);
    const nextVerified = Math.min(verifiedSeats, parsed.seatCount);
    const nextGuests = Math.max(0, parsed.seatCount - nextVerified);
    setVerifiedSeats(Math.max(1, nextVerified));
    setGuestSeats(nextGuests);
    setRoundOffset(0);
    const handleSummary =
      parsed.handles.length > 0 ? ` (${parsed.handles.join(", ")})` : "";
    const tandaNote = parsed.sacredCheckoutTandaIgnored
      ? " Checkout stays in USDC/WLD ($0.00 fee)."
      : "";
    setNlStatus(
      `Parsed ${parsed.totalFormatted} ${parsed.asset} across ${parsed.seatCount} seats${handleSummary}.${tandaNote}`,
    );
  };

  return (
    <section
      data-testid="world-circle-studio"
      className="w-full min-w-0 space-y-4 rounded-2xl border border-card-edge/60 bg-surface p-4 shadow-lg"
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono font-semibold text-sky-500">
            World Chain · Zero-Fee Checkout (0 $TANDA)
          </span>
          <span className="font-mono text-emerald-400">
            $0.00 Protocol Fee
          </span>
        </div>
        <h2 className="text-title font-bold text-foreground">
          Circles, Crypto Proofs &amp; Agent Guardrails
        </h2>
        <p className="text-xs leading-relaxed text-slate-400">
          {inWorldApp
            ? "See how real friend tabs work with mixed Orb and guest seats, $TANDA appreciation boundaries, and bounded agent rules."
            : "Explore how World App cultural circles, TandaHBS anti-Sybil math, and open-standard agent spending limits fit together on World Chain."}
        </p>
      </div>

      {/* Mode Switcher */}
      <div
        role="group"
        aria-label="Studio workspace views"
        className="grid grid-cols-3 gap-1.5"
      >
        {(
          [
            { id: "circle", label: "World Circles" },
            { id: "redteam", label: "Red-Team Proofs" },
            { id: "agent", label: "Agent Guardrails" },
          ] as const
        ).map((tab) => {
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`studio-tab-${tab.id}`}
              aria-pressed={active}
              onClick={() => setMode(tab.id)}
              className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold transition ${
                active
                  ? "border-sky-500 bg-sky-500/20 text-sky-400"
                  : "border-line bg-surface-2 text-slate-400"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {mode === "circle" && (
        <div data-testid="studio-panel-circle" className="space-y-3">
          {/* Cultural Presets */}
          <div className="grid grid-cols-2 gap-1.5" aria-label="Cultural presets">
            {(Object.keys(CULTURAL_CIRCLE_PRESETS) as CirclePresetId[]).map((id) => {
              const p = CULTURAL_CIRCLE_PRESETS[id];
              const active = presetId === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`preset-${id}`}
                  aria-pressed={active}
                  onClick={() => applyPreset(id)}
                  className={`min-h-[44px] rounded-xl border px-2.5 text-center text-[11px] font-semibold leading-tight transition ${
                    active
                      ? "border-sky-500 bg-sky-500/20 text-foreground"
                      : "border-line bg-surface-2 text-slate-400"
                  }`}
                >
                  {p.locale} · {p.title}
                </button>
              );
            })}
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            {circleEval.preset.culturalContext}
          </p>

          {/* Controls */}
          <div className="space-y-2.5 rounded-xl border border-line bg-surface-2 p-3 text-xs">
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="circle-band-range" className="font-semibold text-foreground">
                  Host TandaHBS Band
                </label>
                <span className="font-mono font-bold text-sky-400">
                  {circleEval.bandId} · {circleEval.bandLabel}
                </span>
              </div>
              <input
                id="circle-band-range"
                type="range"
                min={1}
                max={5}
                step={1}
                value={bandStep}
                aria-valuetext={`${circleEval.bandId} ${circleEval.bandLabel}, ${circleEval.humanCapUsdc} USDC human cap`}
                onChange={(e) => setBandStep(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="circle-amount-range" className="font-semibold text-foreground">
                  Escrow Total
                </label>
                <span className="font-mono font-bold text-foreground">
                  {circleEval.billAmountFormatted}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="circle-amount-range"
                  type="range"
                  min={5}
                  max={2000}
                  step={5}
                  value={Math.min(2000, billAmount)}
                  aria-valuetext={circleEval.billAmountFormatted}
                  onChange={(e) => setBillAmount(Number(e.target.value))}
                  className="flex-1 accent-sky-500"
                />
                <select
                  aria-label="Settlement currency"
                  value={asset}
                  onChange={(e) => setAsset(e.target.value as SettlementAsset)}
                  className="rounded-lg border border-line bg-background px-2 text-xs font-semibold text-foreground"
                >
                  <option value="USDC">USDC</option>
                  <option value="WLD">WLD</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex justify-between">
                  <label htmlFor="verified-seats-range" className="font-medium text-slate-400">
                    Orb Humans
                  </label>
                  <span className="font-mono font-bold text-foreground">{verifiedSeats}</span>
                </div>
                <input
                  id="verified-seats-range"
                  type="range"
                  min={1}
                  max={8}
                  step={1}
                  value={verifiedSeats}
                  aria-valuetext={`${verifiedSeats} verified seats`}
                  onChange={(e) => setVerifiedSeats(Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
              </div>
              <div>
                <div className="flex justify-between">
                  <label htmlFor="guest-seats-range" className="font-medium text-slate-400">
                    Guests
                  </label>
                  <span className="font-mono font-bold text-foreground">{guestSeats}</span>
                </div>
                <input
                  id="guest-seats-range"
                  type="range"
                  min={0}
                  max={8}
                  step={1}
                  value={guestSeats}
                  aria-valuetext={`${guestSeats} guest seats`}
                  onChange={(e) => setGuestSeats(Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                data-testid="toggle-rescue-72h"
                aria-pressed={simulateRescue72h}
                onClick={() => setSimulateRescue72h((v) => !v)}
                className={`min-h-[44px] rounded-lg border px-2 text-xs font-semibold ${
                  simulateRescue72h
                    ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                    : "border-line bg-background text-slate-400"
                }`}
              >
                {simulateRescue72h ? "✓ 72h Self-Rescue" : "Test 72h Self-Rescue"}
              </button>
              <button
                type="button"
                data-testid="toggle-unlock-a3"
                aria-pressed={retroactiveWorldIdUnlock}
                onClick={() => setRetroactiveWorldIdUnlock((v) => !v)}
                className={`min-h-[44px] rounded-lg border px-2 text-xs font-semibold ${
                  retroactiveWorldIdUnlock
                    ? "border-sky-500 bg-sky-500/20 text-sky-400"
                    : "border-line bg-background text-slate-400"
                }`}
              >
                {retroactiveWorldIdUnlock ? "✓ Unlock 1.0x" : "Hold 0.40x"}
              </button>
            </div>
          </div>

          {/* Verdict Readout */}
          <div className="space-y-2 rounded-xl border border-line bg-surface-2 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                data-testid="circle-verdict-status"
                className={`font-bold ${
                  simulateRescue72h || circleEval.withinComfortCap
                    ? "text-emerald-400"
                    : "text-amber-400"
                }`}
              >
                {simulateRescue72h
                  ? "✓ 72h automatic refund Clear"
                  : circleEval.withinComfortCap
                    ? "✓ Within Total-Bill Cap"
                    : "△ Split Into Smaller Stages"}
              </span>
              <span className="font-mono text-slate-400">
                Per seat: {circleEval.perSeatFormatted}
                {circleEval.remainderCents > 0
                  ? ` (+${circleEval.remainderFormatted} rem)`
                  : ""}
              </span>
            </div>
            <p className="leading-relaxed text-slate-400">{circleEval.comfortVerdict}</p>
            <div className="text-micro font-mono text-slate-400">
              {circleEval.preset.localizedSummary}
            </div>
          </div>

          {/* Progressive Disclosure Secondary Drawer: NL Intent, Tax/Tip & Deterministic Penny Order */}
          <details
            data-testid="circle-scientific-customizer"
            className="group rounded-xl border border-line bg-surface-2 px-3 py-1 text-xs open:pb-3"
          >
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 font-semibold text-sky-300 [&::-webkit-details-marker]:hidden">
              <span>Customize split (quick text, tax/tip &amp; seat penny order)</span>
              <span
                aria-hidden
                className="text-sky-400 transition-transform duration-200 group-open:rotate-180"
              >
                &#9662;
              </span>
            </summary>
            <div className="mt-2 space-y-2.5 border-t border-white/10 pt-2.5">
              <div>
                <label
                  htmlFor="circle-nl-intent"
                  className="block font-medium text-slate-300"
                >
                  Quick natural-language split intent
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="circle-nl-intent"
                    type="text"
                    value={nlIntentInput}
                    onChange={(e) => setNlIntentInput(e.target.value)}
                    placeholder="Split 180 USDC with @sam and @maya tax 12 tip 24"
                    data-testid="circle-nl-intent-input"
                    className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-line bg-background px-2.5 text-xs text-foreground"
                  />
                  <button
                    type="button"
                    data-testid="circle-nl-intent-apply"
                    onClick={applyNaturalLanguageIntent}
                    className="min-h-[44px] shrink-0 rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 text-xs font-semibold text-sky-300"
                  >
                    Apply
                  </button>
                </div>
                {nlStatus && (
                  <p role="status" className="mt-1 text-[11px] text-sky-300">
                    {nlStatus}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="text-[11px] text-slate-400">Tax ({asset})</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={taxInput}
                    onChange={(e) => setTaxInput(e.target.value)}
                    placeholder="0.00"
                    data-testid="circle-tax-input"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-line bg-background px-2 font-mono text-xs text-foreground"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-400">Tip ({asset})</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={tipInput}
                    onChange={(e) => setTipInput(e.target.value)}
                    placeholder="0.00"
                    data-testid="circle-tip-input"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-line bg-background px-2 font-mono text-xs text-foreground"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-400">Penny rotation</span>
                  <select
                    value={roundOffset % Math.max(1, verifiedSeats + guestSeats)}
                    onChange={(e) => setRoundOffset(Number(e.target.value))}
                    data-testid="circle-round-offset"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-line bg-background px-2 font-mono text-xs text-foreground"
                  >
                    {Array.from({ length: verifiedSeats + guestSeats }, (_, idx) => (
                      <option key={idx} value={idx}>
                        Round #{idx + 1}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-1 rounded-lg border border-white/10 bg-background/60 p-2">
                <p className="text-[11px] font-semibold text-slate-300">
                  Deterministic BigInt seat shares (max {circleEval.maxNetTransfersForCircle} net transfers):
                </p>
                <div
                  data-testid="circle-seat-schedule"
                  className="flex flex-wrap gap-1 font-mono text-[11px]"
                >
                  {circleEval.seatSharesFormatted.map((share, idx) => (
                    <span
                      key={idx}
                      className="rounded-md border border-white/10 bg-surface px-2 py-0.5 text-slate-200"
                    >
                      S{idx + 1}: {share}
                    </span>
                  ))}
                </div>
                <p data-testid="circle-positive-friction" className="text-[11px] text-slate-400">
                  {circleEval.positiveFrictionMode === "hold_to_confirm"
                    ? "Deliberate confirmation (>= 100 USDC eq.): explicit recipient & $0.00 fee review before signing."
                    : "Fast confirmation (< 100 USDC eq.): clean single approval flow."}
                </p>
              </div>
            </div>
          </details>
        </div>
      )}

      {mode === "redteam" && (
        <div data-testid="studio-panel-redteam" className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                "wash_pair_10x",
                "staggered_ring_28d",
                "founder_insider_probe",
                "pay_to_boost_attempt",
              ] as const
            ).map((id) => {
              const r = evaluateCryptoSkepticChallenge(id);
              const active = challengeId === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`challenge-${id}`}
                  aria-pressed={active}
                  onClick={() => setChallengeId(id)}
                  className={`min-h-[44px] rounded-xl border px-2.5 text-left text-xs font-semibold ${
                    active
                      ? "border-sky-500 bg-sky-500/20 text-foreground"
                      : "border-line bg-surface-2 text-slate-400"
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-2 rounded-xl border border-line bg-surface-2 p-3">
            <div className="font-semibold text-foreground">{skepticEval.attackVector}</div>
            <div
              data-testid="redteam-engine-output"
              className="font-mono font-bold text-amber-400"
            >
              {skepticEval.engineOutput}
            </div>
            <div className="font-mono text-emerald-400">
              Invariant: {skepticEval.invariantEnforced}
            </div>
            <p className="leading-relaxed text-slate-400">{skepticEval.explanation}</p>
          </div>
        </div>
      )}

      {mode === "agent" && (
        <div data-testid="studio-panel-agent" className="space-y-3 text-xs">
          <div className="space-y-2.5 rounded-xl border border-line bg-surface-2 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-foreground">Agent Sponsor Mandate</span>
              <button
                type="button"
                data-testid="agent-revoke-toggle"
                aria-pressed={revoked}
                onClick={() => setRevoked((v) => !v)}
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold ${
                  revoked
                    ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                    : "border-rose-500 bg-rose-500/15 text-rose-500"
                }`}
              >
                {revoked ? "Clear revoke()" : "Instant revoke()"}
              </button>
            </div>

            <div>
              <div className="flex justify-between">
                <label htmlFor="agent-band-range" className="font-medium text-slate-400">
                  Sponsor Band
                </label>
                <span className="font-mono font-bold text-sky-400">
                  {agentEval.sponsorBandId} ({agentEval.sponsorBandHbaCeilingUsdc} USDC Agent Limit)
                </span>
              </div>
              <input
                id="agent-band-range"
                type="range"
                min={1}
                max={5}
                step={1}
                value={sponsorBandStep}
                aria-valuetext={`${agentEval.sponsorBandId}, agent limit ${agentEval.sponsorBandHbaCeilingUsdc} USDC`}
                onChange={(e) => setSponsorBandStep(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between">
                <label htmlFor="agent-mandate-range" className="font-medium text-slate-400">
                  Signed Mandate Cap
                </label>
                <span className="font-mono font-bold text-foreground">{mandateUsdc} USDC</span>
              </div>
              <input
                id="agent-mandate-range"
                type="range"
                min={50}
                max={2500}
                step={50}
                value={mandateUsdc}
                aria-valuetext={`${mandateUsdc} USDC mandate cap`}
                onChange={(e) => setMandateUsdc(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between">
                <label htmlFor="agent-splits-range" className="font-medium text-slate-400">
                  Concurrent Splits
                </label>
                <span className="font-mono font-bold text-foreground">{concurrentSplits}</span>
              </div>
              <input
                id="agent-splits-range"
                type="range"
                min={1}
                max={5}
                step={1}
                value={concurrentSplits}
                aria-valuetext={`${concurrentSplits} concurrent splits`}
                onChange={(e) => setConcurrentSplits(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-line bg-surface-2 p-2.5">
              <div className="text-slate-400">Effective Cap</div>
              <div data-testid="agent-effective-cap" className="font-mono font-bold text-foreground">
                {agentEval.effectiveCapUsdc} USDC
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 p-2.5">
              <div className="text-slate-400">10% Stake</div>
              <div className="font-mono font-bold text-foreground">
                {agentEval.requiredSponsorStakeUsdc} USDC
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 p-2.5">
              <div className="text-slate-400">Bot River</div>
              <div className="font-mono font-bold text-emerald-400">0 $TANDA</div>
            </div>
          </div>

          <p className="leading-relaxed text-slate-400">{agentEval.enforcementNote}</p>
        </div>
      )}

      <details className="group rounded-xl border border-line bg-surface-2 px-3 py-1 text-xs open:pb-2.5">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 font-semibold text-foreground [&::-webkit-details-marker]:hidden">
          <span>World Chain &amp; Genesis 98/2 Guarantees</span>
          <span aria-hidden className="text-sky-400 transition-transform duration-200 group-open:rotate-180">
            &#9662;
          </span>
        </summary>
        <p className="mt-1 leading-relaxed text-slate-400">
          33,000,000 fixed $TANDA genesis (98% Community River Vault, 2% POL, 0% Team, zero mint() selector). Founder wallet remains pinned to neutral B1 and zero $TANDA accrual.
        </p>
      </details>

      {/* Primary Action Row */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Link
          href={signedIn ? "/create" : "/learn"}
          data-btn-tone="sky"
          data-testid="circle-primary-cta"
          className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl px-4 text-xs font-bold transition"
        >
          {signedIn ? "Start Escrow Split ->" : "Open 30s Split Sandbox ->"}
        </Link>
        {!inWorldApp && (
          <a
            href={
              walletAddress && /^0x[a-fA-F0-9]{40}$/.test(walletAddress)
                ? `${CONFIG.rewardsGuideUrl}?address=${encodeURIComponent(walletAddress)}`
                : CONFIG.rewardsGuideUrl
            }
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface-2 px-3.5 text-xs font-semibold text-sky-400"
          >
            Rewards Guide
          </a>
        )}
      </div>
    </section>
  );
}

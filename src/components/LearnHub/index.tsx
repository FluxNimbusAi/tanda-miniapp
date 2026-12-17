"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatUnits6 } from "@/lib/settlementVector";
import { splitEvenly } from "@/lib/splitMath";

/**
 * U6-F + PhD HCI/Web3 craft (cards t_9d121040 + t_9d121061): the Learn hub —
 * TWO sleek cards, clean & uncluttered, Product Spotlight first (owner 12-15):
 *   Card 1 · Product Spotlight — 2x2 Flagship Suite Grid: four accent cards,
 *           each with a 2-line value prop + live-proof chip + app-route/guide
 *           actions; the selected product's spotlight panel swaps in place;
 *           compact FAQ + circle guides below.
 *   Card 2 · Interactive Split & 72h Rescue Simulator (role x outcome pills, $20/$50/
 *           $100/$500 chips + 2-4 seats, BigInt micro-USDC split determinism,
 *           01->04 step preview, $500+ 1.2s Hold-to-Confirm rehearsal, 48px CTA,
 *           34px data-tap-tight amount/seat controls, pb-24 bottom clearance).
 * Invisible-Chain compliant, zero /try bloat: no duplicate headers, no debug
 * stepper, no fee copy, no feedback forms, zero brand-banned strings.
 */

const ROLES = [
  { id: "friends", label: "Everyday Friends", seat: "Pick your people — up to 8 seats, one tap each." },
  { id: "freelance", label: "Freelance Milestone", seat: "Milestone clients join by @handle or wallet address." },
  { id: "agent", label: "Human-Backed Agent", seat: "Your agent seats you; a human sponsor backs the rail." },
] as const;

const SCENARIOS = [
  { id: "happy", label: "Happy Settle", step: "Settle together — everyone confirms and one-tap claims release the funds." },
  { id: "ghosts", label: "Someone Ghosts → 72h Self-Rescue", step: "A seat goes dark? 72h self-rescue returns funds automatically — no chase, no drama." },
  { id: "shield", label: "Cap Shield", step: "Cap check runs first — oversized splits Auto-Fit under your band ceiling." },
] as const;

const PRESETS = [20, 50, 100, 500] as const;
const SEAT_OPTIONS = [2, 3, 4] as const;
const HOLD_MS = 1200;

const PILLARS = [
  {
    id: "escrow",
    pill: "TandaBill Escrow",
    title: "TandaBill Escrow",
    subtitle: "The bill itself — funds in shared escrow, not pockets",
    valueProp: "$0.00 non-custodial group splits, instant settle + 72h auto-rescue",
    appRoute: "/create",
    appLabel: "Open New",
    takeaways: [
      "Funds stay locked in shared escrow until every seat confirms — nobody can run with them.",
      "72h self-rescue: a dark seat means money returns automatically.",
      "One-tap claims; every settle leaves a verifiable receipt.",
    ],
    proof: "Verifiable receipts for every settle · funds never touch pockets",
    deepDive: "https://tandabill.world",
  },
  {
    id: "hbs",
    pill: "TandaHBS Trust",
    title: "TandaHBS Trust",
    subtitle: "Who you settle with, scored",
    valueProp: "6-chain behavioral wallet trust & fair circle comfort caps",
    appRoute: "/#wallet-trust-showcase",
    appLabel: "Open Scanner",
    takeaways: [
      "Trust is scored from settlement history across 6 networks.",
      "Bands B1–B5 set your escrow ceiling — clean settles lift it.",
      "Human-backed mandates unlock bigger circles.",
    ],
    proof: "6 networks scored · bands B1–B5 set $25–$15,000 caps",
    deepDive: "https://fluxnimbusai.com/tandabill/trust",
  },
  {
    id: "save",
    pill: "TandaSave x Morpho",
    title: "TandaSave × Morpho",
    subtitle: "Spare balance that works",
    valueProp: "WLD/USDC Morpho earn while idle + 1-click sovereign exit",
    appRoute: "/save",
    appLabel: "Open Save",
    takeaways: [
      "Spare balance sweeps into a Morpho reserve vault on World Chain.",
      "Rewards grow while escrow priority stays intact.",
      "Withdraw anytime — the bill never waits on the vault.",
    ],
    proof: "Morpho vault live on World Chain · reserves stay liquid while priority holds",
    deepDive: "https://fluxnimbusai.com/tandabill/#save",
  },
  {
    id: "tanda",
    pill: "$TANDA / TandaRiver — PoH & PoC",
    title: "$TANDA / TandaRiver — PoH & PoC",
    subtitle: "Participation you can bank",
    valueProp: "World ID Proof-of-Humanity + Effort-Fair Proof-of-Contribution (40/35/25, checkout always 0 $TANDA)",
    appRoute: "/profile",
    appLabel: "Open Profile",
    takeaways: [
      "Clean settles mint proof-of-contribution.",
      "$TANDA rewards verified participation and never buys or affects TandaHBS standing.",
      "River rewards weight real participation, not noise.",
    ],
    proof: "33M fixed supply · 0 $TANDA at checkout · separate from HBS",
    deepDive: "https://fluxnimbusai.com/tandabill/rewards/",
  },
] as const;

const ACCENTS: Record<string, { card: string; value: string; chip: string; cta: string }> = {
  escrow: { card: "border-[#FF3B9A]/55", value: "text-[#FF3B9A]", chip: "border-[#FF3B9A]/40 text-[#FF3B9A]", cta: "bg-[#38BDF8] text-slate-950" },
  hbs: { card: "border-[#38BDF8]/55", value: "text-[#38BDF8]", chip: "border-[#38BDF8]/40 text-[#38BDF8]", cta: "bg-[#38BDF8] text-slate-950" },
  save: { card: "border-[#F7931A]/55", value: "text-[#F7931A]", chip: "border-[#F7931A]/40 text-[#F7931A]", cta: "bg-[#38BDF8] text-slate-950" },
  tanda: { card: "border-[#10B981]/55", value: "text-[#10B981]", chip: "border-[#10B981]/40 text-[#10B981]", cta: "bg-[#38BDF8] text-slate-950" },
};

// Order gm_20261215_flux_2123: inline suite borders + left-rail accents so unlayered
// global rules can never repaint the identity colors.
const PILLAR_BORDER: Record<string, string> = { escrow: "#FF3B9A", hbs: "#38BDF8", save: "#F7931A", tanda: "#10B981" };
const RAIL_ACCENTS = ["#38BDF8", "#F7931A", "#10B981", "#FF3B9A"];

const GUIDES = [
  { code: "EN", text: "Settle together — escrow keeps it safe, and 72h rescue has your back." },
  { code: "ES", text: "Acuerden juntos: el escrow lo protege y el rescate de 72 h los cubre." },
  { code: "PT", text: "Combinem juntos: o escrow protege e o resgate de 72 h cobre você." },
  { code: "ID", text: "Sepakat bersama: escrow menjaga, dan penyelamatan 72 jam mengawal Anda." },
] as const;

export type LearnRoleId = (typeof ROLES)[number]["id"];
type ScenarioId = (typeof SCENARIOS)[number]["id"];

function formatMicroUsd(units: bigint): string {
  const raw = formatUnits6(units);
  const [whole, frac = "000000"] = raw.split(".");
  const trimmed = frac.replace(/0+$/, "");
  const padded = trimmed.length >= 2 ? trimmed : trimmed.padEnd(2, "0");
  return `$${whole}.${padded}`;
}

// O3-F1a (t_9d121172): microUSD (1e-6) -> crisp cents. cents = units /
// 10_000 (1e-2 USD). The rounded-up hi seat formats half-up; the
// rounded-down lo seat floors — the pair reads as real money, no
// 6-decimal float noise in the UI. Integer BigInt math end to end.
function formatCentUsd(units: bigint, mode: "half-up" | "floor"): string {
  const cents =
    mode === "half-up"
      ? (units + BigInt(5000)) / BigInt(10000)
      : units / BigInt(10000);
  return `$${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, "0")}`;
}

export function formatExactLearnSplit(
  totalUsd: number,
  seats: number,
): { summary: string; exact: boolean; sumVerified: boolean } {
  const preview = splitEvenly(String(totalUsd), seats);
  if (!preview) {
    return {
      summary: `$${totalUsd}.00 total (${seats} seats)`,
      exact: false,
      sumVerified: false,
    };
  }
  const sum = preview.payouts.reduce((acc, v) => acc + v, BigInt(0));
  const sumVerified = sum === preview.totalUnits;
  if (preview.exact) {
    return {
      summary: `${formatMicroUsd(preview.base)} each · exact split`,
      exact: true,
      sumVerified,
    };
  }
  const r = Number(preview.remainder);
  const hi = formatCentUsd(preview.payouts[0], "half-up");
  const lo = formatCentUsd(preview.payouts[preview.payouts.length - 1], "floor");
  const firstSeats = r === 1 ? "Seat 1" : `Seats 1–${r}`;
  const restCount = seats - r;
  const restSeats = restCount === 1 ? `Seat ${seats}` : `Seats ${r + 1}–${seats}`;
  const totalStr = formatMicroUsd(preview.totalUnits);
  return {
    summary: `${firstSeats}: ${hi} · ${restSeats}: ${lo} · exact ${totalStr} sum, zero rounding drift`,
    exact: false,
    sumVerified,
  };
}

export function LearnHub({
  lang,
  initialLocale,
  initialRole = "friends",
  initialPillar = 0,
}: {
  lang: string;
  initialLocale: string;
  initialRole?: LearnRoleId;
  initialPillar?: number;
}) {
  const router = useRouter();
  const safeInitialPillar =
    Number.isInteger(initialPillar) && initialPillar >= 0 && initialPillar < PILLARS.length
      ? initialPillar
      : 0;
  const [role, setRole] = useState<LearnRoleId>(initialRole);
  const [scenario, setScenario] = useState<ScenarioId>("happy");
  const [preset, setPreset] = useState<number>(20);
  const [seats, setSeats] = useState<number>(3);
  const [pillar, setPillar] = useState<number>(safeInitialPillar);
  const [holding, setHolding] = useState<boolean>(false);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [holdConfirmed, setHoldConfirmed] = useState<boolean>(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdStartRef = useRef<number>(0);
  const holdConfirmedRef = useRef<boolean>(false);

  function clearHoldTimer() {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      clearHoldTimer();
    };
  }, []);

  function resetHoldState() {
    clearHoldTimer();
    holdConfirmedRef.current = false;
    setHolding(false);
    setHoldProgress(0);
    setHoldConfirmed(false);
  }

  function handleSelectPreset(nextPreset: number) {
    setPreset(nextPreset);
    resetHoldState();
  }

  function startHold() {
    if (holdConfirmedRef.current || timerRef.current !== null) return;
    holdStartRef.current = Date.now();
    setHolding(true);
    setHoldProgress(5);
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - holdStartRef.current;
      const pct = Math.min(100, Math.round((elapsed / HOLD_MS) * 100));
      setHoldProgress(pct);
      if (elapsed >= HOLD_MS) {
        clearHoldTimer();
        holdConfirmedRef.current = true;
        setHolding(false);
        setHoldProgress(100);
        setHoldConfirmed(true);
      }
    }, 50);
  }

  function cancelHold() {
    clearHoldTimer();
    setHolding(false);
    if (!holdConfirmedRef.current) {
      setHoldProgress(0);
    }
  }

  const roleDef = ROLES.find((r) => r.id === role) ?? ROLES[0];
  const scenarioDef = SCENARIOS.find((s) => s.id === scenario) ?? SCENARIOS[0];
  const active = PILLARS[pillar] ?? PILLARS[0];
  const splitInfo = formatExactLearnSplit(preset, seats);
  const activeGuideCode = lang.trim().toUpperCase();

  // 01->04 step preview (owner 12-14): numbered, one screen, no debug chrome.
  const steps: Array<{ num: string; title: string; body: string; detail?: string }> = [
    { num: "01", title: "Seat the circle", body: roleDef.seat },
    {
      num: "02",
      title: "Fund escrow",
      body: `Pick $${preset} across ${seats} seats — funds lock in shared escrow, not anyone’s pocket.`,
      detail: splitInfo.summary,
    },
    { num: "03", title: "Settle or rescue", body: scenarioDef.step },
    {
      num: "04",
      title: "Proof & trust",
      body:
        scenario === "ghosts"
          ? "0-penalty 72h refund receipt — standing stays intact."
          : "Every clean settle mints proof-of-contribution and lifts your HBS standing.",
    },
  ];

  const pill = (on: boolean) =>
    `min-h-[44px] shrink-0 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold ${
      on ? "border-sky-400 bg-sky-950/40 text-sky-200" : "border-neutral-700 bg-neutral-900 text-neutral-300"
    }`;

  return (
    <section
      data-testid="learn-hub"
      data-lang={lang}
      data-initial-locale={initialLocale}
      className="tb-cq flex w-full flex-col gap-4 pb-24"
    >
      {/* Card 1 · Product Spotlight — 2x2 Flagship Suite Grid (owner 12-15) */}
      <div data-testid="learn-pillars" className="flex flex-col">
        <h2 className="text-sm font-semibold text-neutral-100">Product spotlight — flagship suite</h2>
        <div role="tablist" aria-label="Product pillars" className="mt-2 grid grid-cols-2 gap-2.5">
          {PILLARS.map((p, i) => {
            const a = ACCENTS[p.id];
            return (
              <div key={p.id} role="tab" tabIndex={0} aria-selected={pillar === i}
                data-testid={`learn-pillar-${p.id}`}
                className={`flex h-full cursor-pointer flex-col justify-between gap-1.5 rounded-lg bg-neutral-950/60 p-2.5 text-left ${pillar === i ? "shadow-[0_0_0_1px_rgba(56,189,248,0.35)]" : ""}`}
                  style={{ borderWidth: "2px", borderStyle: "solid", borderColor: PILLAR_BORDER[p.id], ...(pillar === i ? { backgroundColor: "rgba(56,189,248,0.06)" } : {}) }}
                onClick={() => setPillar(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setPillar(i);
                  }
                }}>
                <span className={`text-xs font-bold ${a.value}`}>{p.title}</span>
                <span className="text-[11px] leading-snug text-neutral-300">{p.valueProp}</span>
                <span className={`inline-flex self-start border-l-2 pl-2.5 py-0.5 text-[10px] font-semibold ${a.chip}`}>
                  {p.proof}
                </span>
                <span className="mt-0.5 flex flex-wrap gap-1.5">
                  <a href={p.appRoute} className={`inline-flex min-h-[34px] w-full items-center justify-between rounded-lg px-2.5 text-[11px] font-bold ${a.cta}`} style={{ backgroundColor: "#38BDF8" }}>
                    {p.appLabel} →
                  </a>
                  <a href={p.deepDive} target="_blank" rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] w-full items-center justify-between rounded-lg border border-[#60A5FA]/60 bg-[#172554] px-2.5 text-[11px] font-semibold text-[#93C5FD] hover:bg-[#1E3A8A]" style={{ backgroundColor: "#172554", borderColor: "rgba(96,165,250,0.6)", color: "#93C5FD" }}>
                    Read Guide ↗
                  </a>
                </span>
              </div>
            );
          })}
        </div>
        <div role="tabpanel" data-testid="learn-pillar-panel"
          className="mt-3 rounded-lg border border-sky-400/60 bg-sky-950/40 px-3 py-3">
          <p className="text-sm font-semibold text-neutral-50">{active.title}</p>
          <p className="mt-0.5 text-[11px] text-sky-200/80">{active.subtitle}</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {active.takeaways.map((t) => (
              <li key={t} className="flex gap-2 text-xs leading-relaxed text-neutral-200">
                <span aria-hidden="true" className="text-sky-300">·</span>{t}
              </li>
            ))}
          </ul>
          <p data-testid="learn-pillar-proof"
            className="mt-2.5 rounded-md border border-sky-400/40 bg-neutral-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200">
            <span className="font-mono text-[10px] tracking-wider text-sky-400">LIVE PROOF</span>
            <span className="mx-1.5 text-neutral-600">|</span>{active.proof}
          </p>
          <a href={active.deepDive} target="_blank" rel="noopener noreferrer" data-testid="learn-deep-dive"
            className="mt-3 inline-flex min-h-[44px] items-center rounded-full border border-[#60A5FA]/60 bg-[#172554] px-3 text-xs font-semibold text-[#93C5FD] hover:bg-[#1E3A8A]" style={{ backgroundColor: "#172554", borderColor: "rgba(96,165,250,0.6)", color: "#93C5FD" }}>
            Deep Dive ↗
          </a>
        </div>
      </div>

      {/* Card 2 · Interactive Split & 72h Rescue Simulator */}
      <div data-testid="learn-cyoa" className="rounded-xl border border-neutral-700 bg-neutral-900 p-4">
        <h2 className="text-sm font-semibold text-neutral-100">Interactive Split & 72h Rescue Simulator</h2>
        <p className="mt-1 text-xs text-neutral-400">Pick a role, pick an outcome, watch the split move.</p>

        <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-sky-400">Role</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-xl border border-neutral-800 bg-neutral-950/80 p-1" role="group" aria-label="Role">
          {ROLES.map((r) => (
            <button key={r.id} type="button" data-tap-tight data-testid={`learn-role-${r.id}`}
              aria-pressed={role === r.id} className={pill(role === r.id)}
              onClick={() => setRole(r.id)}>{r.label}</button>
          ))}
        </div>

        <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-sky-400">Outcome</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-xl border border-neutral-800 bg-neutral-950/80 p-1" role="group" aria-label="Outcome">
          {SCENARIOS.map((s) => (
            <button key={s.id} type="button" data-tap-tight data-testid={`learn-scenario-${s.id}`}
              aria-pressed={scenario === s.id} className={pill(scenario === s.id)}
              onClick={() => setScenario(s.id)}>{s.label}</button>
          ))}
        </div>

        <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-sky-400">Split size & seats</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-xl border border-neutral-800 bg-neutral-950/80 p-1" role="group" aria-label="Preset split size">
          {PRESETS.map((p) => (
            <button key={p} type="button" data-tap-tight data-testid={`learn-preset-${p}`}
              aria-pressed={preset === p}
              className={`h-[34px] min-h-[34px] min-w-[34px] rounded-lg border px-3 text-xs font-semibold ${
                preset === p ? "border-sky-400 bg-sky-950/40 text-sky-200" : "border-neutral-700 bg-neutral-900 text-neutral-300"
              }`}
              onClick={() => handleSelectPreset(p)}>${p}</button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 rounded-xl border border-neutral-800 bg-neutral-950/80 p-1" role="group" aria-label="Number of seats">
          {SEAT_OPTIONS.map((n) => (
            <button key={n} type="button" data-tap-tight data-testid={`learn-seats-${n}`}
              aria-pressed={seats === n}
              className={`h-[34px] min-h-[34px] min-w-[34px] rounded-lg border px-3 text-xs font-semibold ${
                seats === n ? "border-emerald-400 bg-emerald-950/40 text-emerald-200" : "border-neutral-700 bg-neutral-900 text-neutral-300"
              }`}
              onClick={() => setSeats(n)}>{n} seats</button>
          ))}
        </div>

        <ol data-testid="learn-walkthrough" className="mt-4 flex flex-col gap-2">
          {steps.map((s, i) => (
            <li key={s.num} style={{ borderLeftColor: RAIL_ACCENTS[i] }} className="flex gap-2.5 rounded-lg border border-l-2 border-neutral-800 bg-neutral-950/60 px-3 py-2">
              <span aria-hidden="true" className="font-mono text-xs font-semibold text-sky-400">{s.num}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-neutral-100">{s.title}</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-neutral-400">{s.body}</span>
                {s.detail && (
                  <span
                    data-testid="learn-split-exact"
                    className="mt-1 block break-words font-mono text-[11px] font-medium text-emerald-300"
                  >
                    {s.detail}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>

        {preset >= 500 && (
          <div className="mt-3 rounded-xl border border-amber-400/50 bg-amber-950/25 p-2.5">
            <button
              type="button"
              data-tap-tight
              data-testid="learn-hold-rehearsal"
              aria-label="Protected split ($500+): hold 1.2 seconds to confirm"
              onPointerDown={startHold}
              onPointerUp={cancelHold}
              onPointerLeave={cancelHold}
              onPointerCancel={cancelHold}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
                  e.preventDefault();
                  startHold();
                }
              }}
              onKeyUp={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  cancelHold();
                }
              }}
              className="relative min-h-[44px] w-full overflow-hidden rounded-full border border-amber-400/60 bg-neutral-950/70 px-3.5 text-left text-xs font-semibold text-amber-100 select-none"
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-75 ${
                  holdConfirmed ? "bg-emerald-500/30" : "bg-amber-400/25"
                }`}
                style={{ width: `${holdConfirmed ? 100 : holdProgress}%` }}
              />
              <span className="relative z-10 flex items-center justify-between gap-2">
                <span>
                  {holdConfirmed
                    ? "Hold rehearsal locked — protected against stray taps"
                    : holding
                      ? `Hold steady... ${holdProgress}%`
                      : "Protected split ($500+): hold 1.2s to feel positive friction"}
                </span>
                <span className="font-mono text-[10px] text-amber-300">
                  {holdConfirmed ? "100%" : "1.2s"}
                </span>
              </span>
            </button>
            {holdConfirmed && (
              <p
                data-testid="learn-hold-confirmed"
                role="status"
                className="mt-1.5 text-[11px] font-medium text-emerald-300"
              >
                Confirmed ${preset} split safely — zero accidental taps
              </p>
            )}
          </div>
        )}

        <button type="button" data-tap-tight data-btn-tone="sky" data-testid="learn-try-split"
          className="mt-4 min-h-[48px] w-full rounded-xl px-4 text-sm font-semibold text-slate-950" style={{ backgroundColor: "#38BDF8" }}
          onClick={() => router.push(`/create?amount=${preset}`)}>
          Try on New →
        </button>
      </div>

      {/* Compact FAQ + multilingual circle guides (drawers, closed by default) */}
      <div data-testid="learn-drawers" className="flex flex-col gap-2">
        <details data-testid="learn-drawer-rescue" className="tb-disclosure px-4 py-1.5">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-semibold text-neutral-100">72h Self-Rescue & Security FAQ</summary>
          <div className="mt-2 flex flex-col gap-2 pb-2 text-xs leading-relaxed text-neutral-400">
            <p><strong className="text-neutral-200">What if a seat never responds?</strong> At 72h the seat self-rescues: its share returns automatically. No chase, no drama.</p>
            <p><strong className="text-neutral-200">Who holds the funds?</strong> Automated shared escrow — never a person, never an agent. Claims are one-tap with a verifiable receipt.</p>
            <p><strong className="text-neutral-200">Can a big bill bypass my cap?</strong> No. The unified USD-equivalent comfort cap runs on every bill — oversized splits get an Auto-Fit suggestion instead.</p>
            <p><strong className="text-neutral-200">Keys & secrets?</strong> TandaBill never asks for secret recovery words or private keys. Anything that does is a scam — report it.</p>
          </div>
        </details>
        <details data-testid="learn-drawer-guides" className="tb-disclosure px-4 py-1.5">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-semibold text-neutral-100">Circle Guides · EN / ES / PT / ID</summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {GUIDES.map((g) => {
              const isActive = g.code === activeGuideCode;
              return (
                <li
                  key={g.code}
                  data-active-locale={isActive ? "true" : undefined}
                  className={`flex items-start gap-2 rounded-lg px-2 py-1 text-xs leading-relaxed ${
                    isActive
                      ? "border border-sky-400/50 bg-sky-950/35 text-neutral-100"
                      : "text-neutral-300"
                  }`}
                >
                  <span className="font-mono text-[10px] font-semibold text-sky-400">{g.code}</span>
                  <span>{g.text}</span>
                </li>
              );
            })}
          </ul>
        </details>
      </div>
    </section>
  );
}

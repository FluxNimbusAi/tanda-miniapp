"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CONFIG } from "@/lib/config";
import { formatUnits6 } from "@/lib/settlementVector";
import { splitEvenly } from "@/lib/splitMath";

const ROLES = [
  { id: "friends", label: "Everyday Friends", seat: "Pick your people: up to 8 seats, one tap each." },
  { id: "freelance", label: "Freelance Milestone", seat: "Milestone clients join by @handle or wallet address." },
  { id: "agent", label: "Human-Backed Agent", seat: "Your agent seats you; a human sponsor backs the rail." },
] as const;

const SCENARIOS = [
  { id: "happy", label: "Happy Settle", step: "Settle together: everyone confirms and one-tap claims release the funds." },
  { id: "ghosts", label: "Someone Ghosts → 72h Self-Rescue", step: "A seat goes dark? 72h self-rescue returns funds automatically with no chase and no drama." },
  { id: "shield", label: "Cap Shield", step: "Cap check runs first: oversized splits Auto-Fit under your band ceiling." },
] as const;

const PRESETS = [20, 50, 100, 500] as const;
const SEAT_OPTIONS = [2, 3, 4] as const;
const HOLD_MS = 1200;

const PILLARS = [
  {
    id: "escrow",
    pill: "TandaBill Escrow",
    title: "TandaBill Escrow",
    subtitle: "The bill itself: funds in shared escrow, not pockets",
    valueProp: "$0.00 non-custodial group splits, instant settle + 72h auto-rescue",
    appRoute: "/create",
    appLabel: "Open New",
    takeaways: [
      "Funds stay locked in shared escrow until every seat confirms: nobody can run with them.",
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
      "Bands B1 to B5 set your escrow ceiling: clean settles lift it.",
      "Verified World ID enables higher split caps.",
    ],
    proof: "6 networks scored · bands B1 to B5 set $25 to $15,000 caps",
    deepDive: "https://tandabill.world/trust/",
  },
  {
    id: "save",
    pill: "TandaSave x Morpho",
    title: "TandaSave × Morpho",
    subtitle: "Spare balance that works",
    valueProp: "Direct non-custodial Morpho Re7 vaults on World Chain 480 + 1-click sovereign exit",
    appRoute: "/save",
    appLabel: "Open Save",
    takeaways: [
      "Spare balance sweeps into a Morpho reserve vault on World Chain.",
      "Vault shares stay non-custodial in your wallet with 1-tap exit.",
      "Withdraw anytime: the bill never waits on the vault.",
    ],
    proof: "Morpho vault live on World Chain · reserves stay liquid while priority holds",
    deepDive: "https://tandabill.world/#save",
  },
  {
    id: "tanda",
    pill: "$TANDA / TandaRiver",
    title: "$TANDA / TandaRiver: PoH & PoC",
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
    deepDive: "https://tandabill.world/whitepaper/",
  },
] as const;

const GUIDES = [
  { code: "EN", text: "Settle together: escrow keeps it safe, and 72h rescue has your back." },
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
  const firstSeats = r === 1 ? "Seat 1" : `Seats 1 to ${r}`;
  const restCount = seats - r;
  const restSeats = restCount === 1 ? `Seat ${seats}` : `Seats ${r + 1} to ${seats}`;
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

  const steps: Array<{ num: string; title: string; body: string; detail?: string }> = [
    { num: "01", title: "Seat the circle", body: roleDef.seat },
    {
      num: "02",
      title: "Fund escrow",
      body: `Pick $${preset} across ${seats} seats: funds lock in shared escrow, not anyone's pocket.`,
      detail: splitInfo.summary,
    },
    { num: "03", title: "Settle or rescue", body: scenarioDef.step },
    {
      num: "04",
      title: "Proof & trust",
      body:
        scenario === "ghosts"
          ? "0-penalty 72h refund receipt: standing stays intact."
          : "Every clean settle mints proof-of-contribution and lifts your HBS standing.",
    },
  ];

  const pill = (on: boolean) =>
    `min-h-[44px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition ${
      on ? "bg-slate-800 text-sky-200 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.4)]" : "obsidian-tonal-well text-slate-300"
    }`;

  return (
    <section
      data-testid="learn-hub"
      data-lang={lang}
      data-initial-locale={initialLocale}
      className="tb-cq flex w-full flex-col gap-6 pb-24 min-[960px]:pb-8"
    >
      {/* Card 1: Clean Segmented Product Spotlight (Max Border Depth 1, Zero 2px Neon Soup) */}
      <div data-testid="learn-pillars" className="flex flex-col gap-3">
        <div className="space-y-1">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#38BDF8]">
            Product Suite
          </p>
          <h2 className="text-base font-bold text-slate-100">
            Four connected primitives, zero custodial risk
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Product pillars"
          className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#070B14] p-1.5 min-[640px]:grid-cols-4"
        >
          {PILLARS.map((p, i) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              data-tap-tight="true"
              aria-selected={pillar === i}
              data-testid={`learn-pillar-${p.id}`}
              onClick={() => setPillar(i)}
              className={`min-h-[44px] whitespace-nowrap rounded-xl border px-3 text-center text-xs font-semibold transition ${
                pillar === i
                  ? "border-sky-400/55 bg-sky-500/15 text-sky-50 shadow-[inset_0_1px_0_rgba(56,189,248,0.22)]"
                  : "border-transparent bg-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {p.pill}
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          data-testid="learn-pillar-panel"
          className="tb-instrument-card rounded-2xl border border-line bg-[#0B0B0F] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-base font-bold text-slate-50">{active.title}</p>
              <p className="mt-0.5 text-xs text-sky-300/90">{active.subtitle}</p>
            </div>
            <span className="font-mono text-[11px] font-semibold text-emerald-300">
              {active.valueProp}
            </span>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {active.takeaways.map((t) => (
              <li key={t} className="flex gap-2 text-xs leading-relaxed text-slate-200">
                <span aria-hidden="true" className="text-sky-300">·</span>
                <span>{t}</span>
              </li>
            ))}
          </ul>
          <p
            data-testid="learn-pillar-proof"
            className="obsidian-tonal-well mt-4 rounded-xl px-3 py-2 text-[11px] font-semibold text-sky-200"
          >
            <span className="font-mono text-[10px] tracking-wider text-sky-400">LIVE PROOF</span>
            <span className="mx-1.5 text-slate-600">|</span>
            {active.proof}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={active.appRoute}
              className="obsidian-btn-quiet inline-flex min-h-[44px] items-center rounded-full px-4 text-xs font-semibold text-sky-200"
            >
              {active.appLabel} →
            </a>
            <a
              href={active.deepDive}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="learn-deep-dive"
              className="obsidian-btn-quiet inline-flex min-h-[44px] items-center rounded-full px-4 text-xs font-semibold text-slate-200"
            >
              Deep Dive ↗
            </a>
          </div>
        </div>
      </div>

      {/* Card 2: Interactive Split & 72h Rescue Simulator */}
      <div data-testid="learn-cyoa" className="tb-instrument-card rounded-2xl border border-line bg-[#0B0B0F] p-5">
        <h2 className="text-base font-bold text-slate-100">Interactive Split &amp; 72h Rescue Simulator</h2>
        <p className="mt-1 text-xs text-slate-400">Pick a role, pick an outcome, watch the split move.</p>

        <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-sky-400">Role</p>
        <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="Role">
          {ROLES.map((r) => (
            <button key={r.id} type="button" data-tap-tight data-testid={`learn-role-${r.id}`}
              aria-pressed={role === r.id} className={pill(role === r.id)}
              onClick={() => setRole(r.id)}>{r.label}</button>
          ))}
        </div>

        <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-sky-400">Outcome</p>
        <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="Outcome">
          {SCENARIOS.map((s) => (
            <button key={s.id} type="button" data-tap-tight data-testid={`learn-scenario-${s.id}`}
              aria-pressed={scenario === s.id} className={pill(scenario === s.id)}
              onClick={() => setScenario(s.id)}>{s.label}</button>
          ))}
        </div>

        <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-sky-400">Split size &amp; seats</p>
        <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="Preset split size">
          {PRESETS.map((p) => (
            <button key={p} type="button" data-tap-tight data-testid={`learn-preset-${p}`}
              aria-pressed={preset === p}
              className={`min-h-[44px] min-w-[44px] rounded-full px-3.5 text-xs font-semibold ${
                preset === p ? "bg-slate-800 text-sky-200 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.4)]" : "obsidian-tonal-well text-slate-300"
              }`}
              onClick={() => handleSelectPreset(p)}>${p}</button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Number of seats">
          {SEAT_OPTIONS.map((n) => (
            <button key={n} type="button" data-tap-tight data-testid={`learn-seats-${n}`}
              aria-pressed={seats === n}
              className={`min-h-[44px] min-w-[44px] rounded-full px-3.5 text-xs font-semibold ${
                seats === n ? "bg-emerald-500/15 text-emerald-200 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.4)]" : "obsidian-tonal-well text-slate-300"
              }`}
              onClick={() => setSeats(n)}>{n} seats</button>
          ))}
        </div>

        <ol data-testid="learn-walkthrough" className="obsidian-tonal-well mt-4 divide-y divide-slate-800/70 rounded-xl px-4">
          {steps.map((s) => (
            <li key={s.num} className="flex gap-3 py-3">
              <span aria-hidden="true" className="font-mono text-xs font-bold text-sky-400">{s.num}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-slate-100">{s.title}</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-400">{s.body}</span>
                {s.detail && (
                  <span
                    data-testid="learn-split-exact"
                    className="mt-1 block break-words font-mono text-[11px] font-medium text-emerald-300 tabular-nums"
                  >
                    {s.detail}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>

        {preset >= 500 && (
          <div className="obsidian-tonal-well mt-3 rounded-xl p-3">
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
              className="relative min-h-[48px] w-full overflow-hidden rounded-full border border-amber-400/50 bg-[#070B14] px-4 text-left text-xs font-semibold text-amber-100 select-none"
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
                    ? "Hold rehearsal locked: protected against stray taps"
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
                Confirmed ${preset} split safely with zero accidental taps
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          data-cta
          data-testid="learn-try-split"
          className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-rose-500 px-6 text-sm font-bold text-background hover:bg-rose-600"
          onClick={() => {
            const normLang = (lang || "").trim().toLowerCase();
            const langParam =
              normLang && normLang !== "en"
                ? `&lang=${encodeURIComponent(normLang)}`
                : "";
            router.push(`/create?amount=${preset}${langParam}`);
          }}
        >
          Try on New →
        </button>
      </div>

      {/* Compact FAQ + multilingual circle guides */}
      <div data-testid="learn-drawers" className="flex flex-col gap-2">
        <details data-testid="learn-drawer-rescue" className="tb-disclosure px-4 py-1.5">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-semibold text-neutral-100">72h Self-Rescue &amp; Security FAQ</summary>
          <div className="mt-2 flex flex-col gap-2 pb-2 text-xs leading-relaxed text-neutral-400">
            <p><strong className="text-neutral-200">What if a seat never responds?</strong> At 72h the seat self-rescues: its share returns automatically. No chase, no drama.</p>
            <p><strong className="text-neutral-200">Who holds the funds?</strong> Automated shared escrow: never a person, never an agent. Claims are one-tap with a verifiable receipt.</p>
            <p><strong className="text-neutral-200">Can a big bill bypass my cap?</strong> No. The unified USD-equivalent comfort cap runs on every bill: oversized splits get an Auto-Fit suggestion instead.</p>
            <p><strong className="text-neutral-200">Keys &amp; secrets?</strong> TandaBill never asks for secret recovery words or private keys. Anything that asks for them is not TandaBill, so never share them.</p>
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
                      ? "bg-sky-950/35 text-neutral-100"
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

      <div
        data-testid="learn-legal-links"
        className="flex flex-wrap items-center justify-center gap-5 border-t border-slate-400/10 pt-3 text-xs text-slate-400"
      >
        <a
          href={CONFIG.faqUrl}
          target="_blank"
          rel="noreferrer"
          data-testid="learn-faq-link"
          className="inline-flex min-h-[44px] items-center font-medium text-slate-300 transition hover:text-sky-300"
        >
          Security &amp; Technical FAQ ↗
        </a>
        <Link
          href="/privacy"
          data-testid="learn-privacy-link"
          className="inline-flex min-h-[44px] items-center font-medium text-slate-300 transition hover:text-sky-300"
        >
          Privacy
        </Link>
        <Link
          href="/terms"
          data-testid="learn-terms-link"
          className="inline-flex min-h-[44px] items-center font-medium text-slate-300 transition hover:text-sky-300"
        >
          Terms
        </Link>
      </div>
    </section>
  );
}

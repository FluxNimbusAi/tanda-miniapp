"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * U6-F (owner directive 2026-12-14, card t_9d121030): the TON.org-inspired
 * interactive Learn hub — TWO sleek cards, clean & uncluttered:
 *   Card 1 · CYOA Split & 72h Rescue Sandbox (role x outcome pills, $25/$85/
 *           $250 chips, 01->04 step preview, "Try on New").
 *   Card 2 · TON-style horizontal pill switcher across the 4-product suite:
 *           one high-contrast spotlight card swaps in place (3 bullets +
 *           live proof stat + allowlisted Deep Dive), compact FAQ below.
 * No /try bloat: no duplicate headers, no debug stepper, no fee copy, no
 * feedback forms, zero brand-banned fee strings. Deep-dive links stay inside the owner
 * allowlist (tandabill.world · fluxnimbusai.com/tandabill/*).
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

const PRESETS = [25, 85, 250] as const;

const PILLARS = [
  {
    id: "escrow",
    pill: "TandaBill Escrow",
    title: "TandaBill Escrow",
    subtitle: "The bill itself — funds in contract, not pockets",
    takeaways: [
      "Funds sit in the contract until every seat confirms — nobody can run with them.",
      "72h self-rescue: a dark seat means money returns automatically.",
      "One-tap claims; every settle leaves on-chain proof.",
    ],
    proof: "On-chain receipts for every settle · funds never touch pockets",
    deepDive: "https://tandabill.world",
  },
  {
    id: "hbs",
    pill: "TandaHBS Trust",
    title: "TandaHBS Trust",
    subtitle: "Who you settle with, scored",
    takeaways: [
      "Trust is scored from wallet history across 6 chains.",
      "Bands B1–B5 set your escrow ceiling — clean settles lift it.",
      "Human-backed mandates unlock bigger circles.",
    ],
    proof: "6 chains scored · bands B1–B5 set $25–$15,000 caps",
    deepDive: "https://fluxnimbusai.com/tandabill/trust",
  },
  {
    id: "save",
    pill: "TandaSave x Morpho",
    title: "TandaSave × Morpho",
    subtitle: "Spare balance that works",
    takeaways: [
      "Spare balance sweeps into a Morpho reserve vault on World Chain.",
      "Yield compounds while escrow priority stays intact.",
      "Withdraw anytime — the bill never waits on the vault.",
    ],
    proof: "Morpho vault live on World Chain · yield while priority holds",
    deepDive: "https://fluxnimbusai.com/tandabill/save",
  },
  {
    id: "tanda",
    pill: "$TANDA & World ID",
    title: "$TANDA & World ID",
    subtitle: "Participation you can bank",
    takeaways: [
      "Clean settles mint proof-of-contribution.",
      "Proof compounds into your HBS standing.",
      "River rewards weight real participation, not noise.",
    ],
    proof: "Proof-of-contribution compiles into HBS standing",
    deepDive: "https://fluxnimbusai.com/tandabill/tanda",
  },
] as const;

const GUIDES = [
  { code: "EN", text: "Settle together — escrow keeps it safe, and 72h rescue has your back." },
  { code: "ES", text: "Acuerden juntos: el escrow lo protege y el rescate de 72 h los cubre." },
  { code: "PT", text: "Combinem juntos: o escrow protege e o resgate de 72 h cobre você." },
  { code: "ID", text: "Sepakat bersama: escrow menjaga, dan penyelamatan 72 jam mengawal Anda." },
] as const;

type RoleId = (typeof ROLES)[number]["id"];
type ScenarioId = (typeof SCENARIOS)[number]["id"];

export function LearnHub({ lang, initialLocale }: { lang: string; initialLocale: string }) {
  const router = useRouter();
  const [role, setRole] = useState<RoleId>("friends");
  const [scenario, setScenario] = useState<ScenarioId>("happy");
  const [preset, setPreset] = useState<number>(85);
  const [pillar, setPillar] = useState(0);

  const roleDef = ROLES.find((r) => r.id === role) ?? ROLES[0];
  const scenarioDef = SCENARIOS.find((s) => s.id === scenario) ?? SCENARIOS[0];
  const active = PILLARS[pillar] ?? PILLARS[0];

  // 01->04 step preview (owner 12-14): numbered, one screen, no debug chrome.
  const steps = [
    { num: "01", title: "Seat the circle", body: roleDef.seat },
    { num: "02", title: "Fund escrow", body: `Pick $${preset} — funds lock in contract escrow, not anyone’s pocket.` },
    { num: "03", title: "Settle or rescue", body: scenarioDef.step },
    { num: "04", title: "Proof & trust", body: "Every clean settle mints proof-of-contribution and lifts your HBS standing." },
  ];

  const pill = (on: boolean) =>
    `min-h-[44px] shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-semibold ${
      on ? "border-sky-400 bg-sky-950/40 text-sky-200" : "border-neutral-700 bg-neutral-900 text-neutral-300"
    }`;

  return (
    <section
      data-testid="learn-hub"
      data-lang={lang}
      data-initial-locale={initialLocale}
      className="flex w-full flex-col gap-4"
    >
      {/* Card 1 · CYOA Split & 72h Rescue Sandbox */}
      <div data-testid="learn-cyoa" className="rounded-xl border border-neutral-700 bg-neutral-900 p-4">
        <h2 className="text-sm font-semibold text-neutral-100">CYOA Split & 72h Rescue Sandbox</h2>
        <p className="mt-1 text-xs text-neutral-400">Pick a role, pick an outcome, watch the split move.</p>

        <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-sky-400">Role</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Role">
          {ROLES.map((r) => (
            <button key={r.id} type="button" data-tap-tight data-testid={`learn-role-${r.id}`}
              aria-pressed={role === r.id} className={pill(role === r.id)}
              onClick={() => setRole(r.id)}>{r.label}</button>
          ))}
        </div>

        <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-sky-400">Outcome</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Outcome">
          {SCENARIOS.map((s) => (
            <button key={s.id} type="button" data-tap-tight data-testid={`learn-scenario-${s.id}`}
              aria-pressed={scenario === s.id} className={pill(scenario === s.id)}
              onClick={() => setScenario(s.id)}>{s.label}</button>
          ))}
        </div>

        <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-sky-400">Split size</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Preset split size">
          {PRESETS.map((p) => (
            <button key={p} type="button" data-tap-tight data-testid={`learn-preset-${p}`}
              aria-pressed={preset === p}
              className={`min-h-[44px] min-w-[44px] rounded-full border px-3.5 text-xs font-semibold ${
                preset === p ? "border-sky-400 bg-sky-950/40 text-sky-200" : "border-neutral-700 bg-neutral-900 text-neutral-300"
              }`}
              onClick={() => setPreset(p)}>${p}</button>
          ))}
        </div>

        <ol data-testid="learn-walkthrough" className="mt-4 flex flex-col gap-2">
          {steps.map((s) => (
            <li key={s.num} className="flex gap-2.5 rounded-lg border border-neutral-800 bg-neutral-950/60 px-3 py-2">
              <span aria-hidden="true" className="font-mono text-xs font-semibold text-sky-400">{s.num}</span>
              <span>
                <span className="block text-xs font-semibold text-neutral-100">{s.title}</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-neutral-400">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>

        <button type="button" data-tap-tight data-testid="learn-try-split"
          className="mt-4 min-h-[44px] w-full rounded-full bg-sky-500 px-4 text-sm font-semibold text-neutral-950"
          onClick={() => router.push(`/create?amount=${preset}`)}>
          Try on New →
        </button>
      </div>

      {/* Card 2 · TON-style horizontal pill switcher — one spotlight, swaps in place */}
      <div data-testid="learn-pillars" className="rounded-xl border border-neutral-700 bg-neutral-900 p-4">
        <h2 className="text-sm font-semibold text-neutral-100">Product spotlight — tap a pill</h2>
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Product pillars">
          {PILLARS.map((p, i) => (
            <button key={p.id} type="button" role="tab" data-tap-tight data-testid={`learn-pillar-${p.id}`}
              aria-selected={pillar === i} className={pill(pillar === i)}
              onClick={() => setPillar(i)}>{p.pill}</button>
          ))}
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
            className="mt-3 inline-flex min-h-[44px] items-center rounded-full border border-sky-400/60 px-3 text-xs font-semibold text-sky-300">
            Deep Dive ↗️
          </a>
        </div>
      </div>

      {/* Compact FAQ + multilingual circle guides (drawers, closed by default) */}
      <div data-testid="learn-drawers" className="flex flex-col gap-2">
        <details data-testid="learn-drawer-rescue" className="rounded-xl border border-neutral-700 bg-neutral-900 px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-neutral-100">72h Self-Rescue & Security FAQ</summary>
          <div className="mt-2 flex flex-col gap-2 text-xs leading-relaxed text-neutral-400">
            <p><strong className="text-neutral-200">What if a seat never responds?</strong> At 72h the seat self-rescues: its share returns automatically. No chase, no drama.</p>
            <p><strong className="text-neutral-200">Who holds the funds?</strong> The escrow contract — never a person, never an agent. Claims are one-tap and on-chain.</p>
            <p><strong className="text-neutral-200">Can a big bill bypass my cap?</strong> No. The unified USD-equivalent comfort cap runs on every bill — oversized splits get an Auto-Fit suggestion instead.</p>
            <p><strong className="text-neutral-200">Keys & secrets?</strong> TandaBill never asks for seed phrases. Anything that does is a scam — report it.</p>
          </div>
        </details>
        <details data-testid="learn-drawer-guides" className="rounded-xl border border-neutral-700 bg-neutral-900 px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-neutral-100">Circle Guides · EN / ES / PT / ID</summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {GUIDES.map((g) => (
              <li key={g.code} className="flex gap-2 text-xs leading-relaxed text-neutral-300">
                <span className="font-mono text-[10px] font-semibold text-sky-400">{g.code}</span>
                <span>{g.text}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </section>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";

/**
 * U5-P0 (owner directive 2026-12-13): the Single-Card 30s Split Simulator —
 * the Learn tab's core. One card, one amount, N seats; the four escrow steps
 * animate without a wallet, a chain, or any fetch. Copy is mechanism-only
 * (no product claims beyond the shipped 72h auto-refund + whole-circle
 * confirm laws). Links out: /trust, /circles; /privacy + /terms in the footer.
 */
const STEPS = [
  { n: 1, title: "Create", body: "One card locks the total and the seat count. Seats are held, not charged." },
  { n: 2, title: "Pay", body: "Each seat pays its share into escrow. Nobody can touch another seat's money." },
  { n: 3, title: "Confirm", body: "The circle confirms. Money moves only when the whole circle confirms." },
  { n: 4, title: "Settle", body: "Escrow releases to the payee. A stalled seat is auto-refunded when the 72h clock runs out." },
] as const;

const SCENARIOS = [
  { label: "$20 Lunch · 2", amount: 20, seats: 2 },
  { label: "$85 Dinner · 4", amount: 85, seats: 4 },
  { label: "$240 Trip · 6", amount: 240, seats: 6 },
] as const;

export function SingleCardSplitSimulator() {
  const [amount, setAmount] = useState(85);
  const [seats, setSeats] = useState(4);
  const [step, setStep] = useState(0); // 0 = idle, 1..4 = revealed
  const [running, setRunning] = useState(false);
  const [rescue, setRescue] = useState(false); // Sprint (owner 12-14): 1-tap 72h Self-Rescue preview

  const perSeat = seats > 0 ? (amount / seats).toFixed(2) : "0.00";

  const run = () => {
    if (running) return;
    setRunning(true);
    setStep(0);
    STEPS.forEach((_, i) => setTimeout(() => setStep(i + 1), (i + 1) * 750));
    setTimeout(() => setRunning(false), STEPS.length * 750 + 400);
  };

  return (
    <section className="flex flex-col gap-4" data-testid="split-simulator">
      <div>
        <h1 className="text-lg font-bold tracking-tight text-foreground">
          Single-Card Split Simulator
        </h1>
        <p className="text-sm text-slate-400">
          See a split move in 30 seconds — one card, seats, escrow, settle. No wallet needed.
        </p>
      </div>

      {/* Amount + seats + live per-seat math */}
      <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
        <label className="flex flex-col gap-1 text-2xs text-slate-400">
          Total ($)
          <input
            type="number"
            min={1}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value) || 0)}
            className="h-11 w-24 rounded-lg border border-white/10 bg-background px-2 text-sm text-foreground"
            aria-label="Split total in dollars"
          />
        </label>
        <label className="flex flex-col gap-1 text-2xs text-slate-400">
          Seats
          <select
            value={seats}
            onChange={(e) => setSeats(Number(e.target.value))}
            className="h-11 w-20 rounded-lg border border-white/10 bg-background px-2 text-sm text-foreground"
            aria-label="Number of seats"
          >
            {[2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <div className="ml-auto text-right">
          <div className="text-2xs text-slate-400">per seat</div>
          <div className="text-base font-bold text-rose-400" data-testid="sim-per-seat">
            ${perSeat}
          </div>
        </div>
      </div>

      {/* Sprint (owner 12-14): quick scenario chips */}
      <div data-testid="sim-scenarios" className="flex flex-wrap gap-1.5">
        {SCENARIOS.map((s) => {
          const on = amount === s.amount && seats === s.seats;
          return (
            <button
              key={s.label}
              type="button"
              data-testid={`sim-scenario-${s.amount}`}
              aria-pressed={on}
              onClick={() => {
                setAmount(s.amount);
                setSeats(s.seats);
              }}
              className={`min-h-[44px] rounded-full border px-3 text-2xs font-semibold ${
                on
                  ? "border-[#FF3B9A]/60 bg-[#FF3B9A]/15 text-[#FF3B9A]"
                  : "border-white/10 bg-white/5 text-slate-200"
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {/* Run button */}
      <button
        type="button"
        onClick={run}
        disabled={running}
        data-testid="sim-run"
        className="min-h-[44px] rounded-xl bg-rose-500 px-4 text-sm font-semibold text-white disabled:opacity-60"
      >
        {running ? "Running…" : "Run the 30s split"}
      </button>

      {/* Sprint (owner 12-14): 1-tap 72h Self-Rescue */}
      <button
        type="button"
        data-testid="sim-self-rescue"
        aria-pressed={rescue}
        onClick={() => setRescue((v) => !v)}
        className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold ${
          rescue
            ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
            : "border-white/10 bg-white/5 text-slate-200"
        }`}
      >
        {rescue ? "✓ 72h Self-Rescue armed" : "Test 72h Self-Rescue"}
      </button>

      {/* The four escrow steps */}
      <ol className="flex flex-col gap-2">
        {STEPS.map((s) => {
          const state = step >= s.n ? (step === s.n ? "active" : "done") : "idle";
          return (
            <li
              key={s.n}
              data-testid={`sim-step-${s.n}`}
              data-state={state}
              className={`rounded-xl border p-3 transition-colors ${
                state === "idle"
                  ? "border-white/10 bg-white/5 opacity-50"
                  : state === "active"
                    ? "border-rose-500/60 bg-rose-500/10"
                    : "border-emerald-500/40 bg-emerald-500/5"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-2xs font-bold">
                  {s.n}
                </span>
                <span className="text-sm font-semibold text-foreground">{s.title}</span>
              </div>
              <p className="mt-1 text-2xs text-slate-400">{s.body}</p>
            </li>
          );
        })}
      </ol>

      {rescue && (
        <p
          data-testid="sim-rescue-note"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-2xs text-amber-200"
        >
          Self-rescue armed: if a seat stalls, the 72h clock refunds it automatically — escrow never strands money.
        </p>
      )}

      {/* Explore links */}
      <div className="flex gap-2">
        <Link
          href="/#wallet-trust-showcase"
          className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-center text-2xs font-semibold text-slate-200"
        >
          How trust works
        </Link>
        <Link
          href="/circles"
          className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-center text-2xs font-semibold text-slate-200"
        >
          Your circles
        </Link>
      </div>

      {/* Sprint (owner 12-14): clean Trust Caps + Safety FAQ drawers */}
      <details data-testid="sim-trust-caps-drawer" className="rounded-xl border border-white/10 bg-white/5 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-foreground">Trust Caps</summary>
        <div className="mt-2 flex flex-col gap-2 text-2xs text-slate-400">
          <p>
            Every bill is checked against your TandaHBS band&apos;s USD-equivalent comfort cap
            before escrow locks — a ceiling that keeps splits small, safe, and inside your trust band.
          </p>
          <p>
            The cap shows live on /create before you fund. New wallets start calm (Band 1)
            and grow with clean settlements.
          </p>
        </div>
      </details>
      <details data-testid="sim-safety-faq-drawer" className="rounded-xl border border-white/10 bg-white/5 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-foreground">Safety FAQ</summary>
        <div className="mt-2 flex flex-col gap-2 text-2xs text-slate-400">
          <p>
            <strong className="text-slate-200">What if a seat doesn&apos;t pay?</strong>{" "}
            The 72h clock auto-refunds a stalled seat — escrow never strands money.
          </p>
          <p>
            <strong className="text-slate-200">Can anyone move my share?</strong>{" "}
            No. Money moves only when the whole circle confirms, and every leg is event-sourced on-chain.
          </p>
          <p>
            <strong className="text-slate-200">USDC or WLD?</strong>{" "}
            Checkout settles in USDC or WLD — your pick, under one USD-equivalent cap.
          </p>
        </div>
      </details>

      <div className="flex justify-center gap-4 text-2xs text-slate-500">
        <Link href="/privacy" className="underline">Privacy</Link>
        <Link href="/terms" className="underline">Terms</Link>
      </div>
    </section>
  );
}
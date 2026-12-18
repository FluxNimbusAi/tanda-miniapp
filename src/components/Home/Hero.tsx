"use client";

import type React from "react";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { signInAtIntent } from "@/lib/signInIntent";

const HERO_PROOFS = [
  "$0 Protocol Fee",
  "5-Min Exact Approvals",
  "72h Auto-Refund",
  "6 Chains Keyless",
] as const;

export const HomeHero = ({
  signedIn,
  liveBillHref,
}: {
  signedIn: boolean;
  liveBillHref: string;
}) => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  void liveBillHref;

  const onCreate = () => {
    if (signedIn) {
      router.push("/create");
      return;
    }
    setBusy(true);
    void signInAtIntent("/create").finally(() => setBusy(false));
  };

  return (
    <section
      data-testid="home-hero"
      aria-label="TandaBill flagship products"
      className="flex w-full min-w-0 flex-col gap-6"
    >
      <div className="space-y-4">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#38BDF8]">
          01 · Non-Custodial Escrow
        </p>
        <h1
          data-testid="home-hero-headline"
          className="max-w-2xl text-2xl font-bold leading-tight tracking-tight text-foreground min-[960px]:text-4xl"
        >
          Split bills and work in non-custodial escrow.
        </h1>
        <p className="max-w-xl text-sm leading-relaxed text-slate-300">
          Funds move on World Chain only when every seat confirms, or 100% auto-refunds after 72 hours at $0 fee.
        </p>

        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
          <button
            type="button"
            data-cta
            data-testid="empty-cta-create"
            disabled={busy}
            onClick={onCreate}
            className="inline-flex h-12 min-h-[44px] items-center justify-center rounded-full bg-rose-500 px-6 text-sm font-bold text-background transition hover:bg-rose-600 disabled:opacity-60"
          >
            {busy ? "Opening sign-in…" : "Create a split →"}
          </button>
          <Link
            href="/save"
            data-testid="crown-cta-save"
            className="obsidian-btn-quiet inline-flex h-12 min-h-[44px] items-center justify-center rounded-full px-6 text-sm font-semibold text-slate-200"
          >
            Open TandaSave reserves →
          </Link>
        </div>

        <ul
          data-testid="hero-proof-strip"
          aria-label="Protocol safety guarantees"
          className="flex flex-wrap gap-2 pt-1"
        >
          {HERO_PROOFS.map((proof) => (
            <li
              key={proof}
              className="obsidian-tonal-well rounded-full px-3 py-1.5 font-mono text-[11px] font-medium text-slate-300"
            >
              {proof}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid grid-cols-1 gap-3 min-[960px]:grid-cols-2 min-[960px]:gap-5">
        <article
          data-testid="crown-card-escrow"
          style={{ "--crown-accent": "#FF3B9A" } as React.CSSProperties}
          className="obsidian-glass flex min-w-0 flex-col justify-between gap-2 rounded-2xl border border-slate-800/80 bg-[#0D1526]/85 p-4"
        >
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-[#FF3B9A]" aria-hidden="true" />
            <h2 className="text-sm font-bold tracking-tight text-foreground">
              TandaBill Escrow
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            Group dinners, rent, and P2P milestones settle atomically once every confirmed seat signs in USDC or WLD.
          </p>
        </article>

        <article
          data-testid="crown-card-save"
          style={{ "--crown-accent": "#38BDF8" } as React.CSSProperties}
          className="obsidian-glass flex min-w-0 flex-col justify-between gap-2 rounded-2xl border border-slate-800/80 bg-[#0D1526]/85 p-4"
        >
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-[#38BDF8]" aria-hidden="true" />
            <h2 className="text-sm font-bold tracking-tight text-foreground">
              TandaSave Reserves
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            Park idle USDC or WLD in non-custodial Morpho vaults on World Chain. Liquid at all times under your own keys.
          </p>
        </article>
      </div>
    </section>
  );
};

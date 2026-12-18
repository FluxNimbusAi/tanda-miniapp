"use client";

import type React from "react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signInAtIntent } from "@/lib/signInIntent";

const DEFAULT_VAULT_METRIC = "6.85% USDC · 1.43% WLD APY";

type MorphoApiVault = {
  assetSymbol?: string | null;
  openApy?: number | null;
  apy?: number | null;
};

export const HomeHero = ({
  signedIn,
  liveBillHref,
}: {
  signedIn: boolean;
  liveBillHref: string;
}) => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [vaultMetric, setVaultMetric] = useState(DEFAULT_VAULT_METRIC);
  void liveBillHref;

  useEffect(() => {
    let alive = true;
    const fetchFn = typeof globalThis.fetch === "function" ? globalThis.fetch : null;
    if (!fetchFn) return;
    fetchFn("/api/morpho-save", { cache: "no-store" })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((body: { vaults?: MorphoApiVault[] } | null) => {
        if (!alive || !body || !Array.isArray(body.vaults)) return;
        const usdcV = body.vaults.find(
          (v) => String(v.assetSymbol ?? "").toUpperCase() === "USDC",
        );
        const wldV = body.vaults.find(
          (v) => String(v.assetSymbol ?? "").toUpperCase() === "WLD",
        );
        const usdcRate =
          typeof usdcV?.openApy === "number"
            ? usdcV.openApy
            : typeof usdcV?.apy === "number"
              ? usdcV.apy
              : null;
        const wldRate =
          typeof wldV?.openApy === "number"
            ? wldV.openApy
            : typeof wldV?.apy === "number"
              ? wldV.apy
              : null;
        if (usdcRate !== null && wldRate !== null) {
          setVaultMetric(`${usdcRate.toFixed(2)}% USDC · ${wldRate.toFixed(2)}% WLD APY`);
        }
      })
      .catch(() => {
        /* retain default fallback rate silently */
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleEscrowClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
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
      className="flex w-full min-w-0 flex-col gap-5"
    >
      <div className="space-y-1.5">
        <p
          data-testid="home-chain-badge"
          className="text-[11px] font-medium text-[#F7931A]"
        >
          World Chain · 480
        </p>
        <h1
          data-testid="home-hero-headline"
          className="text-lg font-bold tracking-tight text-foreground min-[960px]:text-2xl"
        >
          TandaBill
        </h1>
        <p className="max-w-2xl text-xs leading-relaxed text-slate-300 min-[640px]:text-sm">
          Split group bills and milestones in non-custodial escrow, or earn variable yield in Morpho vaults under your own keys.
        </p>
      </div>

      <div className="tb-hero-cards-grid grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[960px]:gap-5">
        <Link
          href="/create"
          data-testid="empty-cta-create"
          onClick={handleEscrowClick}
          aria-disabled={busy ? "true" : undefined}
          className="tb-instrument-card group block min-h-[48px] p-4 transition hover:border-rose-500/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          <article
            data-testid="crown-card-escrow"
            style={{ "--crown-accent": "#FF3B9A" } as React.CSSProperties}
            className="flex h-full min-w-0 flex-col justify-between gap-2.5"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#FF3B9A]" aria-hidden="true" />
                <h2 className="text-sm font-bold tracking-tight text-foreground">
                  TandaBill · Multi-Sig Escrow
                </h2>
              </div>
              <p
                data-testid="hero-escrow-metric"
                className="font-mono text-base font-bold tabular-nums text-[#FF3B9A]"
              >
                $0 Fee · Multi-Seat Split
              </p>
              <p className="text-xs leading-relaxed text-slate-300">
                Lock USDC or WLD on World Chain. Funds release only when every seat confirms, or 100% auto-refunds in 72h.
              </p>
            </div>
            <div className="flex items-center justify-end pt-1">
              <span
                data-cta=""
                className="inline-flex min-h-[44px] items-center rounded-xl bg-rose-500 px-3.5 text-xs font-bold text-background transition group-hover:bg-rose-600"
              >
                {busy ? "Opening sign-in…" : "Start Split →"}
              </span>
            </div>
          </article>
        </Link>

        <Link
          href="/save"
          data-testid="crown-cta-save"
          className="tb-instrument-card group block min-h-[48px] p-4 transition hover:border-sky-400/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <article
            data-testid="crown-card-save"
            style={{ "--crown-accent": "#38BDF8" } as React.CSSProperties}
            className="flex h-full min-w-0 flex-col justify-between gap-2.5"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#38BDF8]" aria-hidden="true" />
                <h2 className="text-sm font-bold tracking-tight text-foreground">
                  TandaSave · Vault Yield
                </h2>
              </div>
              <p
                data-testid="hero-save-metric"
                className="font-mono text-base font-bold tabular-nums text-[#38BDF8]"
              >
                {vaultMetric}
              </p>
              <p className="text-xs leading-relaxed text-slate-300">
                Earn variable yield in non-custodial Morpho vaults under your own keys. Instant exit, zero lockups.
              </p>
            </div>
            <div className="flex items-center justify-end pt-1">
              <span className="obsidian-tonal-well inline-flex min-h-[44px] items-center rounded-xl px-3.5 text-xs font-semibold text-[#38BDF8] transition group-hover:text-sky-200">
                Open Vaults →
              </span>
            </div>
          </article>
        </Link>
      </div>

      <p
        data-testid="hero-proof-strip"
        className="font-mono text-[11px] leading-relaxed text-slate-400 tabular-nums"
      >
        $0 Protocol Fee · 5-Min Exact Permit2 · 72h Self-Rescue · 6 Chains Keyless
      </p>
    </section>
  );
};

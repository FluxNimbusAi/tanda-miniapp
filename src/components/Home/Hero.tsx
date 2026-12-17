"use client";

// IHITL Home Tab Restructure (2026-12-17): Two Crowns top row above TandaHBS
// ethical centerpiece & live 6-chain scanner, deleting the old redundant
// slogan card while keeping sign-in AT INTENT via signInAtIntent("/create")
// and preserving dark-ink (text-background) + Fitts >=44px touch floors.
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { signInAtIntent } from "@/lib/signInIntent";

export const HomeHero = ({
  signedIn,
  liveBillHref,
}: {
  signedIn: boolean;
  /** Strictly Mainnet-profile proof href resolved server-side in app/page.tsx. */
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
      className="grid w-full min-w-0 grid-cols-2 gap-2.5"
    >
      <article
        data-testid="crown-card-escrow"
        style={{ borderColor: "#FF3B9A" }}
        className="obsidian-glass flex min-w-0 flex-col justify-between gap-2 overflow-hidden rounded-2xl border bg-[#0D1526] p-3"
      >
        <div className="min-w-0 space-y-1.5">
          <h1
            data-testid="home-hero-headline"
            className="min-w-0 text-sm font-bold leading-snug tracking-tight text-foreground"
          >
            TandaBill Escrow
          </h1>
          <p className="min-w-0 text-xs leading-relaxed text-slate-300">
            Split tabs &amp; P2P work safely. Funds move only when every seat confirms, or 100% auto-refunds after 72h.
          </p>
        </div>
        <button
          type="button"
          data-cta
          data-testid="empty-cta-create"
          disabled={busy}
          onClick={onCreate}
          className="mt-auto inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-xl bg-rose-500 px-2.5 py-2 text-center text-xs font-bold leading-tight text-background hover:bg-rose-600 disabled:opacity-60"
        >
          {busy ? "Opening sign-in…" : "Create a split →"}
        </button>
      </article>

      <article
        data-testid="crown-card-save"
        style={{ borderColor: "#38BDF8" }}
        className="obsidian-glass flex min-w-0 flex-col justify-between gap-2 overflow-hidden rounded-2xl border bg-[#0D1526] p-3"
      >
        <div className="min-w-0 space-y-1.5">
          <h2 className="min-w-0 text-sm font-bold leading-snug tracking-tight text-foreground">
            TandaSave Reserves
          </h2>
          <p className="min-w-0 text-xs leading-relaxed text-slate-300">
            Set aside USDC or WLD in non-custodial Morpho vaults. Always liquid, always your keys.
          </p>
        </div>
        <Link
          href="/save"
          data-btn-tone="sky"
          data-testid="crown-cta-save"
          className="mt-auto inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-xl bg-[#38BDF8] px-2.5 py-2 text-center text-xs font-bold leading-tight text-background hover:bg-[#0EA5E9]"
        >
          Open reserves →
        </Link>
      </article>
    </section>
  );
};

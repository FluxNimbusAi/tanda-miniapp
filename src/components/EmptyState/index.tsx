"use client";

// BS-4.1 / UX3-#9 — Empty state that pulls to first value (example circle).
// Spec: UX3_SPEC_BS23_20261124.md (§4a-4e). Tokens: DESIGN-F @theme law —
// rose/red = action pink #ff3e7f, sky/blue = accent #56CCF2, slate-400 = muted;
// NO raw hex outside @theme. Copy single-sourced from lib/emptyState.

import Link from "next/link";
import { Button } from "@worldcoin/mini-apps-ui-kit-react";

import { EMPTY_STATE_COPY } from "@/lib/emptyState";

const C = EMPTY_STATE_COPY;

export function EmptyState({
  onCreate,
  // UX-TRUST P1 (Flux live evidence 12-03): the preview tile used to hardcode
  // rehearsal bill — a stale chain's receipt on the mainnet
  // build. The href is now resolved server-side from the CHAIN-GUARDED
  // snapshot by whoever mounts this (root Home passes the newest settled bill
  // of THIS profile, or /proofs as the honest empty lane). The default below
  // is the safe one: the guarded ledger, never a baked-in address.
  previewHref = "/proofs",
  previewLabel = "See a live bill",
}: {
  onCreate: () => void;
  previewHref?: string;
  previewLabel?: string;
}) {

  return (
    <div
      className="shield-rim flex w-full flex-col gap-4 rounded-xl border-0 outline-none p-5"
      data-testid="empty-state"
    >
      <h2 className="text-2xl font-bold tracking-tight">{C.headline}</h2>
      <p className="text-base leading-relaxed text-slate-400">{C.body}</p>

      {/* 4a: one primary CTA (action pink) + one secondary link (accent) */}
      <Button
        size="lg"
        data-cta
        className="w-full bg-rose-500 hover:bg-rose-600 text-white min-h-[44px]"
        onClick={onCreate}
        data-testid="empty-cta-create"
      >
        {C.ctaPrimary}
      </Button>
      {/* M5.5 (owner 12-02): balanced 2-column row under the primary CTA — no left-stacked orphan space */}
      <div className="grid grid-cols-2 gap-3" data-testid="empty-cta-pair">
        <Link href="/#how-it-works" data-testid="empty-cta-explain" className="flex min-h-[44px] items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-center text-sm font-medium text-sky-400 active:bg-sky-500/10">{C.ctaSecondary}</Link>
        <Link href={previewHref} data-testid="empty-preview-chip" className="flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-700 bg-neutral-800/40 px-3 py-2 text-center text-sm font-medium text-slate-300 active:bg-neutral-700/40">{previewLabel}</Link>
      </div>


      {/* 4c: tap-to-load example circle — static fixture, never a fake live tick */}

    </div>
  );
}

"use client";

// BS-4.1 / UX3-#9 — Empty state that pulls to first value (example circle).
// Spec: UX3_SPEC_BS23_20261124.md (§4a-4e). Tokens: DESIGN-F @theme law —
// rose/red = action pink #ff3e7f, sky/blue = accent #56CCF2, slate-400 = muted;
// NO raw hex outside @theme. Copy single-sourced from lib/emptyState.

import Link from "next/link";
import { Button } from "@worldcoin/mini-apps-ui-kit-react";

import { EMPTY_STATE_COPY } from "@/lib/emptyState";

const C = EMPTY_STATE_COPY;

export function EmptyState({ onCreate }: { onCreate: () => void }) {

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
        <Link href="/guide" data-testid="empty-cta-explain" className="flex min-h-[44px] items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-center text-sm font-medium text-sky-400 active:bg-sky-500/10">{C.ctaSecondary}</Link>
        <Link href="/bills/0xdc44845b8152ce1891c1a3265ad428382103185d" data-testid="empty-preview-chip" className="flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-700 bg-neutral-800/40 px-3 py-2 text-center text-sm font-medium text-slate-300 active:bg-neutral-700/40">{C.previewChip}</Link>
      </div>


      {/* 4c: tap-to-load example circle — static fixture, never a fake live tick */}

    </div>
  );
}

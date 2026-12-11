"use client";

// UX-TRUST §3 (owner brief 2026-12-03) — the ONE hero of the ONE canonical
// Home. Viewport 1 carries exactly: value prop, one primary CTA, one
// secondary CTA. The clipped wallet capsule is dead: a signed-out tap on
// "Create a bill" prompts a clean sign-in AT THE MOMENT OF INTENT through the
// capability matrix (lib/signInIntent), never a stacked wallet bar.
// "How it works" is NOT a hero button anymore — the page ships a scroll cue
// under the proof strip (app/page.tsx), so the card breathes (brief §3).
// LP-5 law kept: shield-rim gradient is the single edge (no wrapper border).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { EMPTY_STATE_COPY } from "@/lib/emptyState";
import { signInAtIntent } from "@/lib/signInIntent";

export const HomeHero = ({
  signedIn,
  liveBillHref,
}: {
  signedIn: boolean;
  /** Strictly Mainnet-profile proof: the guarded snapshot's newest settled
   *  bill (/bills/0x…) when one exists, the honest /proofs ledger otherwise.
   *  Resolved SERVER-side in app/page.tsx — this component never assembles a
   *  bill address, so no stale fixture can ever ride back in. */
  liveBillHref: string;
}) => {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const onCreate = () => {
    if (signedIn) {
      router.push("/create");
      return;
    }
    setBusy(true);
    void signInAtIntent("/create").finally(() => setBusy(false));
  };

  return (
    <div
      className="shield-rim flex w-full flex-col gap-4 rounded-xl border-0 outline-none p-5"
      data-testid="home-hero"
    >
      <h1 className="text-2xl font-bold tracking-tight" data-testid="home-hero-headline">
        {EMPTY_STATE_COPY.headline}
      </h1>
      <p className="text-base leading-relaxed text-slate-400">{EMPTY_STATE_COPY.body}</p>
      {/* §3 viewport 1: ONE primary (action pink) + ONE secondary. No
          third tile, no guide button, no wallet capsule. */}
      <button
        type="button"
        data-cta
        data-testid="empty-cta-create"
        disabled={busy}
        onClick={onCreate}
        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-rose-500 px-4 py-2 text-center text-sm font-bold text-background hover:bg-rose-600 disabled:opacity-60"
      >
        {busy ? "Opening sign-in…" : EMPTY_STATE_COPY.ctaPrimary}
      </button>
      <a
        href={liveBillHref}
        data-testid="empty-cta-live-bill"
        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-neutral-700 bg-neutral-800/40 px-4 py-2 text-center text-sm font-medium text-slate-300 active:bg-neutral-700/40"
      >
        {EMPTY_STATE_COPY.liveChip}
      </a>
    </div>
  );
};

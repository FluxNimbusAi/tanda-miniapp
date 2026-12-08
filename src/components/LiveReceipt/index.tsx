"use client";
// Crown Jewel C receipt strip — renders canonical IntentDraft from
// src/lib/intentParser.ts ("one parser, one witness card, one PR").
import type { IntentDraft } from "@/lib/intentParser.types";

export function LiveReceipt({
  draft,
  onResolveAmbiguity,
  onApplyDraft,
}: {
  draft: IntentDraft | null;
  onResolveAmbiguity?: (chip: string) => void;
  onApplyDraft?: (opts: { amountStr: string; tokenSym: "USDC" }) => void;
}) {
  if (!draft || !draft.raw.trim()) return null;

  const canApplyUsdc =
    !!onApplyDraft &&
    draft.perShareMinor !== null &&
    draft.perShareMinor > 0 &&
    (!draft.assetHint || draft.assetHint === "USDC");
  const applyAmountStr =
    draft.perShareMinor !== null ? (draft.perShareMinor / 100).toFixed(2) : null;

  return (
    <section
      data-testid="live-receipt"
      aria-label="You said — We did receipt"
      className="flex flex-col gap-2 rounded-[14px] border border-white/10 border-l-[3px] border-l-[#56CCF2] bg-[#171a25] p-4 text-[#e8eaf2]"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-[#56CCF2]">
          You said → We did
        </p>
        <span
          data-testid="live-receipt-tier"
          className="rounded-full border border-[#56CCF2]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#56CCF2]"
        >
          Tier {draft.tier} · {draft.confidence}
        </span>
      </div>
      <ul className="flex flex-col gap-1 text-xs leading-relaxed">
        <li data-testid="live-receipt-what">• {draft.saidWhat}</li>
        <li data-testid="live-receipt-window">• {draft.saidWindow}</li>
        <li data-testid="live-receipt-scope">• {draft.saidScope}</li>
      </ul>
      {canApplyUsdc && applyAmountStr && (
        <div className="mt-1">
          <button
            type="button"
            data-testid="live-receipt-apply"
            onClick={() => onApplyDraft({ amountStr: applyAmountStr, tokenSym: "USDC" })}
            className="min-h-[44px] rounded-full border border-[#56CCF2]/60 bg-[#56CCF2]/15 px-3.5 py-1.5 text-xs font-semibold text-[#56CCF2]"
          >
            Use {applyAmountStr} USDC in bill
          </button>
        </div>
      )}
      {draft.ambiguities.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1.5" data-testid="live-receipt-ambiguities">
          {draft.ambiguities.map((chip) => (
            <button
              key={chip}
              type="button"
              data-testid="live-receipt-ambiguity"
              onClick={() => onResolveAmbiguity?.(chip)}
              className="min-h-[44px] rounded-full border border-amber-400/50 bg-amber-400/10 px-3 py-1 text-left text-[11px] font-medium text-amber-300"
            >
              Confirm: {chip}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

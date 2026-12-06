"use client";
// Guardian Vision modal — Crown Jewel B surface. Presentational ONLY:
// every word comes from deriveWitnessCard(); it cannot render a fact the
// chain didn't state, and it cannot offer a sign button while card.block
// is set. Wiring into the pre-signature intercept lands post-Gate-A.
import type { WitnessCard } from "@/lib/guardianCard";

export function GuardianVisionCard({
  card,
  onSign,
  onDismiss,
}: {
  card: WitnessCard;
  onSign?: () => void;
  onDismiss: () => void;
}) {
  const blocked = card.block !== null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Before you sign — what this does"
      className="flex flex-col gap-2 rounded-xl border p-4"
    >
      <p className="text-sm font-semibold opacity-80">Before you sign — in plain words</p>
      {blocked ? (
        <p className="text-sm font-medium text-red-600" data-testid="guardian-refusal">
          {card.block}
        </p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          <li>• {card.what}</li>
          <li>• {card.window}</li>
          <li>• {card.scope}</li>
          <li className="opacity-70">{card.guard}</li>
        </ul>
      )}
      <div className="mt-2 flex gap-2">
        {!blocked && onSign && (
          <button type="button" onClick={onSign} className="btn-primary text-sm">
            Looks right — sign
          </button>
        )}
        <button type="button" onClick={onDismiss} className="btn-secondary text-sm">
          {blocked ? "OK, stop here" : "Not now"}
        </button>
      </div>
    </div>
  );
}

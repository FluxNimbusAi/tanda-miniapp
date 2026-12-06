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
        <>
          <ul className="flex flex-col gap-1 text-sm">
            <li>• {card.what}</li>
            <li>• {card.window}</li>
            <li>• {card.scope}</li>
            <li className="opacity-70">{card.guard}</li>
          </ul>
          {card.eip712 && (
            <dl
              data-testid="guardian-eip712"
              className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border border-white/10 bg-black/20 p-2.5 text-xs tabular-nums"
            >
              <dt className="opacity-60">Token</dt>
              <dd className="font-mono">{card.eip712.symbol}{card.eip712.token ? ` (${card.eip712.token})` : ""}</dd>
              <dt className="opacity-60">Amount ceiling</dt>
              <dd>{card.eip712.amountCeiling} {card.eip712.symbol}</dd>
              <dt className="opacity-60">Expiration</dt>
              <dd>{card.eip712.expirationSec !== null ? new Date(card.eip712.expirationSec * 1000).toISOString() : "none"}</dd>
              <dt className="opacity-60">Spender</dt>
              <dd className="font-mono break-all">{card.eip712.spender}</dd>
            </dl>
          )}
        </>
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

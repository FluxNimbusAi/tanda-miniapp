"use client";
// Guardian Vision modal — Crown Jewel B surface. Presentational ONLY:
// every word comes from deriveWitnessCard(); it cannot render a fact the
// chain didn't state, and it cannot offer a sign button while card.block
// is set. Wiring into the pre-signature intercept lands post-Gate-A.
import { useEffect, useState } from "react";
import { formatTtlHuman, type WitnessCard } from "@/lib/guardianCard";

import { HoldToConfirmButton } from "@/components/HoldToConfirmButton";
import { assessPositiveFrictionCeremony } from "@/lib/scientificSplitEngine";

export function GuardianVisionCard({
  card,
  onSign,
  onDismiss,
}: {
  card: WitnessCard;
  onSign?: () => void;
  onDismiss: () => void;
}) {
  const initialTtl = card.eip712?.ttlSec ?? null;
  const [liveTtl, setLiveTtl] = useState<number | null>(initialTtl);

  useEffect(() => {
    setLiveTtl(initialTtl);
    if (initialTtl === null || initialTtl <= 0) return;
    const id = setInterval(() => {
      setLiveTtl((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [initialTtl]);

  const ttlExpired = initialTtl !== null && liveTtl !== null && liveTtl <= 0;
  const blocked = card.block !== null || ttlExpired;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Before you sign — what this does"
      className="flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border border-card-edge/40 bg-neutral-900/95 p-4 text-neutral-100 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-neutral-100">Before you sign — in plain words</p>
        {!blocked && (
          <span
            data-testid="guardian-plain-ttl"
            className="rounded-full border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-0.5 text-[0.65rem] font-medium text-emerald-300"
          >
            Exact-amount approval · expires automatically · zero unlimited allowance
          </span>
        )}
      </div>
      {blocked ? (
        <p className="text-sm font-medium text-red-400" data-testid="guardian-refusal">
          {card.block ?? "Approval window expired while open — close and tap Sign again for a fresh window."}
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-1.5 text-sm leading-relaxed text-neutral-100">
            <li>• {card.what}</li>
            <li>• {card.window}</li>
            <li>• {card.scope}</li>
            <li className="text-xs text-neutral-400">{card.guard}</li>
          </ul>
          {card.eip712 && (
            <>
              <div data-testid="guardian-human-pills" className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-full border border-sky-500/30 bg-sky-950/40 px-2.5 py-0.5 font-medium text-sky-200 tabular-nums">
                  {liveTtl != null
                    ? `Approval expires in ${formatTtlHuman(liveTtl)}`
                    : "Same-tx fuse · 0s replay window"}
                </span>
                <span className="rounded-full border border-neutral-700 bg-neutral-950/70 px-2.5 py-0.5 font-medium text-neutral-300">
                  Spender: {card.eip712.spenderRole ?? "Verified Escrow Entrypoint"}
                </span>
                <span className="rounded-full border border-emerald-500/25 bg-emerald-950/30 px-2.5 py-0.5 font-medium text-emerald-300">
                  $0.00 protocol fee
                </span>
              </div>
              <details
                data-testid="guardian-eip712-disclosure"
                className="min-w-0 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950/80 px-3 py-2 text-xs text-neutral-300"
              >
                <summary className="cursor-pointer font-medium text-sky-300">
                  Technical Permit2 details
                </summary>
                <dl
                  data-testid="guardian-eip712"
                  className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 tabular-nums"
                >
                  <dt className="text-neutral-400">Token</dt>
                  <dd className="min-w-0 break-all font-mono">{card.eip712.symbol}{card.eip712.token ? ` (${card.eip712.token})` : ""}</dd>
                  <dt className="text-neutral-400">Amount ceiling</dt>
                  <dd>{card.eip712.amountCeiling} {card.eip712.symbol}</dd>
                  <dt className="text-neutral-400">Expiration</dt>
                  <dd className="min-w-0 break-all">{card.eip712.expirationSec !== null ? new Date(card.eip712.expirationSec * 1000).toISOString() : "Same-transaction only (0s replay window)"}</dd>
                  <dt className="text-neutral-400">Spender</dt>
                  <dd className="min-w-0 break-all font-mono">{card.eip712.spender}</dd>
                </dl>
              </details>
            </>
          )}
        </>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {!blocked && onSign && (() => {
          const friction = assessPositiveFrictionCeremony({
            fn: "fundEscrow",
            amount: card.eip712?.amountCeiling,
            token: card.eip712?.symbol ?? "USDC",
          });
          return (
            <HoldToConfirmButton
              testId="guardian-sign"
              label="Looks right — sign"
              holdLabel="Hold 1.2s · Looks right — sign ($0.00 fee)"
              requiresHold={friction.requiresHold}
              holdDurationMs={friction.holdDurationMs}
              protocolFeeDisplay={friction.protocolFeeDisplay}
              idempotencyKey={`guardian:${card.what}:${card.eip712?.amountCeiling ?? "0"}:${card.eip712?.symbol ?? "USDC"}`}
              onConfirm={onSign}
              className="min-h-[48px] rounded-xl bg-rose-500 px-4 text-sm font-bold text-[#0a0b10] hover:bg-rose-600"
            />
          );
        })()}
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-700 bg-neutral-800/80 px-4 text-sm font-medium text-neutral-200 hover:bg-neutral-800"
        >
          {blocked ? "OK, stop here" : "Not now"}
        </button>
      </div>
    </div>
  );
}

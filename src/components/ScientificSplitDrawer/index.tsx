"use client";

import { useMemo, useState } from "react";
import { HoldToConfirmButton } from "@/components/HoldToConfirmButton";
import {
  computeProportionalItemizedSplit,
  formatAtomicUnits,
  parseNonNegativeUnits,
  simplifyDebtGraphMinCashFlow,
  type FrictionAssessment,
} from "@/lib/scientificSplitEngine";

export interface PositiveFrictionCardProps {
  assessment: FrictionAssessment;
  armed: boolean;
  onArmChange: (armed: boolean) => void;
  idempotencyKey?: string;
}

export function PositiveFrictionCard({
  assessment,
  armed,
  onArmChange,
  idempotencyKey,
}: PositiveFrictionCardProps) {
  if (!assessment.requiresHold) return null;

  return (
    <section
      data-testid="positive-friction-card"
      aria-label="Protected outflow check"
      className="flex flex-col gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-950/20 p-3.5 text-xs text-neutral-200"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-amber-200">
          Large transfer safeguard ({assessment.formattedUsdEquivalent})
        </span>
        <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-300">
          Fee: {assessment.protocolFeeDisplay}
        </span>
      </div>
      <p className="leading-relaxed text-slate-300">
        To protect high-value settlements, hold 1.2 seconds (or enable single-tap mode) to unlock dispatch.
      </p>
      {armed ? (
        <div
          data-testid="positive-friction-armed"
          className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300"
        >
          <span>Safeguard unlocked · Ready to create bill (Fee: $0.00)</span>
          <button
            type="button"
            data-tap-tight="true"
            onClick={() => onArmChange(false)}
            className="min-h-[44px] rounded-lg border border-neutral-700 px-3 text-[11px] text-slate-300 hover:bg-neutral-800"
          >
            Lock
          </button>
        </div>
      ) : (
        <HoldToConfirmButton
          testId="create-hold-confirm"
          a11yCheckTestId="create-hold-a11y-check"
          label="Unlock send"
          holdLabel="Hold 1.2s to unlock send"
          confirmedLabel="Safeguard unlocked ✓"
          requiresHold={true}
          holdDurationMs={assessment.holdDurationMs}
          protocolFeeDisplay={assessment.protocolFeeDisplay}
          idempotencyKey={idempotencyKey}
          usePrimaryCtaStyle={false}
          className="border border-amber-400/50 bg-amber-400/15 text-amber-100 hover:bg-amber-400/25"
          onConfirm={() => onArmChange(true)}
        />
      )}
    </section>
  );
}

export interface ScientificSplitDrawerProps {
  participantLabels?: string[];
  tokenSymbol?: string;
  onApplyAmount?: (formattedDecimal: string) => void;
}

function safeParseUsdc(raw: string): bigint {
  try {
    return parseNonNegativeUnits(raw, 6);
  } catch {
    return BigInt(0);
  }
}

export function ScientificSplitDrawer({
  participantLabels,
  tokenSymbol = "USDC",
  onApplyAmount,
}: ScientificSplitDrawerProps) {
  const [tab, setTab] = useState<"itemized" | "netting">("itemized");

  const defaultLabels = useMemo(() => {
    const clean = (participantLabels ?? []).filter((s) => s.trim().length > 0);
    if (clean.length >= 2) return clean.slice(0, 4);
    if (clean.length === 1) return [clean[0], "Friend"];
    return ["You", "Friend"];
  }, [participantLabels]);

  const [itemAmounts, setItemAmounts] = useState<string[]>(["24.00", "36.00"]);
  const [taxInput, setTaxInput] = useState("5.40");
  const [tipInput, setTipInput] = useState("9.00");

  const itemized = useMemo(() => {
    const items = defaultLabels.map((participantId, idx) => ({
      participantId,
      amountUnits: safeParseUsdc(itemAmounts[idx] ?? (idx === 0 ? "24.00" : "36.00")),
    }));
    return computeProportionalItemizedSplit({
      items,
      taxUnits: safeParseUsdc(taxInput),
      tipUnits: safeParseUsdc(tipInput),
      participantOrder: defaultLabels,
    });
  }, [defaultLabels, itemAmounts, taxInput, tipInput]);

  const [edgeAb, setEdgeAb] = useState("20.00");
  const [edgeBc, setEdgeBc] = useState("20.00");
  const [edgeCa, setEdgeCa] = useState("15.00");

  const simplifiedTransfers = useMemo(() => {
    const p0 = defaultLabels[0] ?? "You";
    const p1 = defaultLabels[1] ?? "Sam";
    const p2 = defaultLabels[2] ?? "Maya";
    return simplifyDebtGraphMinCashFlow([
      { from: p0, to: p1, amountUnits: safeParseUsdc(edgeAb) },
      { from: p1, to: p2, amountUnits: safeParseUsdc(edgeBc) },
      { from: p2, to: p0, amountUnits: safeParseUsdc(edgeCa) },
    ]);
  }, [defaultLabels, edgeAb, edgeBc, edgeCa]);

  const grandTotalStr = formatAtomicUnits(itemized.grandTotalUnits, 6, 2);

  return (
    <details
      data-testid="create-scientific-drawer"
      className="rounded-2xl border border-neutral-800 bg-neutral-900/60 px-4 py-2 text-xs text-slate-300"
    >
      <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 font-semibold text-sky-300">
        <span>Itemized tax/tip &amp; simplify group tab (optional)</span>
        <span className="text-[11px] font-normal text-slate-400">Exact integer math</span>
      </summary>

      <div className="mt-2 flex flex-col gap-3 border-t border-neutral-800 pt-3">
        <div className="flex gap-2">
          <button
            type="button"
            data-tap-tight="true"
            data-testid="scientific-tab-itemized"
            aria-pressed={tab === "itemized"}
            onClick={() => setTab("itemized")}
            className={`min-h-[44px] flex-1 rounded-xl border px-3 text-xs font-semibold transition ${
              tab === "itemized"
                ? "border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#38BDF8]"
                : "border-neutral-800 bg-neutral-950/60 text-slate-400"
            }`}
          >
            Itemized tax &amp; tip
          </button>
          <button
            type="button"
            data-tap-tight="true"
            data-testid="scientific-tab-netting"
            aria-pressed={tab === "netting"}
            onClick={() => setTab("netting")}
            className={`min-h-[44px] flex-1 rounded-xl border px-3 text-xs font-semibold transition ${
              tab === "netting"
                ? "border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#38BDF8]"
                : "border-neutral-800 bg-neutral-950/60 text-slate-400"
            }`}
          >
            Simplify group tab
          </button>
        </div>

        {tab === "itemized" ? (
          <div className="flex flex-col gap-2.5" data-testid="scientific-itemized-panel">
            <div className="grid grid-cols-2 gap-2">
              {defaultLabels.map((lbl, idx) => (
                <label key={lbl + idx} className="flex flex-col gap-1 text-[11px] text-slate-400">
                  <span className="truncate">{lbl} items</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={itemAmounts[idx] ?? (idx === 0 ? "24.00" : "36.00")}
                    onChange={(e) => {
                      const next = [...itemAmounts];
                      next[idx] = e.target.value;
                      setItemAmounts(next);
                    }}
                    className="min-h-[44px] rounded-xl border border-neutral-800 bg-neutral-950 px-2.5 text-sm text-neutral-100"
                  />
                </label>
              ))}
              <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                <span>Tax</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={taxInput}
                  onChange={(e) => setTaxInput(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-neutral-800 bg-neutral-950 px-2.5 text-sm text-neutral-100"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                <span>Tip</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={tipInput}
                  onChange={(e) => setTipInput(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-neutral-800 bg-neutral-950 px-2.5 text-sm text-neutral-100"
                />
              </label>
            </div>

            <div className="flex flex-col gap-1 rounded-xl border border-neutral-800 bg-neutral-950/70 p-2.5">
              {itemized.shares.map((s) => (
                <div key={s.participantId} className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">{s.participantId}</span>
                  <span className="font-mono font-semibold text-slate-100">
                    {formatAtomicUnits(s.totalUnits, 6, 2)} {tokenSymbol}
                  </span>
                </div>
              ))}
              <div className="mt-1 flex items-center justify-between border-t border-neutral-800 pt-1 text-xs font-bold text-[#38BDF8]">
                <span>Total (tax &amp; tip proportional)</span>
                <span className="font-mono">
                  {grandTotalStr} {tokenSymbol}
                </span>
              </div>
            </div>

            {onApplyAmount && itemized.grandTotalUnits > BigInt(0) && (
              <button
                type="button"
                data-testid="scientific-apply-total"
                onClick={() => onApplyAmount(grandTotalStr)}
                className="min-h-[44px] w-full rounded-xl border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-3 text-xs font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25"
              >
                Use {grandTotalStr} {tokenSymbol} in bill amount ↑
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5" data-testid="scientific-netting-panel">
            <p className="text-[11px] leading-relaxed text-slate-400">
              Reduce multi-party circular IOUs to the fewest calm transfers (N − 1 max).
            </p>
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                <span>1 → 2</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={edgeAb}
                  onChange={(e) => setEdgeAb(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-neutral-800 bg-neutral-950 px-2 text-sm text-neutral-100"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                <span>2 → 3</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={edgeBc}
                  onChange={(e) => setEdgeBc(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-neutral-800 bg-neutral-950 px-2 text-sm text-neutral-100"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                <span>3 → 1</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={edgeCa}
                  onChange={(e) => setEdgeCa(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-neutral-800 bg-neutral-950 px-2 text-sm text-neutral-100"
                />
              </label>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-2.5">
              {simplifiedTransfers.length === 0 ? (
                <p className="text-xs font-semibold text-emerald-300">
                  Circle is already at equilibrium — 0 transfers needed.
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {simplifiedTransfers.map((tr, i) => (
                    <li key={`${tr.from}-${tr.to}-${i}`} className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">
                        {tr.from} → {tr.to}
                      </span>
                      <span className="font-mono font-semibold text-emerald-300">
                        {formatAtomicUnits(tr.amountUnits, 6, 2)} {tokenSymbol}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

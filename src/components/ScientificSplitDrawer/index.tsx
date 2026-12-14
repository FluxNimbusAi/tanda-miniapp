"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fireHaptic } from "@/lib/haptics";
import {
  computeProportionalItemizedSplit,
  formatNeutralSettlementPrompt,
  simplifyDebtGraphMinCashFlow,
  type DirectedExpenseEdge,
  type ItemizedMemberInput,
  type PositiveFrictionAssessment,
} from "@/lib/scientificSplitEngine";

type ScientificSplitDrawerProps = {
  tokenLabel: "USDC" | "WLD";
  circleLabels: string[];
  onApplySplit: (payload: { amount: string; note: string }) => void;
};

export function ScientificSplitDrawer({
  tokenLabel,
  circleLabels,
  onApplySplit,
}: ScientificSplitDrawerProps) {
  const [mode, setMode] = useState<"itemized" | "netting">("itemized");
  const [roundIndex, setRoundIndex] = useState(0);
  const [appliedFlash, setAppliedFlash] = useState<string | null>(null);

  const [members, setMembers] = useState<ItemizedMemberInput[]>(() => [
    { id: "m-1", label: "You", itemsAmount: "24.00" },
    { id: "m-2", label: circleLabels[0] ?? "Friend 1", itemsAmount: "36.00" },
  ]);
  const [taxAmount, setTaxAmount] = useState("5.40");
  const [tipAmount, setTipAmount] = useState("10.80");
  const [eventTitle, setEventTitle] = useState("Friday Dinner");

  const [edges, setEdges] = useState<DirectedExpenseEdge[]>([
    { from: "Sam", to: "Maya", amount: "30.00" },
    { from: "Maya", to: "Alex", amount: "20.00" },
    { from: "Alex", to: "Sam", amount: "10.00" },
  ]);

  useEffect(() => {
    if (circleLabels.length === 0) return;
    setMembers((prev) =>
      prev.map((m, idx) => {
        if (idx === 0) return m;
        const nextLabel = circleLabels[idx - 1];
        if (nextLabel && /^Friend \d+$/.test(m.label)) {
          return { ...m, label: nextLabel };
        }
        return m;
      }),
    );
  }, [circleLabels]);

  const itemizedResult = useMemo(
    () =>
      computeProportionalItemizedSplit({
        members,
        taxAmount,
        tipAmount,
        decimals: 2,
        roundIndex,
      }),
    [members, taxAmount, tipAmount, roundIndex],
  );

  const nettingResult = useMemo(
    () => simplifyDebtGraphMinCashFlow(edges, 2),
    [edges],
  );

  function triggerApplied(msg: string) {
    void fireHaptic("impact");
    setAppliedFlash(msg);
    setTimeout(() => {
      setAppliedFlash((cur) => (cur === msg ? null : cur));
    }, 1800);
  }

  return (
    <details
      data-testid="create-scientific-drawer"
      className="group rounded-2xl border border-white/10 bg-[#111520]/90 text-xs text-neutral-200"
    >
      <summary
        data-testid="create-scientific-summary"
        className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 font-semibold text-sky-300 select-none hover:bg-white/[0.03]"
      >
        <span>Customize split · Itemized tax/tip &amp; net group tab</span>
        <span
          aria-hidden="true"
          className="text-neutral-400 transition-transform group-open:rotate-180"
        >
          ▾
        </span>
      </summary>

      <div className="flex flex-col gap-3 border-t border-white/10 p-3.5">
        <div
          role="group"
          aria-label="Split customization tools"
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#090B10] p-1"
        >
          <button
            type="button"
            data-tap-tight
            data-testid="scientific-tab-itemized"
            aria-pressed={mode === "itemized"}
            onClick={() => {
              void fireHaptic("selection");
              setMode("itemized");
            }}
            className={`min-h-[44px] rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              mode === "itemized"
                ? "bg-sky-500/20 text-sky-200"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            Itemized tax &amp; tip
          </button>
          <button
            type="button"
            data-tap-tight
            data-testid="scientific-tab-netting"
            aria-pressed={mode === "netting"}
            onClick={() => {
              void fireHaptic("selection");
              setMode("netting");
            }}
            className={`min-h-[44px] rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              mode === "netting"
                ? "bg-sky-500/20 text-sky-200"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            Simplify group tab
          </button>
        </div>

        {mode === "itemized" ? (
          <div className="flex flex-col gap-2.5" data-testid="scientific-itemized-panel">
            <p className="text-neutral-400">
              Distributes tax and tip proportionally to each person&apos;s subtotal in exact integer units.
            </p>

            <label className="flex flex-col gap-1 text-neutral-300">
              <span>Split title</span>
              <input
                type="text"
                data-testid="scientific-event-title"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Friday Dinner"
                className="min-h-[44px] rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100"
              />
            </label>

            <div className="flex flex-col gap-2">
              {members.map((m, idx) => (
                <div key={m.id} className="grid grid-cols-[1fr_7rem_auto] items-center gap-1.5">
                  <input
                    type="text"
                    aria-label={`Person ${idx + 1} name`}
                    data-testid={`scientific-member-label-${idx}`}
                    value={m.label}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((row, k) =>
                          k === idx ? { ...row, label: e.target.value } : row,
                        ),
                      )
                    }
                    className="min-h-[44px] min-w-0 rounded-xl border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-xs text-neutral-100"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Person ${idx + 1} items subtotal`}
                    data-testid={`scientific-member-items-${idx}`}
                    value={m.itemsAmount}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((row, k) =>
                          k === idx ? { ...row, itemsAmount: e.target.value } : row,
                        ),
                      )
                    }
                    className="min-h-[44px] min-w-0 rounded-xl border border-neutral-700 bg-neutral-900 px-2.5 py-2 font-mono text-xs text-neutral-100 tabular-nums"
                  />
                  {members.length > 2 ? (
                    <button
                      type="button"
                      data-tap-tight
                      aria-label={`Remove ${m.label || `person ${idx + 1}`}`}
                      onClick={() =>
                        setMembers((prev) => prev.filter((_, k) => k !== idx))
                      }
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-neutral-700 bg-neutral-900 text-xs font-semibold text-neutral-300"
                    >
                      ×
                    </button>
                  ) : (
                    <span className="w-[44px]" aria-hidden="true" />
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {members.length < 6 && (
                <button
                  type="button"
                  data-tap-tight
                  data-testid="scientific-add-member"
                  onClick={() =>
                    setMembers((prev) => [
                      ...prev,
                      {
                        id: `m-${Date.now()}-${prev.length + 1}`,
                        label: circleLabels[prev.length - 1] ?? `Friend ${prev.length}`,
                        itemsAmount: "15.00",
                      },
                    ])
                  }
                  className="min-h-[44px] rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 text-xs font-semibold text-sky-300"
                >
                  + Add person
                </button>
              )}
              <button
                type="button"
                data-tap-tight
                data-testid="scientific-rotate-round"
                onClick={() => {
                  void fireHaptic("selection");
                  setRoundIndex((r) => (r + 1) % Math.max(1, members.length));
                }}
                className="min-h-[44px] rounded-full border border-neutral-700 bg-neutral-900 px-3.5 text-xs font-semibold text-neutral-300"
              >
                Remainder turn #{roundIndex + 1} ↻
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-neutral-300">
                <span>Tax ({tokenLabel})</span>
                <input
                  type="text"
                  inputMode="decimal"
                  data-testid="scientific-tax-input"
                  value={taxAmount}
                  onChange={(e) => setTaxAmount(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-xs text-neutral-100 tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1 text-neutral-300">
                <span>Tip ({tokenLabel})</span>
                <input
                  type="text"
                  inputMode="decimal"
                  data-testid="scientific-tip-input"
                  value={tipAmount}
                  onChange={(e) => setTipAmount(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-xs text-neutral-100 tabular-nums"
                />
              </label>
            </div>

            {itemizedResult ? (
              <div
                data-testid="scientific-itemized-summary"
                className="flex flex-col gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-emerald-200 tabular-nums">
                  <span>
                    Grand total:{" "}
                    {tokenLabel === "USDC"
                      ? `$${itemizedResult.formattedGrandTotal} USDC`
                      : `${itemizedResult.formattedGrandTotal} WLD`}
                  </span>
                  <span className="text-neutral-300">
                    Tax + tip: {itemizedResult.formattedTaxAndTip}
                  </span>
                </div>
                <ul className="flex flex-col gap-1 text-neutral-200 tabular-nums">
                  {itemizedResult.shares.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2">
                      <span>
                        <strong>{s.label}</strong>{" "}
                        <span className="text-neutral-400">
                          ({s.formattedItems} + {s.formattedTaxTip} tax/tip)
                        </span>
                      </span>
                      <span className="font-mono font-semibold text-sky-200">
                        {tokenLabel === "USDC" ? `$${s.formattedTotal}` : `${s.formattedTotal} WLD`}
                      </span>
                    </li>
                  ))}
                </ul>
                {itemizedResult.remainderUnitsDistributed > BigInt(0) && (
                  <p
                    data-testid="scientific-remainder-note"
                    className="text-sky-300"
                  >
                    Deterministic penny balance: +0.01 allocated to{" "}
                    {itemizedResult.remainderRecipientLabels.join(", ")} (turn #
                    {itemizedResult.roundIndex + 1}).
                  </p>
                )}
                <button
                  type="button"
                  data-tap-tight
                  data-testid="scientific-apply-itemized"
                  onClick={() => {
                    const summaryShares = itemizedResult.shares
                      .map((s) =>
                        tokenLabel === "USDC"
                          ? `${s.label} $${s.formattedTotal}`
                          : `${s.label} ${s.formattedTotal} WLD`,
                      )
                      .join(", ");
                    const prompt = formatNeutralSettlementPrompt({
                      amountFormatted: itemizedResult.formattedGrandTotal,
                      tokenLabel,
                      eventTitle,
                    });
                    onApplySplit({
                      amount: itemizedResult.formattedGrandTotal,
                      note: `${prompt} · ${summaryShares}`.slice(0, 280),
                    });
                    triggerApplied("Itemized total applied ✓");
                  }}
                  className="mt-1 min-h-[44px] rounded-xl border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-200 hover:border-sky-300"
                >
                  {appliedFlash === "Itemized total applied ✓"
                    ? appliedFlash
                    : `Apply ${
                        tokenLabel === "USDC"
                          ? `$${itemizedResult.formattedGrandTotal} USDC`
                          : `${itemizedResult.formattedGrandTotal} WLD`
                      } to bill`}
                </button>
              </div>
            ) : (
              <p className="text-amber-300">
                Enter valid positive item subtotals and non-negative tax/tip up to 2 decimals.
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5" data-testid="scientific-netting-panel">
            <p className="text-neutral-400">
              Simplifies circular group tabs across N friends into at most N − 1 net transfers.
            </p>

            <div className="flex flex-col gap-2">
              {edges.map((edge, idx) => (
                <div
                  key={`edge-${idx}`}
                  className="grid grid-cols-[1fr_1fr_5.5rem_auto] items-center gap-1.5"
                >
                  <input
                    type="text"
                    aria-label={`Row ${idx + 1} debtor`}
                    data-testid={`scientific-edge-from-${idx}`}
                    value={edge.from}
                    placeholder="Owes"
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((r, k) =>
                          k === idx ? { ...r, from: e.target.value } : r,
                        ),
                      )
                    }
                    className="min-h-[44px] min-w-0 rounded-xl border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-xs text-neutral-100"
                  />
                  <input
                    type="text"
                    aria-label={`Row ${idx + 1} creditor`}
                    data-testid={`scientific-edge-to-${idx}`}
                    value={edge.to}
                    placeholder="Paid"
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((r, k) =>
                          k === idx ? { ...r, to: e.target.value } : r,
                        ),
                      )
                    }
                    className="min-h-[44px] min-w-0 rounded-xl border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-xs text-neutral-100"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Row ${idx + 1} amount`}
                    data-testid={`scientific-edge-amount-${idx}`}
                    value={edge.amount}
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((r, k) =>
                          k === idx ? { ...r, amount: e.target.value } : r,
                        ),
                      )
                    }
                    className="min-h-[44px] min-w-0 rounded-xl border border-neutral-700 bg-neutral-900 px-2 py-2 font-mono text-xs text-neutral-100 tabular-nums"
                  />
                  {edges.length > 1 ? (
                    <button
                      type="button"
                      data-tap-tight
                      aria-label={`Remove tab row ${idx + 1}`}
                      onClick={() =>
                        setEdges((prev) => prev.filter((_, k) => k !== idx))
                      }
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-neutral-700 bg-neutral-900 text-xs font-semibold text-neutral-300"
                    >
                      ×
                    </button>
                  ) : (
                    <span className="w-[44px]" aria-hidden="true" />
                  )}
                </div>
              ))}
            </div>

            {edges.length < 8 && (
              <button
                type="button"
                data-tap-tight
                data-testid="scientific-add-edge"
                onClick={() =>
                  setEdges((prev) => [
                    ...prev,
                    { from: "Alex", to: "Maya", amount: "15.00" },
                  ])
                }
                className="min-h-[44px] self-start rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 text-xs font-semibold text-sky-300"
              >
                + Add expense row
              </button>
            )}

            {nettingResult ? (
              <div
                data-testid="scientific-netting-summary"
                className="flex flex-col gap-2 rounded-xl border border-sky-500/30 bg-sky-950/20 p-3"
              >
                <p className="font-semibold text-sky-200 tabular-nums">
                  {nettingResult.rawEdgeCount} tab{nettingResult.rawEdgeCount === 1 ? "" : "s"} →{" "}
                  {nettingResult.transfers.length} net settlement
                  {nettingResult.transfers.length === 1 ? "" : "s"} (saved{" "}
                  {nettingResult.eliminatedTransfers} transfer
                  {nettingResult.eliminatedTransfers === 1 ? "" : "s"})
                </p>
                {nettingResult.transfers.length === 0 ? (
                  <p className="text-emerald-300">
                    Group balances net to 0.00 — everyone is already even.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {nettingResult.transfers.map((tr, idx) => (
                      <div
                        key={`${tr.from}-${tr.to}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090B10]/80 px-2.5 py-2"
                      >
                        <span className="tabular-nums">
                          <strong>{tr.from}</strong> → <strong>{tr.to}</strong>:{" "}
                          <span className="font-mono font-semibold text-emerald-300">
                            {tokenLabel === "USDC"
                              ? `$${tr.formattedAmount} USDC`
                              : `${tr.formattedAmount} WLD`}
                          </span>
                        </span>
                        <button
                          type="button"
                          data-tap-tight
                          data-testid={`scientific-apply-net-${idx}`}
                          onClick={() => {
                            const prompt = formatNeutralSettlementPrompt({
                              amountFormatted: tr.formattedAmount,
                              tokenLabel,
                              eventTitle: `${tr.from} → ${tr.to} net group tab (${nettingResult.rawEdgeCount} items cleared)`,
                            });
                            onApplySplit({
                              amount: tr.formattedAmount,
                              note: prompt.slice(0, 280),
                            });
                            triggerApplied(`Net #${idx + 1} applied ✓`);
                          }}
                          className="min-h-[44px] rounded-lg border border-sky-400/50 bg-sky-500/15 px-3 text-xs font-bold text-sky-200"
                        >
                          {appliedFlash === `Net #${idx + 1} applied ✓`
                            ? appliedFlash
                            : "Use net amount"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-amber-300">
                Enter valid names and positive amounts up to 2 decimals for each row.
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

type PositiveFrictionCardProps = {
  assessment: PositiveFrictionAssessment;
  armed: boolean;
  onArmedChange: (armed: boolean) => void;
};

/**
 * Part 2.1 & Module A: Calibrated Positive Friction (>= $100 USD-eq).
 * Provides a 1.2s tactile Hold-to-Confirm ceremony + WCAG 2.2 AA accessible
 * checkbox alternative so high-value escrows carry deliberate certainty without
 * blocking keyboard or motor-assistive users.
 */
export function PositiveFrictionCard({
  assessment,
  armed,
  onArmedChange,
}: PositiveFrictionCardProps) {
  const [holdPct, setHoldPct] = useState(0);
  const rafRef = useRef<number | null>(null);
  const startTsRef = useRef<number | null>(null);
  const holdingKeyRef = useRef(false);

  function cancelHold() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    startTsRef.current = null;
    holdingKeyRef.current = false;
    setHoldPct(0);
  }

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  function beginHold() {
    if (armed) return;
    void fireHaptic("selection");
    const duration = Math.max(200, assessment.holdDurationMs);
    const origin = performance.now();
    startTsRef.current = origin;

    const tick = (now: number) => {
      if (startTsRef.current === null) return;
      const elapsed = now - origin;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setHoldPct(pct);
      if (elapsed >= duration) {
        startTsRef.current = null;
        rafRef.current = null;
        holdingKeyRef.current = false;
        setHoldPct(100);
        void fireHaptic("success");
        onArmedChange(true);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  return (
    <div
      data-testid="create-positive-friction"
      className="flex flex-col gap-2 rounded-2xl border border-sky-500/40 bg-[#111520] p-3 text-xs text-neutral-200"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-bold text-sky-200">
          High-value escrow check (≥ $100)
        </span>
        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 font-semibold text-emerald-300">
          $0.00 fee
        </span>
      </div>
      <p data-testid="create-positive-friction-outcome" className="text-neutral-300 tabular-nums">
        {assessment.deterministicOutcomeLine}
      </p>

      <button
        type="button"
        data-tap-tight
        data-testid="create-hold-confirm-btn"
        aria-pressed={armed}
        onPointerDown={() => beginHold()}
        onPointerUp={() => !armed && cancelHold()}
        onPointerLeave={() => !armed && cancelHold()}
        onPointerCancel={() => !armed && cancelHold()}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !holdingKeyRef.current && !armed) {
            e.preventDefault();
            holdingKeyRef.current = true;
            beginHold();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            if (!armed) cancelHold();
          }
        }}
        className={`relative min-h-[44px] overflow-hidden rounded-xl border px-3.5 py-2.5 text-center text-xs font-bold transition-colors select-none ${
          armed
            ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
            : "border-sky-400/50 bg-[#090B10] text-sky-200 hover:border-sky-300"
        }`}
      >
        {!armed && holdPct > 0 && (
          <span
            aria-hidden="true"
            style={{ width: `${holdPct}%` }}
            className="pointer-events-none absolute inset-y-0 left-0 bg-sky-400/25 transition-[width] duration-75"
          />
        )}
        <span className="relative">
          {armed
            ? `Confirmed ${assessment.formattedUsdEq} escrow outcome ✓`
            : holdPct > 0
              ? `Keep holding… (${holdPct}%)`
              : "Hold 1.2s to confirm high-value split"}
        </span>
      </button>

      <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl px-1 text-xs text-neutral-300">
        <input
          type="checkbox"
          data-testid="create-hold-a11y-check"
          checked={armed}
          onChange={(e) => {
            cancelHold();
            void fireHaptic(e.target.checked ? "success" : "selection");
            onArmedChange(e.target.checked);
          }}
          className="h-4 w-4 accent-sky-400"
        />
        <span>
          Accessible confirm: I verified {assessment.formattedUsdEq} &amp; $0.00 fee
        </span>
      </label>
    </div>
  );
}

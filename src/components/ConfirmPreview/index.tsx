"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fireHaptic } from "@/lib/haptics";
import {
  HOLD_TO_CONFIRM_MS,
  OUTFLOW_FUNCTIONS,
  requiresMacroHold,
} from "@/lib/positiveFriction";

/**
 * VISUAL-B (t_d3455bc6) — Phantom-class preview-before-sign panel.
 * Any MiniKit signature in the product lane passes through the sendAction
 * gate in TandaBill; this panel is the ONE surface that summarizes what the
 * user is about to sign. Night Ledger tokens (design/design.css is the
 * single source): surface-2 background, 3px neon-blue left border (.preview
 * class), money figures tabular-nums, blue = signal, pink = the confirm
 * action, max one accent per role. Cancel is deliberately de-emphasized
 * (dim text) so the default path is reading, not clicking.
 */

const VERBS: Record<string, string> = {
  fundEscrow: "Lock your share into the bill escrow",
  addExpense: "Record an expense on the bill",
  approve: "Allow the bill contract to move exactly this amount",
  initiateSettlement: "Open a settlement round for this bill",
  confirmSettlement: "Confirm the current settlement payout vector",
  executeSettlement: "Release payouts to every seat",
  claimSettlement: "Pull your share out of settled bill payouts",
  refundSettlement: "Refund the escrow back to the payer",
  refundExpired: "Refund the expired bill escrow back to each payer",
  rotateSeatWallet: "Move your seat to a new wallet",
};

const ZERO_OUTFLOW_NOTE: Record<string, string> = {
  initiateSettlement: "Wallet spend: 0.00 · Opens settlement round on existing escrow",
  confirmSettlement: "Wallet spend: 0.00 · Confirms payout split on existing escrow",
  executeSettlement: "Wallet spend: 0.00 · Releases escrowed funds to seats",
  claimSettlement: "Wallet spend: 0.00 · Pulls settled payout into your wallet",
  refundSettlement: "Wallet spend: 0.00 · Returns escrowed funds to payer",
  refundExpired: "Wallet spend: 0.00 · 72h self-rescue back to funders (0 penalty)",
  rotateSeatWallet: "Wallet spend: 0.00 · Updates your seat wallet address only",
};

const INFLOW_NOTE: Record<string, string> = {
  claimSettlement: "Incoming payout to your wallet · Wallet spend: 0.00",
  refundSettlement: "Incoming escrow refund · Wallet spend: 0.00",
  refundExpired: "Incoming 72h self-rescue refund · Wallet spend: 0.00",
};

export type IntentSummary = {
  fn: string;
  amount?: string; // human decimal figure in the bill's own units
  target: string; // shortened address
  /** UX-TRUST §3.5 follow: the sheet never says USDC on a WLD bill. */
  token?: string;
};

export const ConfirmPreview = ({
  summary,
  onConfirm,
  onCancel,
}: {
  summary: IntentSummary;
  onConfirm: () => void;
  onCancel: () => void;
}) => {
  const tokenLabel = summary.token ?? "USDC";
  const verb = (VERBS[summary.fn] ?? `Run ${summary.fn} on the bill`).replace(
    / USDC /g,
    tokenLabel,
  );
  const zeroOutflow =
    summary.amount === undefined ? ZERO_OUTFLOW_NOTE[summary.fn] : INFLOW_NOTE[summary.fn];
  const macroHold = requiresMacroHold({
    fn: summary.fn,
    amount: summary.amount,
    token: tokenLabel,
  });
  const isOutflow =
    summary.amount !== undefined && OUTFLOW_FUNCTIONS.has(summary.fn);

  const [holdPct, setHoldPct] = useState(0);
  const [holding, setHolding] = useState(false);
  const [holdHint, setHoldHint] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startMsRef = useRef(0);
  const firedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearTimer();
    firedRef.current = false;
    setHolding(false);
    setHoldPct(0);
    setHoldHint(false);
    return () => clearTimer();
  }, [clearTimer, macroHold.required, summary.amount, summary.fn, summary.target]);

  const startHold = useCallback(() => {
    if (!macroHold.required || firedRef.current || timerRef.current !== null) return;
    setHoldHint(false);
    setHolding(true);
    setHoldPct(0);
    startMsRef.current = Date.now();
    void fireHaptic("selection");
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startMsRef.current;
      const pct = Math.min(100, Math.round((elapsed / HOLD_TO_CONFIRM_MS) * 100));
      setHoldPct(pct);
      if (elapsed >= HOLD_TO_CONFIRM_MS) {
        clearTimer();
        if (!firedRef.current) {
          firedRef.current = true;
          setHolding(false);
          setHoldPct(100);
          void fireHaptic("success");
          onConfirm();
        }
      }
    }, 40);
  }, [clearTimer, macroHold.required, onConfirm]);

  const cancelHold = useCallback(() => {
    const wasActive = timerRef.current !== null;
    clearTimer();
    if (!firedRef.current && wasActive) {
      setHolding(false);
      setHoldPct(0);
      setHoldHint(true);
    }
  }, [clearTimer]);

  return (
    <section
      aria-labelledby="confirm-preview-heading"
      data-testid="confirm-preview"
      className="grid gap-3 rounded-[14px] border-l-[3px] border-l-[#56CCF2] bg-[#171a25] p-4 text-[#e8eaf2]"
      style={{
        border: "1px solid rgba(255,255,255,.06)",
        borderLeft: "3px solid #56CCF2",
      }}
    >
      <p
        id="confirm-preview-heading"
        className="text-xs font-bold uppercase tracking-wider opacity-70"
      >
        Review before signing
      </p>
      <p className="text-base font-semibold">{verb}</p>
      {summary.amount !== undefined && (
        <p
          className="text-lg font-extrabold text-sky-500"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {summary.amount} {tokenLabel}
        </p>
      )}
      {isOutflow && !macroHold.required && (
        <p
          data-testid="confirm-fee-honesty"
          className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1 text-xs font-medium text-emerald-300"
        >
          Protocol fee: $0.00 · Exact amount only
        </p>
      )}
      {macroHold.required && (
        <p
          data-testid="confirm-macro-friction"
          className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-2.5 py-1.5 text-xs font-medium text-amber-200"
        >
          High-value escrow (≥ $100) · Hold 1.2s to confirm exact outflow · Protocol fee: $0.00
        </p>
      )}
      {zeroOutflow && (
        <p
          data-testid="confirm-zero-outflow"
          className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1 text-xs font-medium text-emerald-300"
        >
          {zeroOutflow}
        </p>
      )}
      <p className="break-all text-xs opacity-70">
        {`contract ${summary.target.slice(0, 10)}…${summary.target.slice(-6)}`}
      </p>
      {holdHint && macroHold.required && (
        <p role="status" className="text-xs text-amber-300">
          Hold the button for 1.2s to confirm this high-value transfer.
        </p>
      )}
      <div className="flex flex-wrap gap-3 pt-1">
        {macroHold.required ? (
          <button
            type="button"
            data-testid="confirm-sign"
            data-cta
            onPointerDown={startHold}
            onPointerUp={cancelHold}
            onPointerLeave={cancelHold}
            onPointerCancel={cancelHold}
            onBlur={cancelHold}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                e.preventDefault();
                startHold();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === " " || e.key === "Enter") {
                cancelHold();
              }
            }}
            onClick={() => {
              if (!firedRef.current) setHoldHint(true);
            }}
            className="relative min-h-[48px] select-none overflow-hidden rounded-[14px] bg-rose-500 px-5 py-2.5 text-sm font-bold text-[#0a0b10]"
          >
            <span
              data-testid="confirm-hold-progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={holdPct}
              aria-label="Hold to confirm progress"
              className="pointer-events-none absolute inset-y-0 left-0 bg-[#0a0b10]/20 transition-[width] duration-75"
              style={{ width: `${holdPct}%` }}
            />
            <span className="relative z-10">
              {holding ? `Holding… ${holdPct}%` : "Hold 1.2s to confirm & sign"}
            </span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="confirm-sign"
            data-cta
            onClick={onConfirm}
            className="min-h-[48px] rounded-[14px] bg-rose-500 px-5 py-2.5 text-sm font-bold text-[#0a0b10]"
          >
            Confirm &amp; sign
          </button>
        )}
        <button
          type="button"
          data-testid="cancel-sign"
          onClick={onCancel}
          className="min-h-[48px] rounded-[14px] px-4 py-2.5 text-sm font-semibold text-[#a7adc0]"
        >
          Cancel
        </button>
      </div>
    </section>
  );
};


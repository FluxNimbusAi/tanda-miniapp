"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fireHaptic } from "@/lib/haptics";
import { HOLD_TO_CONFIRM_MS } from "@/lib/scientificSplitEngine";

export interface HoldToConfirmButtonProps {
  label: string;
  holdLabel?: string;
  confirmedLabel?: string;
  requiresHold: boolean;
  holdDurationMs?: number;
  protocolFeeDisplay?: string;
  disabled?: boolean;
  idempotencyKey?: string;
  onConfirm: () => void;
  testId?: string;
  "data-testid"?: string;
  "data-cta"?: boolean;
  a11yCheckTestId?: string;
  className?: string;
  usePrimaryCtaStyle?: boolean;
}

export function HoldToConfirmButton({
  label,
  holdLabel,
  confirmedLabel = "Confirmed ✓",
  requiresHold,
  holdDurationMs = HOLD_TO_CONFIRM_MS,
  protocolFeeDisplay = "$0.00",
  disabled = false,
  idempotencyKey,
  onConfirm,
  testId,
  "data-testid": dataTestId,
  "data-cta": dataCta,
  a11yCheckTestId,
  className = "",
  usePrimaryCtaStyle = true,
}: HoldToConfirmButtonProps) {
  const resolvedTestId = dataTestId ?? testId ?? "hold-to-confirm-btn";
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [a11ySingleTap, setA11ySingleTap] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = useRef(0);
  const confirmedKeyRef = useRef<string | null>(null);
  const suppressNextClickRef = useRef(false);

  const clearHoldTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearHoldTimer();
    elapsedRef.current = 0;
    setHolding(false);
    setProgress(0);
    setConfirmed(false);
    confirmedKeyRef.current = null;
    suppressNextClickRef.current = false;
  }, [idempotencyKey, requiresHold, clearHoldTimer]);

  useEffect(() => {
    return () => {
      clearHoldTimer();
    };
  }, [clearHoldTimer]);

  const fireOnce = useCallback(() => {
    if (disabled) return;
    const key = idempotencyKey ?? "__single_gesture__";
    if (idempotencyKey !== undefined && confirmedKeyRef.current === key) {
      return;
    }
    confirmedKeyRef.current = key;
    setConfirmed(true);
    setHolding(false);
    setProgress(1);
    fireHaptic(requiresHold ? "success" : "impact");
    onConfirm();
  }, [disabled, idempotencyKey, onConfirm, requiresHold]);

  const startHold = useCallback(() => {
    if (disabled || !requiresHold || a11ySingleTap || confirmed) return;
    if (idempotencyKey !== undefined && confirmedKeyRef.current === idempotencyKey) {
      return;
    }
    clearHoldTimer();
    elapsedRef.current = 0;
    setHolding(true);
    setProgress(0);
    fireHaptic("selection");

    const tickMs = 50;
    const safeDuration = Math.max(200, holdDurationMs);
    timerRef.current = setInterval(() => {
      elapsedRef.current += tickMs;
      const ratio = Math.min(1, elapsedRef.current / safeDuration);
      setProgress(ratio);
      if (elapsedRef.current >= safeDuration) {
        clearHoldTimer();
        suppressNextClickRef.current = true;
        fireOnce();
      }
    }, tickMs);
  }, [
    disabled,
    requiresHold,
    a11ySingleTap,
    confirmed,
    idempotencyKey,
    clearHoldTimer,
    holdDurationMs,
    fireOnce,
  ]);

  const cancelHold = useCallback(() => {
    clearHoldTimer();
    if (!confirmed) {
      elapsedRef.current = 0;
      setHolding(false);
      setProgress(0);
    }
  }, [clearHoldTimer, confirmed]);

  const handleClick = useCallback(() => {
    if (disabled) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (!requiresHold || a11ySingleTap) {
      fireOnce();
    }
  }, [disabled, requiresHold, a11ySingleTap, fireOnce]);

  const pct = Math.round(progress * 100);
  const resolvedLabel = !requiresHold
    ? label
    : confirmed
      ? confirmedLabel
      : a11ySingleTap
        ? label
        : holding
          ? `Holding (${pct}%) · Keep pressing`
          : (holdLabel ?? `Hold ${(holdDurationMs / 1000).toFixed(1)}s · ${label}`);

  const resolvedA11yId = a11yCheckTestId ?? `${resolvedTestId}-a11y-check`;

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        data-testid={resolvedTestId}
        data-cta={dataCta ?? (usePrimaryCtaStyle ? true : undefined)}
        data-requires-hold={requiresHold ? "true" : "false"}
        data-hold-active={holding ? "true" : "false"}
        disabled={disabled}
        onClick={handleClick}
        onPointerDown={(e) => {
          if (e.button !== undefined && e.button !== 0) return;
          startHold();
        }}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onKeyDown={(e) => {
          if (!requiresHold || a11ySingleTap) return;
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            if (!e.repeat) startHold();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") {
            cancelHold();
          }
        }}
        onBlur={cancelHold}
        className={`relative inline-flex min-h-[48px] items-center justify-center overflow-hidden rounded-[14px] px-5 py-2.5 text-sm font-bold transition touch-pan-y select-none disabled:opacity-60 ${
          usePrimaryCtaStyle ? "bg-rose-500 text-[#0a0b10]" : ""
        } ${className}`.trim()}
      >
        {requiresHold && !a11ySingleTap ? (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-emerald-400/35 transition-transform duration-75"
              style={{
                transform: `scaleX(${progress})`,
                transformOrigin: "left",
              }}
            />
            <span className="relative z-10">{resolvedLabel}</span>
          </>
        ) : (
          resolvedLabel
        )}
      </button>

      {requiresHold && !confirmed && (
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-xs text-slate-300">
          <input
            type="checkbox"
            data-testid={resolvedA11yId}
            checked={a11ySingleTap}
            onChange={(e) => setA11ySingleTap(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-[#38BDF8]"
          />
          <span>
            Accessible single-tap mode (replaces 1.2s hold · Fee: {protocolFeeDisplay})
          </span>
        </label>
      )}
    </div>
  );
}

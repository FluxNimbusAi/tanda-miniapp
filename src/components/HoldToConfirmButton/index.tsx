"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { fireHaptic } from "@/lib/haptics";
import {
  evaluatePositiveFriction,
  type FrictionCeremony,
} from "@/lib/positiveFrictionPolicy";

export interface HoldConfirmCommitPayload {
  readonly idempotencyKey: string;
  readonly ceremony: FrictionCeremony;
}

export interface HoldToConfirmButtonProps {
  readonly amountAtomic: bigint;
  readonly idempotencyKey: string;
  readonly label: string;
  readonly holdLabel?: string;
  readonly confirmedLabel?: string;
  readonly recipientLabel?: string;
  readonly isProgrammableEscrow?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly onConfirm: (payload: HoldConfirmCommitPayload) => void | Promise<void>;
}

/**
 * Calibrated Positive-Friction Transactional Trigger (`Part 2.1` & `Module A`).
 *
 * - Below $100.00 USDC (non-escrow): single tap with <100 ms optimistic haptic response.
 * - At/above $100.00 USDC or programmable multi-seat escrow: tactile 1.2 s Hold-to-Confirm
 *   with compositor-only `scaleX` progress bar, keyboard Space/Enter hold accessibility,
 *   >= 48x48 px Fitts thumb-arc sizing, `touch-pan-y` scroll safety, exact "$0.00" fee
 *   disclosure via `aria-describedby`, and exact-once `idempotencyKey` execution lock.
 */
export function HoldToConfirmButton({
  amountAtomic,
  idempotencyKey,
  label,
  holdLabel,
  confirmedLabel = "Confirmed",
  recipientLabel,
  isProgrammableEscrow = false,
  disabled = false,
  className = "",
  onConfirm,
}: HoldToConfirmButtonProps): React.ReactElement {
  const summaryId = useId();
  const policy = evaluatePositiveFriction({
    amountAtomic,
    recipientLabel,
    isProgrammableEscrow,
  });

  const [isHolding, setIsHolding] = useState(false);
  const [holdProgressPct, setHoldProgressPct] = useState(0);
  const [committedForKey, setCommittedForKey] = useState<string | null>(null);

  const committedKeyRef = useRef<string | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdStartMsRef = useRef<number>(0);

  const clearHoldTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (progressIntervalRef.current !== null) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearHoldTimers();
    };
  }, [clearHoldTimers]);

  const isAlreadyCommitted = committedKeyRef.current === idempotencyKey || committedForKey === idempotencyKey;

  const commitExactlyOnce = useCallback(
    (ceremony: FrictionCeremony) => {
      if (disabled || committedKeyRef.current === idempotencyKey) {
        return;
      }
      committedKeyRef.current = idempotencyKey;
      setCommittedForKey(idempotencyKey);
      setIsHolding(false);
      setHoldProgressPct(100);
      void fireHaptic("success");
      void onConfirm({ idempotencyKey, ceremony });
    },
    [disabled, idempotencyKey, onConfirm],
  );

  const startHold = useCallback(() => {
    if (disabled || isAlreadyCommitted || policy.ceremony !== "hold_to_confirm") {
      return;
    }
    if (holdTimerRef.current !== null) {
      return;
    }
    setIsHolding(true);
    setHoldProgressPct(8); // Immediate <100ms Doherty optimistic visual confirmation
    holdStartMsRef.current = Date.now();
    void fireHaptic("selection");

    const duration = policy.holdDurationMs;
    progressIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - holdStartMsRef.current;
      const pct = Math.min(100, Math.max(8, Math.round((elapsed / duration) * 100)));
      setHoldProgressPct(pct);
    }, 60);

    holdTimerRef.current = setTimeout(() => {
      clearHoldTimers();
      commitExactlyOnce("hold_to_confirm");
    }, duration);
  }, [
    clearHoldTimers,
    commitExactlyOnce,
    disabled,
    isAlreadyCommitted,
    policy.ceremony,
    policy.holdDurationMs,
  ]);

  const cancelHold = useCallback(() => {
    if (policy.ceremony !== "hold_to_confirm") return;
    if (holdTimerRef.current !== null || isHolding) {
      clearHoldTimers();
      setIsHolding(false);
      if (committedKeyRef.current !== idempotencyKey) {
        setHoldProgressPct(0);
      }
    }
  }, [clearHoldTimers, idempotencyKey, isHolding, policy.ceremony]);

  const handleClick = useCallback(() => {
    if (disabled || isAlreadyCommitted) return;
    if (policy.ceremony === "instant_tap") {
      void fireHaptic("selection");
      commitExactlyOnce("instant_tap");
    }
  }, [commitExactlyOnce, disabled, isAlreadyCommitted, policy.ceremony]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabled || isAlreadyCommitted || policy.ceremony !== "hold_to_confirm") {
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (!e.repeat) {
          startHold();
        }
      }
    },
    [disabled, isAlreadyCommitted, policy.ceremony, startHold],
  );

  const handleKeyUp = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (policy.ceremony !== "hold_to_confirm") return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        cancelHold();
      }
    },
    [cancelHold, policy.ceremony],
  );

  const effectiveHoldLabel =
    holdLabel ?? `Hold 1.2s to confirm ${policy.formattedAmountUsd}`;

  const visibleButtonText = isAlreadyCommitted
    ? confirmedLabel
    : policy.ceremony === "hold_to_confirm"
      ? isHolding
        ? "Keep holding to confirm..."
        : effectiveHoldLabel
      : label;

  return (
    <div className="flex w-full flex-col gap-1.5">
      <button
        type="button"
        disabled={disabled || isAlreadyCommitted}
        aria-describedby={summaryId}
        data-ceremony={policy.ceremony}
        data-risk-tier={policy.riskTier}
        data-holding={isHolding ? "true" : "false"}
        onClick={handleClick}
        onPointerDown={policy.ceremony === "hold_to_confirm" ? startHold : undefined}
        onPointerUp={policy.ceremony === "hold_to_confirm" ? cancelHold : undefined}
        onPointerLeave={policy.ceremony === "hold_to_confirm" ? cancelHold : undefined}
        onPointerCancel={policy.ceremony === "hold_to_confirm" ? cancelHold : undefined}
        onKeyDown={policy.ceremony === "hold_to_confirm" ? handleKeyDown : undefined}
        onKeyUp={policy.ceremony === "hold_to_confirm" ? handleKeyUp : undefined}
        onBlur={policy.ceremony === "hold_to_confirm" ? cancelHold : undefined}
        className={`relative inline-flex min-h-[48px] min-w-[48px] w-full touch-pan-y select-none items-center justify-center overflow-hidden rounded-xl bg-emerald-500 px-5 py-3 text-base font-semibold text-slate-950 transition-transform duration-150 ease-out active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 disabled:cursor-not-allowed disabled:opacity-60 ${className}`.trim()}
      >
        {policy.ceremony === "hold_to_confirm" ? (
          <span
            aria-hidden="true"
            data-testid="hold-progress-fill"
            style={{
              transform: `scaleX(${holdProgressPct / 100})`,
              transformOrigin: "left center",
            }}
            className="pointer-events-none absolute inset-0 bg-emerald-300/45 transition-transform duration-75 ease-linear"
          />
        ) : null}
        <span className="relative z-10">{visibleButtonText}</span>
      </button>
      <p
        id={summaryId}
        className="text-center text-xs text-slate-300"
      >
        {policy.deterministicOutcomeSummary}
      </p>
      {isAlreadyCommitted ? (
        <span role="status" aria-live="polite" className="sr-only">
          {confirmedLabel}. {policy.deterministicOutcomeSummary}
        </span>
      ) : null}
    </div>
  );
}

export default HoldToConfirmButton;

/**
 * Psychophysics, Calibrated Positive Friction & Behavioral Economics Policy
 *
 * Implements Parts 1.1–1.3, 2.1, and 4.2 (Modules A & E) reconciled with §0
 * CSO Constitutional Guardrails:
 * - Sweller working-memory ceiling (<= 4 primary clusters) & Hick-Hyman (<= 3 pathways).
 * - Fitts's Law primary thumb-arc touch target floor (>= 48 px).
 * - Doherty Threshold (< 100 ms optimistic feedback; < 400 ms system response).
 * - Calibrated Positive Friction:
 *     * < $100.00 USDC (< BigInt(100_000_000) micro-USDC) -> instant 1-tap biometric flow.
 *     * >= $100.00 USDC (incl. >= $500.00 macro) or programmable multi-seat escrow ->
 *       1.2 s (1200 ms) tactile Hold-to-Confirm with exact "$0.00" TandaBill fee honesty.
 * - Asymmetric Loss-Aversion neutral settlement reminders (zero debt shaming).
 * - Privacy-preserving aggregate funnel target evaluator (zero wallet/PII fields).
 */

const ZERO = BigInt(0);
const CENT_MICROS = BigInt(10_000);
export const USDC_ATOMIC_SCALE = BigInt(1_000_000);
export const MICRO_SPLIT_INSTANT_CEILING_ATOMIC = BigInt(100_000_000); // $100.00 USDC
export const MACRO_ESCROW_THRESHOLD_ATOMIC = BigInt(500_000_000); // $500.00 USDC

export const HOLD_TO_CONFIRM_DURATION_MS = 1200;
export const FITTS_PRIMARY_CTA_MIN_PX = 48;
export const DOHERTY_OPTIMISTIC_BUDGET_MS = 100;
export const DOHERTY_SYSTEM_CEILING_MS = 400;
export const SWELLER_MAX_PRIMARY_CHUNKS = 4;
export const HICK_MAX_PRIMARY_PATHWAYS = 3;

export type FrictionCeremony = "instant_tap" | "hold_to_confirm";
export type FrictionRiskTier = "micro" | "elevated" | "macro";

export interface PositiveFrictionInput {
  readonly amountAtomic: bigint;
  readonly recipientLabel?: string;
  readonly isProgrammableEscrow?: boolean;
}

export interface PositiveFrictionDecision {
  readonly ceremony: FrictionCeremony;
  readonly riskTier: FrictionRiskTier;
  readonly holdDurationMs: number;
  readonly minTouchTargetPx: number;
  readonly optimisticFeedbackBudgetMs: number;
  readonly feeAtomic: bigint;
  readonly formattedAmountUsd: string;
  readonly deterministicOutcomeSummary: string;
}

export interface NeutralReminderInput {
  readonly amountAtomic: bigint;
  readonly billTitle: string;
  readonly closesInHours?: number;
}

export interface AggregateFunnelSnapshot {
  readonly medianTtfsSeconds: number;
  readonly guestToVerifiedRateBps: number;
  readonly settledWithin24hRateBps: number;
}

export interface FunnelTargetEvaluation {
  readonly ttfsMet: boolean;
  readonly guestConversionMet: boolean;
  readonly settlementVelocityMet: boolean;
  readonly allTargetsMet: boolean;
}

/**
 * Formats 6-decimal atomic USDC (`10^6`) into exact `$D.CC` (or sub-cent exact
 * decimal if trailing micro-units are non-zero) using pure BigInt integer division.
 */
export function formatAtomicUsdcExact(amountAtomic: bigint): string {
  if (amountAtomic < ZERO) {
    throw new RangeError("amountAtomic must be non-negative");
  }
  const wholeDollars = amountAtomic / USDC_ATOMIC_SCALE;
  const microRemainder = amountAtomic % USDC_ATOMIC_SCALE;
  const cents = microRemainder / CENT_MICROS;
  const subCentMicros = microRemainder % CENT_MICROS;

  const centsPadded = cents.toString().padStart(2, "0");
  if (subCentMicros === ZERO) {
    return `$${wholeDollars.toString()}.${centsPadded}`;
  }
  const fullMicros = microRemainder.toString().padStart(6, "0").replace(/0+$/, "");
  return `$${wholeDollars.toString()}.${fullMicros}`;
}

export function evaluatePositiveFriction(
  input: PositiveFrictionInput,
): PositiveFrictionDecision {
  const { amountAtomic, recipientLabel, isProgrammableEscrow = false } = input;
  if (amountAtomic < ZERO) {
    throw new RangeError("amountAtomic must be non-negative");
  }

  const cleanRecipient =
    recipientLabel && recipientLabel.trim().length > 0
      ? recipientLabel.trim()
      : "Recipient";
  const formattedAmountUsd = formatAtomicUsdcExact(amountAtomic);
  const deterministicOutcomeSummary = `${cleanRecipient} receives exactly ${formattedAmountUsd}; Fee: $0.00`;

  const requiresHold =
    isProgrammableEscrow || amountAtomic >= MICRO_SPLIT_INSTANT_CEILING_ATOMIC;

  let riskTier: FrictionRiskTier = "micro";
  if (amountAtomic >= MACRO_ESCROW_THRESHOLD_ATOMIC) {
    riskTier = "macro";
  } else if (requiresHold) {
    riskTier = "elevated";
  }

  return {
    ceremony: requiresHold ? "hold_to_confirm" : "instant_tap",
    riskTier,
    holdDurationMs: requiresHold ? HOLD_TO_CONFIRM_DURATION_MS : 0,
    minTouchTargetPx: FITTS_PRIMARY_CTA_MIN_PX,
    optimisticFeedbackBudgetMs: DOHERTY_OPTIMISTIC_BUDGET_MS,
    feeAtomic: ZERO,
    formattedAmountUsd,
    deterministicOutcomeSummary,
  };
}

/**
 * Frames peer-to-peer settlement around group harmony and closure rather than
 * loss-aversion debt collection ("social tax" elimination, Part 1.3 & Module A).
 */
export function formatNeutralSettlementReminder(
  input: NeutralReminderInput,
): string {
  const cleanTitle = input.billTitle.trim() || "your shared bill";
  const formatted = formatAtomicUsdcExact(input.amountAtomic);
  if (
    typeof input.closesInHours === "number" &&
    Number.isFinite(input.closesInHours) &&
    input.closesInHours > 0
  ) {
    const roundedHours = Math.max(1, Math.round(input.closesInHours));
    return `TandaBill auto-reminder: Settle ${formatted} to close ${cleanTitle} (${roundedHours}h left)`;
  }
  return `TandaBill auto-reminder: Settle ${formatted} to close ${cleanTitle}`;
}

/**
 * Evaluates aggregate privacy-preserving funnel KPIs against Module E scientific targets:
 * - Time-to-First-Split (TTFS) < 45 seconds
 * - Guest-to-User Conversion Rate > 35% (3500 bps)
 * - 24-Hour Split Settlement Velocity > 80% (8000 bps)
 */
export function evaluateHabitFunnelTargets(
  snapshot: AggregateFunnelSnapshot,
): FunnelTargetEvaluation {
  const ttfsMet = snapshot.medianTtfsSeconds > 0 && snapshot.medianTtfsSeconds < 45;
  const guestConversionMet = snapshot.guestToVerifiedRateBps > 3500;
  const settlementVelocityMet = snapshot.settledWithin24hRateBps > 8000;
  return {
    ttfsMet,
    guestConversionMet,
    settlementVelocityMet,
    allTargetsMet: ttfsMet && guestConversionMet && settlementVelocityMet,
  };
}

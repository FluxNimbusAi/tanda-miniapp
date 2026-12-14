// Wave-5 Positive Friction (VPGB Behavioral Economics §2.1 & §4.2 Module A)
// Pure integer BigInt currency threshold evaluation — zero IEEE-754 floats,
// zero @/ aliases so unit/golden harnesses can import cleanly anywhere.

/** $100.00 scaled by 1e6 micro-USDC units. */
export const MACRO_HOLD_THRESHOLD_USDC_MINOR = BigInt(100_000_000);

/** Canonical WLD USD reference ($0.40 -> 400_000 micro-USD) matching CreateBillForm. */
export const WLD_USD_REFERENCE_MICRO = BigInt(400_000);

/** Calibrated positive-friction hold duration for >= $100 escrow outflows (ms). */
export const HOLD_TO_CONFIRM_MS = 1200;

/** Only wallet-outflow funding/approval verbs carry calibrated positive friction. */
export const OUTFLOW_FUNCTIONS = new Set(["fundEscrow", "approve"]);

const MICRO_UNIT = BigInt(1_000_000);
const DECIMAL_WITH_OPTIONAL_SYMBOL_RE = /^(\d+)(?:\.(\d+))?(?:\s*(?:USDC|WLD))?$/i;

/**
 * Parse a non-negative human decimal string (optionally suffixed with USDC/WLD)
 * into 6-decimal integer micro-units using exact string padding/slicing.
 * Returns null on empty, negative, "raw", or non-numeric strings.
 */
export function parseDecimalToMicro(raw: string | null | undefined): bigint | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = DECIMAL_WITH_OPTIONAL_SYMBOL_RE.exec(trimmed);
  if (!m) return null;
  const whole = m[1];
  const frac = (m[2] ?? "").slice(0, 6).padEnd(6, "0");
  return BigInt(whole) * MICRO_UNIT + BigInt(frac);
}

export type MacroHoldVerdict = {
  required: boolean;
  usdMinor: bigint | null;
  thresholdLabel: string;
  holdMs: number;
};

/**
 * Outflows >= $100 USD-eq (100 USDC or 250 WLD at reference rate) require a
 * 1.2s tactile Hold-to-Confirm gesture. Micro-splits (< $100) and all zero-outflow /
 * exit actions (claim, confirm, execute, refund, 72h self-rescue, seat rotation)
 * remain instant 1-tap.
 */
export function requiresMacroHold(args: {
  fn: string;
  amount?: string | null;
  token?: string | null;
}): MacroHoldVerdict {
  if (!OUTFLOW_FUNCTIONS.has(args.fn)) {
    return {
      required: false,
      usdMinor: null,
      thresholdLabel: "$100.00",
      holdMs: HOLD_TO_CONFIRM_MS,
    };
  }
  const amtMicro = parseDecimalToMicro(args.amount);
  if (amtMicro === null) {
    return {
      required: false,
      usdMinor: null,
      thresholdLabel: "$100.00",
      holdMs: HOLD_TO_CONFIRM_MS,
    };
  }
  const tokenUpper = (args.token ?? "USDC").trim().toUpperCase();
  const usdMinor = tokenUpper.startsWith("WLD")
    ? (amtMicro * WLD_USD_REFERENCE_MICRO) / MICRO_UNIT
    : amtMicro;

  return {
    required: usdMinor >= MACRO_HOLD_THRESHOLD_USDC_MINOR,
    usdMinor,
    thresholdLabel: "$100.00",
    holdMs: HOLD_TO_CONFIRM_MS,
  };
}

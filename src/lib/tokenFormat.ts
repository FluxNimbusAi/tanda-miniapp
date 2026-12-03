// PHASE 2A (§3.5 formatUnits sweep) — THE one canonical token-amount
// formatter. Every display of a token amount routes through here, and every
// input parse uses parseTokenAmount with the SAME decimals resolution:
//
//   decimals precedence: row.decimals (bill.decimals — the source of truth)
//                     -> frozen pin by token address (config/router2a)
//                     -> 6 (USDC, the historical single-token default)
//
// No `/1e6`, no `10 ** 6`, no float division anywhere downstream of this file:
// viem formatUnits keeps exact BigInt base units decimal-exact (WLD 18-dec
// dust included) before any cosmetic toFixed/trim.
import { formatUnits, parseUnits } from 'viem';

import { tokenDecimals, tokenLabel } from '@/config/router2a';

/** USDC default — every pre-2A bill is 6-dec; unknowns never guess 18. */
export const DEFAULT_DECIMALS = 6;

/** Anything that can carry a decimals truth on the row (oracle payloads,
 *  snapshot rows, chain probes). Extra/absent fields both fine. */
export type DecimalsSource =
  | { decimals?: number | string | null; token?: string | null }
  | null
  | undefined;

/** Resolve the formatting decimals for one bill row (precedence above). */
export function billDecimals(src: DecimalsSource): number {
  const d = Number(src?.decimals);
  if (Number.isInteger(d) && d >= 0 && d <= 36) return d; // bill.decimals is truth
  const t = tokenDecimals(src?.token);
  return t ?? DEFAULT_DECIMALS;
}

/** '$WLD' | 'USDC' for the row's token (label copy law §3.5). */
export function billTokenLabel(src: DecimalsSource): string {
  return tokenLabel(src?.token);
}

/** Base units (any wire shape) -> exact BigInt; fail-closed null. */
export function asUnits(v: unknown): bigint | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? BigInt(Math.round(v)) : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (/^-?\d+$/.test(s)) {
    try {
      return BigInt(s);
    } catch {
      return null;
    }
  }
  // Wire rows occasionally carry decimal strings ("25.0"); Number() matched
  // the old sites' fidelity class, and base units stay integers by contract.
  const n = Number(s);
  return Number.isFinite(n) ? BigInt(Math.round(n)) : null;
}

/** Exact decimal STRING of an amount (never throws, never floats). */
export function tokenAmount(
  v: unknown,
  decimals: number = DEFAULT_DECIMALS,
): string | null {
  const u = asUnits(v);
  return u === null ? null : formatUnits(u, decimals);
}

/** Numeric human value for cosmetic math only (sums, integer checks). */
export function tokenValue(
  v: unknown,
  decimals: number = DEFAULT_DECIMALS,
): number | null {
  const s = tokenAmount(v, decimals);
  return s === null ? null : Number(s);
}

/** Fixed-dp display, byte-identical to the old `(units / 1e6).toFixed(dp)`
 *  class for 6-dec inputs. `fallback` covers fail-closed nulls. */
export function fixedAmount(
  v: unknown,
  decimals: number = DEFAULT_DECIMALS,
  dp = 2,
  fallback?: string,
): string {
  const n = tokenValue(v, decimals);
  if (n === null) return fallback ?? '—';
  return n.toFixed(dp);
}

/** Decorative-zero-trim display (Explorer L1b law): trims only past a dot,
 *  so "100" can never become "1". */
export function trimmedAmount(
  v: unknown,
  decimals: number = DEFAULT_DECIMALS,
  fallback = '—',
): string {
  const raw = tokenAmount(v, decimals);
  if (raw === null) return fallback;
  return raw.includes('.') ? raw.replace(/0+$/, '').replace(/\.$/, '') : raw;
}

/** User decimal input -> exact base units at the token's decimals.
 *  viem parseUnits silently FLOORS digits past the token's decimals, so the
 *  gate runs FIRST: more fraction digits than the token has = null (fail
 *  closed — the user sees the error line, the wire never ships truncated). */
export function parseTokenAmount(input: string, decimals: number): bigint | null {
  const s = input.trim();
  if (!amountPattern(decimals).test(s)) return null;
  try {
    return parseUnits(s, decimals);
  } catch {
    return null;
  }
}

/** Input gate for `up to N decimals` copy + validation, N from the token. */
export function amountPattern(decimals: number): RegExp {
  return new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`);
}

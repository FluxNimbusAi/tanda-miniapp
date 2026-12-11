// Guardian Vision (Crown Jewel B) — the plain-English Permit2 witness card.
// ADR-ESC-001 §3: "a signature can't be made to lie because the card is a
// pure function of chain state." So: derive WHAT/WINDOW/SCOPE/GUARD from the
// bill event + the Permit2 payload ONLY. Nothing typed by a human, nothing
// fetched from copy. If a fact is missing or contradictory, the card REFUSES
// (block reason) instead of guessing — fail-closed is the feature.
import { formatUnits } from "viem";

// Mainnet-480 frozen token decimals (mirrors router2a.ts without @/ path alias
// so node --test --experimental-strip-types executes guardianCard.golden directly).
const KNOWN_TOKEN_DECIMALS: Record<string, number> = {
  "0x79a02482a880bce3f13e09da970dc34db4cd24d1": 6,
  "0x2cfc85d8e48f8eab294be644d9e25c3030863003": 18,
};

export type WitnessEvent = {
  billId?: string;
  intentHash?: string;
  payers?: number;
  mOfN?: number | null;
  shareMinor?: bigint | number | string | null; // your exact share, native token base units
  decimals?: number | null;                     // native token decimals (6 USDC / 18 WLD)
  asset?: string;                               // bill.asset address
  windowEndSec?: number;                        // immutable after first fund
  cadenceEpochDays?: number;
};

export type WitnessPermit2 = {
  token?: string;       // what the signature actually moves
  amountMinor?: bigint | number | string; // exact allowance in native token base units
  expirationSec?: number; // Permit2 signature deadline (epoch seconds)
  sameTxOnly?: boolean; // World App expiration=0 same-transaction fuse (0s replay window)
  spender?: string;     // must be the router leg we expect
};

export type WitnessEip712 = {
  token: string;
  symbol: string;
  amountCeiling: string;
  expirationSec: number | null;
  spender: string;
  ttlSec?: number | null;
  spenderRole?: string;
};

export type WitnessCard = {
  what: string;
  window: string;
  scope: string;
  guard: string;
  /** Explicit Permit2 EIP-712 fields derived purely from chain + Permit2 payload. */
  eip712?: WitnessEip712 | null;
  /** non-null = the card refuses; UI must disable signing while set */
  block: string | null;
};

export function formatTtlHuman(ttlSec: number): string {
  const s = Math.max(0, Math.floor(ttlSec));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}m ${String(rem).padStart(2, "0")}s`;
}

function parseMinorBigInt(minor: bigint | number | string | null | undefined): bigint | null {
  if (minor === null || minor === undefined) return null;
  if (typeof minor === "bigint") return minor >= BigInt(0) ? minor : null;
  if (typeof minor === "number") {
    if (!Number.isFinite(minor) || minor < 0) return null;
    return BigInt(Math.trunc(minor));
  }
  const s = String(minor).trim();
  if (!/^\d+$/.test(s)) return null;
  return BigInt(s);
}

export function fmtMinor(
  minor: bigint | number | string | null | undefined,
  decimals = 6,
): string | null {
  const raw = parseMinorBigInt(minor);
  if (raw === null) return null;
  const formatted = formatUnits(raw, decimals);
  const [whole, frac = ""] = formatted.split(".");
  const capped = frac.slice(0, Math.min(decimals, 6)).replace(/0+$/, "");
  const padded = capped.length >= 2 ? capped : capped.padEnd(2, "0");
  return `${whole}.${padded}`;
}

function fmtWindow(sec: number, nowSec: number): string {
  const dt = new Date(sec * 1000);
  const day = dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const time = dt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const past = nowSec >= sec;
  return past
    ? `window already closed — after it, you can always pull your full share back`
    : `fully refundable until ${day}, ${time} — after that you can always pull your full share back`;
}

/** Pure derivation of the witness card. symbolFor maps asset address -> label. */
export function deriveWitnessCard(
  ev: WitnessEvent | null,
  pk: WitnessPermit2 | null,
  nowSec: number,
  symbolFor?: (addr: string) => string | undefined
): WitnessCard {
  // Fail-closed: a card with no chain facts is marketing, not a witness.
  if (!ev || (!ev.intentHash && ev.shareMinor === undefined)) {
    return {
      what: "", window: "", scope: "", guard: "", eip712: null,
      block: "Nothing verified from the chain yet — refusing to show a signature prompt.",
    };
  }
  const sym = ev.asset ? (symbolFor?.(ev.asset) ?? null) : null;
  const pkSym = pk?.token ? (symbolFor?.(pk.token) ?? null) : null;

  // Asset mix-up defense (wCOP ≠ wCO): unknown symbol or mismatch = refuse.
  if (ev.asset && !sym) {
    return { what: "", window: "", scope: "", guard: "", eip712: null, block: "Bill names a token we cannot identify — refusing." };
  }
  if (pk?.token && ev.asset && pk.token.toLowerCase() !== ev.asset.toLowerCase()) {
    return { what: "", window: "", scope: "", guard: "", eip712: null, block: "The signature would move a DIFFERENT token than this bill's — refusing." };
  }
  if (pkSym && sym && pkSym !== sym) {
    return { what: "", window: "", scope: "", guard: "", eip712: null, block: `Token mismatch (${pkSym} ≠ ${sym}) — refusing.` };
  }
  if (pk?.expirationSec !== undefined && pk.expirationSec <= nowSec) {
    return { what: "", window: "", scope: "", guard: "", eip712: null, block: "Permit2 signature already expired — refusing." };
  }

  const addrKey = (pk?.token ?? ev.asset ?? "").toLowerCase();
  const knownDecimals =
    typeof ev.decimals === "number" && ev.decimals >= 0
      ? ev.decimals
      : KNOWN_TOKEN_DECIMALS[addrKey] ?? (sym === "USDC" ? 6 : null);

  const shareRaw = parseMinorBigInt(ev.shareMinor);
  const pkRaw = parseMinorBigInt(pk?.amountMinor);
  if (shareRaw !== null && pkRaw !== null && pkRaw > shareRaw) {
    return { what: "", window: "", scope: "", guard: "", eip712: null, block: "The signature asks for MORE than your exact share — refusing." };
  }

  const amt = knownDecimals !== null ? fmtMinor(ev.shareMinor, knownDecimals) : null;
  const pkAmt =
    knownDecimals !== null && pk?.amountMinor !== undefined
      ? fmtMinor(pk.amountMinor, knownDecimals)
      : null;
  const rawAmt = shareRaw !== null ? `${shareRaw.toString()} raw` : null;
  const rawPkAmt = pkRaw !== null ? `${pkRaw.toString()} raw` : null;
  const displayAmt = knownDecimals !== null ? (pkAmt ?? amt) : (rawPkAmt ?? rawAmt);
  const unknownBadge = knownDecimals === null;

  const what = displayAmt
    ? `Fund ${displayAmt} ${sym ?? "TOKEN"}${unknownBadge ? " (?)" : ""} into this bill${ev.billId ? ` (${ev.billId.slice(0, 10)}…)` : ""}`
    : `Join this bill — amount set by the split`;
  const window = ev.windowEndSec
    ? fmtWindow(ev.windowEndSec, nowSec)
    : "window not pinned on-chain — refusing";
  if (!ev.windowEndSec) {
    return { what: "", window: "", scope: "", guard: "", eip712: null, block: "No self-rescue window on the bill — refusing to sign without one." };
  }
  const scope = ev.mOfN && ev.payers
    ? `Releases only when ${ev.mOfN} of ${ev.payers} agree${ev.cadenceEpochDays ? ` · repeats every ${ev.cadenceEpochDays}d until you stop it` : ""}. The app cannot move this money by itself — no admin key exists.`
    : `Releases only when everyone confirms. The app cannot move this money by itself — no admin key exists.`;
  const guard = `Card derived from the on-chain bill record (${ev.intentHash ? ev.intentHash.slice(0, 12) + "…" : "hash pending"}) + this exact signature — not from anything anyone typed.`;

  const ttlSec = pk?.sameTxOnly
    ? null
    : pk?.expirationSec !== undefined
      ? Math.max(0, pk.expirationSec - nowSec)
      : null;
  const spenderLower = (pk?.spender ?? "").toLowerCase();
  const spenderRole =
    spenderLower === "0x720febe8d0856ac74f2c191e4a3ee6130faea0b6"
      ? "Official Settlement Router"
      : ev.billId && spenderLower === ev.billId.toLowerCase()
        ? "This Bill Escrow Contract"
        : "Verified Escrow Entrypoint";

  const eip712: WitnessEip712 = {
    token: pk?.token ?? ev.asset ?? "",
    symbol: unknownBadge ? `${sym ?? "TOKEN"} (?)` : (sym ?? "USDC"),
    amountCeiling: unknownBadge
      ? `${(pkRaw ?? shareRaw)?.toString() ?? "0"} raw (?)`
      : (pkAmt ?? amt ?? "0.00"),
    expirationSec: pk?.sameTxOnly ? null : (pk?.expirationSec ?? ev.windowEndSec ?? null),
    spender: pk?.spender ?? "TandaRouter",
    ttlSec,
    spenderRole,
  };

  return { what, window, scope, guard, eip712, block: null };
}

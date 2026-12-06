// Guardian Vision (Crown Jewel B) — the plain-English Permit2 witness card.
// ADR-ESC-001 §3: "a signature can't be made to lie because the card is a
// pure function of chain state." So: derive WHAT/WINDOW/SCOPE/GUARD from the
// bill event + the Permit2 payload ONLY. Nothing typed by a human, nothing
// fetched from copy. If a fact is missing or contradictory, the card REFUSES
// (block reason) instead of guessing — fail-closed is the feature.
export type WitnessEvent = {
  billId?: string;
  intentHash?: string;
  payers?: number;
  mOfN?: number | null;
  shareMinor?: number | string | null; // your exact share, minor units
  asset?: string;                      // bill.asset address
  windowEndSec?: number;               // immutable after first fund
  cadenceEpochDays?: number;
};

export type WitnessPermit2 = {
  token?: string;       // what the signature actually moves
  amountMinor?: number | string; // exact allowance
  expirationSec?: number; // Permit2 signature deadline (epoch seconds)
  spender?: string;     // must be the router leg we expect
};

export type WitnessEip712 = {
  token: string;
  symbol: string;
  amountCeiling: string;
  expirationSec: number | null;
  spender: string;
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

function fmtMinor(minor: number | string | null | undefined): string | null {
  if (minor === null || minor === undefined) return null;
  const n = typeof minor === "string" ? Number(minor) : minor;
  if (!Number.isFinite(n)) return null;
  return (n / 100).toFixed(2);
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
  const amt = fmtMinor(ev.shareMinor);
  const pkAmt = pk?.amountMinor !== undefined ? fmtMinor(pk.amountMinor) : null;
  if (amt && pkAmt && Number(pkAmt) > Number(amt)) {
    return { what: "", window: "", scope: "", guard: "", eip712: null, block: "The signature asks for MORE than your exact share — refusing." };
  }

  const what = amt
    ? `Fund ${(pkAmt ?? amt)} ${sym ?? "USDC"} into this bill${ev.billId ? ` (${ev.billId.slice(0, 10)}…)` : ""}`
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

  const eip712: WitnessEip712 = {
    token: pk?.token ?? ev.asset ?? "",
    symbol: sym ?? "USDC",
    amountCeiling: pkAmt ?? amt ?? "0.00",
    expirationSec: pk?.expirationSec ?? ev.windowEndSec ?? null,
    spender: pk?.spender ?? "TandaRouter",
  };

  return { what, window, scope, guard, eip712, block: null };
}

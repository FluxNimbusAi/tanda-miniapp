// Scientific HCI, Behavioral Economics & BigInt Split Engine (Pillar 2: TandaBill).
// Zero IEEE-754 floating-point currency math: every monetary calculation runs
// in bigint atomic base units (10^6 micro-USDC, 10^18 wei WLD, or 10^2 cents)
// with deterministic remainder allocation and <= N-1 Min-Cash-Flow graph clearing.
import { formatUnits, parseUnits } from "viem";

export type ItemizedMemberInput = {
  id: string;
  label: string;
  /** Plain decimal string in token units, e.g. "18.50" */
  itemsAmount: string;
};

export type ItemizedMemberShare = {
  id: string;
  label: string;
  itemsUnits: bigint;
  proportionalTaxTipUnits: bigint;
  remainderBonusUnits: bigint;
  totalUnits: bigint;
  formattedTotal: string;
  formattedItems: string;
  formattedTaxTip: string;
};

export type ProportionalItemizedResult = {
  decimals: number;
  roundIndex: number;
  subtotalUnits: bigint;
  taxUnits: bigint;
  tipUnits: bigint;
  taxAndTipUnits: bigint;
  grandTotalUnits: bigint;
  formattedSubtotal: string;
  formattedTaxAndTip: string;
  formattedGrandTotal: string;
  /** Count of 1-atomic-unit remainders distributed deterministically */
  remainderUnitsDistributed: bigint;
  remainderRecipientLabels: string[];
  shares: ItemizedMemberShare[];
};

export type DirectedExpenseEdge = {
  /** Debtor who owes for this item/tab */
  from: string;
  /** Creditor who fronted this item/tab */
  to: string;
  /** Decimal amount string, e.g. "24.00" */
  amount: string;
};

export type NetSettlementTransfer = {
  from: string;
  to: string;
  amountUnits: bigint;
  formattedAmount: string;
};

export type DebtGraphSimplificationResult = {
  decimals: number;
  participantCount: number;
  rawEdgeCount: number;
  transfers: NetSettlementTransfer[];
  /** Guaranteed <= Math.max(0, activeParticipantCount - 1) */
  maxTheoreticalTransfers: number;
  eliminatedTransfers: number;
  totalGrossVolumeUnits: bigint;
  totalNetVolumeUnits: bigint;
  formattedGrossVolume: string;
  formattedNetVolume: string;
};

export type PositiveFrictionAssessment = {
  mode: "instant_tap" | "hold_to_confirm";
  holdDurationMs: number;
  thresholdUsdEqCents: bigint;
  amountUsdEqCents: bigint;
  formattedUsdEq: string;
  deterministicOutcomeLine: string;
};

const DECIMAL_INPUT_RE = /^\d+(\.\d+)?$/;
const ZERO = BigInt(0);
const ONE = BigInt(1);

/** Fail-closed decimal parser into bigint base units (allows "0" for tax/tip). */
export function parseNonNegativeUnits(
  raw: string | null | undefined,
  decimals = 6,
): bigint | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return ZERO;
  if (!DECIMAL_INPUT_RE.test(trimmed)) return null;
  const dotIdx = trimmed.indexOf(".");
  if (dotIdx !== -1 && trimmed.length - dotIdx - 1 > decimals) return null;
  try {
    const parsed = parseUnits(trimmed, decimals);
    return parsed >= ZERO ? parsed : null;
  } catch {
    return null;
  }
}

/** Deterministic string formatter for bigint units without locale drift. */
export function formatAtomicUnits(
  units: bigint,
  decimals = 6,
  fixedDecimals?: number,
): string {
  const negative = units < ZERO;
  const abs = negative ? -units : units;
  const raw = formatUnits(abs, decimals);
  const [whole, frac = ""] = raw.split(".");
  let out: string;
  if (typeof fixedDecimals === "number" && fixedDecimals >= 0) {
    if (fixedDecimals === 0) {
      out = whole;
    } else {
      out = `${whole}.${frac.padEnd(fixedDecimals, "0").slice(0, fixedDecimals)}`;
    }
  } else if (!frac) {
    out = decimals === 2 || decimals === 6 ? `${whole}.00` : whole;
  } else {
    const trimmedFrac = frac.replace(/0+$/, "");
    if (!trimmedFrac) {
      out = decimals === 2 || decimals === 6 ? `${whole}.00` : whole;
    } else if ((decimals === 2 || decimals === 6) && trimmedFrac.length < 2) {
      out = `${whole}.${trimmedFrac.padEnd(2, "0")}`;
    } else {
      out = `${whole}.${trimmedFrac}`;
    }
  }
  return negative ? `-${out}` : out;
}

/**
 * Module B (4.2): Proportional Tax & Tip Itemization in pure BigInt:
 *   Total_i = Items_i + floor((Tax + Tip) * Items_i / Sum(Items)) + r_i
 * Remainder r_i in {0, 1} is allocated by Largest Fractional Numerator first,
 * with exact ties broken by verifiable round-robin `(index - roundIndex) mod n`
 * so recurring circles never penalize the same seat perpetually.
 */
export function computeProportionalItemizedSplit(params: {
  members: ItemizedMemberInput[];
  taxAmount?: string;
  tipAmount?: string;
  /** Default 2 (exact cents for human receipt itemization) or 6/18 for raw token units */
  decimals?: number;
  /** Round-robin epoch counter (>= 0) for fair remainder rotation on ties */
  roundIndex?: number;
}): ProportionalItemizedResult | null {
  const decimals = params.decimals ?? 2;
  const roundIndex = Math.max(0, Math.trunc(params.roundIndex ?? 0));
  if (!Array.isArray(params.members) || params.members.length === 0) return null;

  const taxUnits = parseNonNegativeUnits(params.taxAmount ?? "0", decimals);
  const tipUnits = parseNonNegativeUnits(params.tipAmount ?? "0", decimals);
  if (taxUnits === null || tipUnits === null) return null;

  const parsedMembers: Array<{ id: string; label: string; itemsUnits: bigint }> = [];
  let subtotalUnits = ZERO;

  for (const m of params.members) {
    const label = (m.label ?? "").trim();
    if (!label) return null;
    const units = parseNonNegativeUnits(m.itemsAmount, decimals);
    if (units === null || units <= ZERO) return null;
    parsedMembers.push({ id: m.id, label, itemsUnits: units });
    subtotalUnits += units;
  }

  if (subtotalUnits <= ZERO) return null;

  const n = parsedMembers.length;
  const taxAndTipUnits = taxUnits + tipUnits;
  const grandTotalUnits = subtotalUnits + taxAndTipUnits;

  const baseExtras: bigint[] = [];
  const numerators: bigint[] = [];
  let allocatedExtra = ZERO;

  for (let i = 0; i < n; i++) {
    const prod = taxAndTipUnits * parsedMembers[i].itemsUnits;
    const floorShare = prod / subtotalUnits;
    const remNum = prod % subtotalUnits;
    baseExtras.push(floorShare);
    numerators.push(remNum);
    allocatedExtra += floorShare;
  }

  const remainderCount = taxAndTipUnits - allocatedExtra;
  const bonuses = new Array<bigint>(n).fill(ZERO);

  if (remainderCount > ZERO) {
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
      if (numerators[b] !== numerators[a]) {
        return numerators[b] > numerators[a] ? 1 : -1;
      }
      const rotA = (((a - roundIndex) % n) + n) % n;
      const rotB = (((b - roundIndex) % n) + n) % n;
      return rotA - rotB;
    });
    const rNum = Number(remainderCount);
    for (let k = 0; k < rNum; k++) {
      bonuses[order[k]] = ONE;
    }
  }

  const fixedFmt = decimals === 2 ? 2 : undefined;
  const remainderRecipientLabels: string[] = [];
  const shares: ItemizedMemberShare[] = parsedMembers.map((m, i) => {
    const taxTipShare = baseExtras[i] + bonuses[i];
    const total = m.itemsUnits + taxTipShare;
    if (bonuses[i] > ZERO) {
      remainderRecipientLabels.push(m.label);
    }
    return {
      id: m.id,
      label: m.label,
      itemsUnits: m.itemsUnits,
      proportionalTaxTipUnits: taxTipShare,
      remainderBonusUnits: bonuses[i],
      totalUnits: total,
      formattedTotal: formatAtomicUnits(total, decimals, fixedFmt),
      formattedItems: formatAtomicUnits(m.itemsUnits, decimals, fixedFmt),
      formattedTaxTip: formatAtomicUnits(taxTipShare, decimals, fixedFmt),
    };
  });

  return {
    decimals,
    roundIndex,
    subtotalUnits,
    taxUnits,
    tipUnits,
    taxAndTipUnits,
    grandTotalUnits,
    formattedSubtotal: formatAtomicUnits(subtotalUnits, decimals, fixedFmt),
    formattedTaxAndTip: formatAtomicUnits(taxAndTipUnits, decimals, fixedFmt),
    formattedGrandTotal: formatAtomicUnits(grandTotalUnits, decimals, fixedFmt),
    remainderUnitsDistributed: remainderCount,
    remainderRecipientLabels,
    shares,
  };
}

/**
 * Module B (2.3 & 4.2): Min-Cash-Flow Directed Debt Graph Simplifier.
 * Computes exact net vertex balances in BigInt across G = (V, E) so N active
 * participants execute at most N - 1 net settlement transfers with 0 unit drift.
 */
export function simplifyDebtGraphMinCashFlow(
  edges: DirectedExpenseEdge[],
  decimals = 2,
): DebtGraphSimplificationResult | null {
  if (!Array.isArray(edges) || edges.length === 0) return null;

  const balances = new Map<string, bigint>();
  const displayNames = new Map<string, string>();
  let totalGrossVolumeUnits = ZERO;
  let validEdgeCount = 0;

  for (const e of edges) {
    const rawFrom = (e.from ?? "").trim();
    const rawTo = (e.to ?? "").trim();
    if (!rawFrom || !rawTo) return null;
    const units = parseNonNegativeUnits(e.amount, decimals);
    if (units === null || units <= ZERO) return null;

    const fromKey = rawFrom.toLowerCase();
    const toKey = rawTo.toLowerCase();
    if (!displayNames.has(fromKey)) displayNames.set(fromKey, rawFrom);
    if (!displayNames.has(toKey)) displayNames.set(toKey, rawTo);
    validEdgeCount += 1;

    if (fromKey === toKey) continue;
    totalGrossVolumeUnits += units;
    balances.set(fromKey, (balances.get(fromKey) ?? ZERO) - units);
    balances.set(toKey, (balances.get(toKey) ?? ZERO) + units);
  }

  const debtors: Array<{ key: string; debt: bigint }> = [];
  const creditors: Array<{ key: string; credit: bigint }> = [];

  for (const [key, bal] of balances.entries()) {
    if (bal < ZERO) debtors.push({ key, debt: -bal });
    else if (bal > ZERO) creditors.push({ key, credit: bal });
  }

  const activeCount = debtors.length + creditors.length;
  const maxTheoreticalTransfers = Math.max(0, activeCount - 1);
  const transfers: NetSettlementTransfer[] = [];
  const fixedFmt = decimals === 2 ? 2 : undefined;

  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort((a, b) =>
      b.debt !== a.debt ? (b.debt > a.debt ? 1 : -1) : a.key.localeCompare(b.key),
    );
    creditors.sort((a, b) =>
      b.credit !== a.credit
        ? b.credit > a.credit
          ? 1
          : -1
        : a.key.localeCompare(b.key),
    );

    const topDebtor = debtors[0];
    const topCreditor = creditors[0];
    const settled = topDebtor.debt < topCreditor.credit ? topDebtor.debt : topCreditor.credit;

    transfers.push({
      from: displayNames.get(topDebtor.key) ?? topDebtor.key,
      to: displayNames.get(topCreditor.key) ?? topCreditor.key,
      amountUnits: settled,
      formattedAmount: formatAtomicUnits(settled, decimals, fixedFmt),
    });

    topDebtor.debt -= settled;
    topCreditor.credit -= settled;
    if (topDebtor.debt === ZERO) debtors.shift();
    if (topCreditor.credit === ZERO) creditors.shift();
  }

  const totalNetVolumeUnits = transfers.reduce((acc, t) => acc + t.amountUnits, ZERO);

  return {
    decimals,
    participantCount: displayNames.size,
    rawEdgeCount: validEdgeCount,
    transfers,
    maxTheoreticalTransfers,
    eliminatedTransfers: Math.max(0, validEdgeCount - transfers.length),
    totalGrossVolumeUnits,
    totalNetVolumeUnits,
    formattedGrossVolume: formatAtomicUnits(totalGrossVolumeUnits, decimals, fixedFmt),
    formattedNetVolume: formatAtomicUnits(totalNetVolumeUnits, decimals, fixedFmt),
  };
}

/**
 * Module A (2.1 & 4.2): Calibrated Positive Friction Assessment (pure BigInt cents).
 * - < $100.00 USD-eq -> instant_tap (0ms)
 * - >= $100.00 USD-eq -> hold_to_confirm (1200ms) with deterministic $0.00 fee summary
 */
export function assessPositiveFrictionCeremony(params: {
  amountRaw: string | null | undefined;
  tokenSymbol: "USDC" | "WLD";
  seatsCount: number;
  /** Integer cents per 1 WLD reference (default 40n => $0.40 USD-eq) */
  wldUsdReferenceCents?: bigint;
  /** Macro ceremony threshold in integer USD cents (default 10_000n => $100.00) */
  thresholdUsdEqCents?: bigint;
}): PositiveFrictionAssessment | null {
  const thresholdUsdEqCents = params.thresholdUsdEqCents ?? BigInt(10_000);
  const wldRefCents = params.wldUsdReferenceCents ?? BigInt(40);
  const decimals = params.tokenSymbol === "WLD" ? 18 : 6;
  const units = parseNonNegativeUnits(params.amountRaw, decimals);
  if (units === null || units <= ZERO) return null;

  // Convert atomic token units -> exact floor USD-equivalent cents in BigInt:
  // USDC (10^6): 1 cent = 10_000 micro-USDC -> units / 10_000n
  // WLD  (10^18): (units * wldRefCents) / 10^18
  const amountUsdEqCents =
    params.tokenSymbol === "USDC"
      ? units / BigInt(10_000)
      : (units * wldRefCents) / BigInt("1000000000000000000");

  const formattedUsdEq = `$${formatAtomicUnits(amountUsdEqCents, 2, 2)}`;
  const cleanAmount = (params.amountRaw ?? "").trim();
  const displayTotal =
    params.tokenSymbol === "USDC"
      ? `$${formatAtomicUnits(units, 6, 2)} USDC`
      : `${cleanAmount} WLD (≈ ${formattedUsdEq} USD-eq)`;
  const seatWord =
    params.seatsCount > 1
      ? `${params.seatsCount} verified seats`
      : "1 recipient seat";

  const isMacro = amountUsdEqCents >= thresholdUsdEqCents;
  return {
    mode: isMacro ? "hold_to_confirm" : "instant_tap",
    holdDurationMs: isMacro ? 1200 : 0,
    thresholdUsdEqCents,
    amountUsdEqCents,
    formattedUsdEq,
    deterministicOutcomeLine: `Escrow locks ${displayTotal} across ${seatWord} · Protocol fee: $0.00`,
  };
}

/**
 * Part 1.3 (Kahneman & Tversky Loss-Aversion Framing, lambda ~ 2.25):
 * Neutral, system-mediated closure copy — never aggressive debt-collection shame.
 */
export function formatNeutralSettlementPrompt(params: {
  amountFormatted: string;
  tokenLabel: string;
  eventTitle?: string;
}): string {
  const cleanTitle = (params.eventTitle ?? "").trim();
  const amountPart =
    params.tokenLabel === "USDC"
      ? `$${params.amountFormatted} USDC`
      : `${params.amountFormatted} ${params.tokenLabel}`;
  return cleanTitle
    ? `Settle ${amountPart} to close ${cleanTitle}`
    : `Settle ${amountPart} to close this split`;
}

const BANNED_UI_SCIENCE_PATTERNS: Array<{ code: string; pattern: RegExp }> = [
  { code: "WEB3_JARGON_GWEI", pattern: /\bgwei\b/i },
  { code: "WEB3_JARGON_NONCE", pattern: /\bnonce\b/i },
  { code: "WEB3_JARGON_SEED_PHRASE", pattern: /\bseed\s+phrase\b/i },
  { code: "WEB3_JARGON_REVERT", pattern: /\brevert(?:ed|s)?\b/i },
  { code: "WEB3_JARGON_RAW_GAS", pattern: /\bgas\s+(?:fee|limit|price|griefing)\b/i },
  { code: "PUNITIVE_LOSS_FRAMING", pattern: /\boverdue\s+debt\b|\byou\s+owe\b/i },
  { code: "DARK_PATTERN_STREAK", pattern: /\bstreak(?:s)?\b/i },
];

/**
 * Part 4.4 (Step 2 Pre-Commit Reflection Gate):
 * Deterministic zero-LLM scan catching blockchain leaks, punitive debt framing,
 * or manipulative habit-streak copy before consumer rendering.
 */
export function scanUiCopyForScienceViolations(copy: string): string[] {
  const hits: string[] = [];
  for (const rule of BANNED_UI_SCIENCE_PATTERNS) {
    if (rule.pattern.test(copy)) {
      hits.push(rule.code);
    }
  }
  return hits;
}

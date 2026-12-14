/**
 * Canonical Scientific HCI, Behavioral Economics & Deterministic Fixed-Point Split Engine
 *
 * Implements VPGVD Specification invariants:
 * 1. Integer-only BigInt currency arithmetic (zero IEEE-754 floats for balances/shares)
 * 2. Proportional tax & tip allocation + deterministic round-robin remainder allocation
 * 3. N-1 Min-Cash-Flow debt graph simplification
 * 4. Calibrated positive friction (>= $100 USD-eq outflows -> 1.2s hold; < $100 or claims/refunds -> 1-tap)
 * 5. Kahneman-Tversky neutral closure prompts & Invisible-Chain copy scanner
 */

export const HOLD_TO_CONFIRM_MS = 1200;
export const FITTS_PRIMARY_CTA_MIN_PX = 48;
export const MACRO_THRESHOLD_USD_EQ_CENTS = BigInt(10000); // $100.00
export const WLD_USD_REFERENCE_CENTS = BigInt(40); // $0.40 conservative USD parity floor

const ZERO = BigInt(0);
const ONE = BigInt(1);

function pow10(n: number): bigint {
  return BigInt("1" + "0".repeat(n));
}

export const OUTFLOW_FUNCTIONS = new Set<string>([
  "createBill",
  "createAndFund",
  "fund",
  "fundBill",
  "fundEscrow",
  "fundSeat",
  "fundShare",
  "deposit",
  "depositEscrow",
  "contribute",
  "pay",
  "payShare",
]);

export const ZERO_FRICTION_FUNCTIONS = new Set<string>([
  "claimSettlement",
  "refundSettlement",
  "refundExpired",
  "confirmSettlement",
  "executeSettlement",
  "claim",
  "refund",
  "rescue",
  "cancelBill",
]);

export type CeremonyMode = "instant_tap" | "hold_to_confirm";

export interface FrictionAssessmentInput {
  fn?: string;
  amount?: string | number;
  amountUnits?: bigint;
  token?: string;
  decimals?: number;
  wldUsdReferenceCents?: bigint;
}

export interface FrictionAssessment {
  mode: CeremonyMode;
  requiresHold: boolean;
  holdDurationMs: number;
  isZeroFrictionVerb: boolean;
  isOutflowVerb: boolean;
  usdEquivalentCents: bigint;
  formattedUsdEquivalent: string;
  protocolFeeDisplay: "$0.00";
  ceremonySummary: string;
}

export interface ItemizedEntry {
  participantId: string;
  label?: string;
  amountUnits: bigint;
}

export interface ProportionalShareResult {
  participantId: string;
  itemsUnits: bigint;
  extraUnits: bigint;
  totalUnits: bigint;
  remainderUnitReceived: boolean;
}

export interface ProportionalSplitOutput {
  shares: ProportionalShareResult[];
  subtotalUnits: bigint;
  taxUnits: bigint;
  tipUnits: bigint;
  grandTotalUnits: bigint;
  remainderUnitsDistributed: bigint;
}

export interface DebtEdge {
  from: string;
  to: string;
  amountUnits: bigint;
}

export interface NeutralPromptInput {
  amountDisplay: string;
  tokenSymbol: string;
  eventTitle?: string;
  action?: "settle" | "reserve" | "remind";
}

function expandScientificDecimal(str: string): string {
  const match = /^([+-]?\d+(?:\.\d+)?)[eE]([+-]?\d+)$/.exec(str);
  if (!match) return str;
  const coeff = match[1];
  const exp = Number.parseInt(match[2], 10);
  if (!Number.isFinite(exp)) return str;
  const sign = coeff.startsWith("-") ? "-" : "";
  const unsigned = coeff.replace(/^[+-]/, "");
  const [whole, frac = ""] = unsigned.split(".");
  const digits = whole + frac;
  const decimalPos = whole.length + exp;
  if (decimalPos <= 0) {
    return `${sign}0.${"0".repeat(Math.abs(decimalPos))}${digits}`;
  }
  if (decimalPos >= digits.length) {
    return `${sign}${digits}${"0".repeat(decimalPos - digits.length)}`;
  }
  return `${sign}${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`;
}

export function parseNonNegativeUnits(
  raw: string | number | bigint,
  decimals = 6,
): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new RangeError(`Invalid decimals: ${decimals}`);
  }
  if (typeof raw === "bigint") {
    if (raw < ZERO) throw new RangeError("Negative amount is not allowed");
    return raw;
  }
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) {
      throw new RangeError(`Invalid numeric amount: ${raw}`);
    }
  }
  const normalized = expandScientificDecimal(
    String(raw ?? "").trim().replaceAll(",", "").replace(/^\+/, ""),
  );
  if (normalized === "") return ZERO;
  if (normalized.startsWith("-")) {
    throw new RangeError("Negative amount is not allowed");
  }
  const match = /^(\d*)(?:\.(\d*))?$/.exec(normalized);
  if (!match || (match[1] === "" && (match[2] ?? "") === "")) {
    throw new RangeError(`Invalid decimal amount: "${raw}"`);
  }
  const wholePart = match[1] === "" ? "0" : match[1];
  const fracPart = (match[2] ?? "").slice(0, decimals).padEnd(decimals, "0");
  return BigInt(wholePart) * pow10(decimals) + BigInt(fracPart || "0");
}

export function formatAtomicUnits(
  units: bigint,
  decimals = 6,
  fixedFractionDigits?: number,
): string {
  if (!Number.isInteger(decimals) || decimals < 0) {
    throw new RangeError(`Invalid decimals: ${decimals}`);
  }
  const negative = units < ZERO;
  const abs = negative ? -units : units;
  const base = pow10(decimals);
  const whole = abs / base;
  const rem = abs % base;
  const prefix = negative ? "-" : "";

  if (decimals === 0 || fixedFractionDigits === 0) {
    return `${prefix}${whole.toString()}`;
  }

  const paddedRem = rem.toString().padStart(decimals, "0");
  if (typeof fixedFractionDigits === "number") {
    const clamped = Math.max(0, Math.min(decimals, fixedFractionDigits));
    return `${prefix}${whole.toString()}.${paddedRem.slice(0, clamped).padEnd(clamped, "0")}`;
  }

  if (decimals <= 2) {
    return `${prefix}${whole.toString()}.${paddedRem}`;
  }

  const tailZeroStart = 2;
  const subCentSlice = paddedRem.slice(tailZeroStart);
  if (/^0+$/.test(subCentSlice)) {
    return `${prefix}${whole.toString()}.${paddedRem.slice(0, 2)}`;
  }
  const trimmed = paddedRem.replace(/0+$/, "");
  return `${prefix}${whole.toString()}.${trimmed.length < 2 ? trimmed.padEnd(2, "0") : trimmed}`;
}

export function computeProportionalItemizedSplit(params: {
  items: ItemizedEntry[];
  taxUnits: bigint;
  tipUnits: bigint;
  roundRobinSeed?: number;
  participantOrder?: string[];
}): ProportionalSplitOutput {
  const { items, taxUnits, tipUnits, roundRobinSeed = 0, participantOrder } = params;
  if (taxUnits < ZERO || tipUnits < ZERO) {
    throw new RangeError("Tax and tip units must be non-negative");
  }

  const totalsByParticipant = new Map<string, bigint>();
  if (participantOrder) {
    for (const id of participantOrder) {
      if (id.trim()) totalsByParticipant.set(id, ZERO);
    }
  }
  let subtotalUnits = ZERO;
  for (const item of items) {
    if (item.amountUnits < ZERO) {
      throw new RangeError(`Negative item amount for ${item.participantId}`);
    }
    const prev = totalsByParticipant.get(item.participantId) ?? ZERO;
    totalsByParticipant.set(item.participantId, prev + item.amountUnits);
    subtotalUnits += item.amountUnits;
  }

  const participants = Array.from(totalsByParticipant.entries());
  const n = participants.length;
  const extrasUnits = taxUnits + tipUnits;
  const grandTotalUnits = subtotalUnits + extrasUnits;

  if (n === 0) {
    return {
      shares: [],
      subtotalUnits: ZERO,
      taxUnits,
      tipUnits,
      grandTotalUnits: extrasUnits,
      remainderUnitsDistributed: ZERO,
    };
  }

  const normalizedSeed = ((Math.trunc(roundRobinSeed) % n) + n) % n;

  if (subtotalUnits === ZERO) {
    const base = extrasUnits / BigInt(n);
    const remCount = Number(extrasUnits % BigInt(n));
    const rotatedReceivers = new Set<number>();
    for (let k = 0; k < remCount; k++) {
      rotatedReceivers.add((normalizedSeed + k) % n);
    }
    const shares: ProportionalShareResult[] = participants.map(([participantId], idx) => {
      const gotRem = rotatedReceivers.has(idx);
      const extra = base + (gotRem ? ONE : ZERO);
      return {
        participantId,
        itemsUnits: ZERO,
        extraUnits: extra,
        totalUnits: extra,
        remainderUnitReceived: gotRem,
      };
    });
    return {
      shares,
      subtotalUnits,
      taxUnits,
      tipUnits,
      grandTotalUnits,
      remainderUnitsDistributed: BigInt(remCount),
    };
  }

  const baseExtras: bigint[] = [];
  const modRemainders: bigint[] = [];
  let sumBaseExtras = ZERO;

  for (let i = 0; i < n; i++) {
    const itemsUnits = participants[i][1];
    const scaled = extrasUnits * itemsUnits;
    const baseExtra = scaled / subtotalUnits;
    const modRem = scaled % subtotalUnits;
    baseExtras.push(baseExtra);
    modRemainders.push(modRem);
    sumBaseExtras += baseExtra;
  }

  const leftover = extrasUnits - sumBaseExtras;
  const remCount = Number(leftover);

  const rankedIndices = Array.from({ length: n }, (_, idx) => idx).sort((a, b) => {
    if (modRemainders[a] !== modRemainders[b]) {
      return modRemainders[b] > modRemainders[a] ? 1 : -1;
    }
    const rotA = (a - normalizedSeed + n) % n;
    const rotB = (b - normalizedSeed + n) % n;
    return rotA - rotB;
  });

  const remReceivers = new Set<number>(rankedIndices.slice(0, remCount));

  const shares: ProportionalShareResult[] = participants.map(([participantId, itemsUnits], idx) => {
    const gotRem = remReceivers.has(idx);
    const extraUnits = baseExtras[idx] + (gotRem ? ONE : ZERO);
    return {
      participantId,
      itemsUnits,
      extraUnits,
      totalUnits: itemsUnits + extraUnits,
      remainderUnitReceived: gotRem,
    };
  });

  return {
    shares,
    subtotalUnits,
    taxUnits,
    tipUnits,
    grandTotalUnits,
    remainderUnitsDistributed: leftover,
  };
}

export function simplifyDebtGraphMinCashFlow(edges: DebtEdge[]): DebtEdge[] {
  const net = new Map<string, bigint>();
  for (const edge of edges) {
    if (edge.amountUnits < ZERO) {
      throw new RangeError(`Negative debt edge between ${edge.from} and ${edge.to}`);
    }
    if (edge.amountUnits === ZERO || edge.from === edge.to) continue;
    net.set(edge.from, (net.get(edge.from) ?? ZERO) - edge.amountUnits);
    net.set(edge.to, (net.get(edge.to) ?? ZERO) + edge.amountUnits);
  }

  const debtors: Array<{ id: string; amount: bigint }> = [];
  const creditors: Array<{ id: string; amount: bigint }> = [];
  for (const [id, balance] of net.entries()) {
    if (balance < ZERO) debtors.push({ id, amount: -balance });
    else if (balance > ZERO) creditors.push({ id, amount: balance });
  }

  const compareNodes = (a: { id: string; amount: bigint }, b: { id: string; amount: bigint }) => {
    if (a.amount !== b.amount) return b.amount > a.amount ? 1 : -1;
    return a.id.localeCompare(b.id);
  };

  const simplified: DebtEdge[] = [];
  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort(compareNodes);
    creditors.sort(compareNodes);
    const debtor = debtors[0];
    const creditor = creditors[0];
    const transfer = debtor.amount < creditor.amount ? debtor.amount : creditor.amount;
    if (transfer > ZERO) {
      simplified.push({
        from: debtor.id,
        to: creditor.id,
        amountUnits: transfer,
      });
    }
    debtor.amount -= transfer;
    creditor.amount -= transfer;
    if (debtor.amount === ZERO) debtors.shift();
    if (creditor.amount === ZERO) creditors.shift();
  }

  return simplified;
}

export function assessPositiveFrictionCeremony(
  input: FrictionAssessmentInput,
): FrictionAssessment {
  const fn = (input.fn ?? "createBill").trim();
  const tokenUpper = (input.token ?? "USDC").toUpperCase();
  const decimals = input.decimals ?? (tokenUpper === "WLD" ? 18 : 6);
  const wldRef = input.wldUsdReferenceCents ?? WLD_USD_REFERENCE_CENTS;

  const isZeroFrictionVerb = ZERO_FRICTION_FUNCTIONS.has(fn);
  const isOutflowVerb = !isZeroFrictionVerb && OUTFLOW_FUNCTIONS.has(fn);

  let units = ZERO;
  if (typeof input.amountUnits === "bigint") {
    units = input.amountUnits >= ZERO ? input.amountUnits : ZERO;
  } else if (input.amount !== undefined && String(input.amount).trim() !== "") {
    try {
      units = parseNonNegativeUnits(input.amount, decimals);
    } catch {
      units = ZERO;
    }
  }

  let usdEquivalentCents = ZERO;
  if (tokenUpper === "WLD") {
    const oneWld = pow10(decimals);
    usdEquivalentCents = (units * wldRef) / oneWld;
  } else {
    const centDivisor = decimals >= 2 ? pow10(decimals - 2) : ONE;
    usdEquivalentCents = units / centDivisor;
  }

  const requiresHold =
    !isZeroFrictionVerb &&
    isOutflowVerb &&
    usdEquivalentCents >= MACRO_THRESHOLD_USD_EQ_CENTS;

  const formattedUsdEquivalent = `$${formatAtomicUnits(usdEquivalentCents, 2, 2)}`;
  const mode: CeremonyMode = requiresHold ? "hold_to_confirm" : "instant_tap";
  const holdDurationMs = requiresHold ? HOLD_TO_CONFIRM_MS : 0;

  const ceremonySummary = requiresHold
    ? `Positive friction (${formattedUsdEquivalent}) · Hold 1.2s to confirm · Fee: $0.00`
    : "Instant confirm · Fee: $0.00";

  return {
    mode,
    requiresHold,
    holdDurationMs,
    isZeroFrictionVerb,
    isOutflowVerb,
    usdEquivalentCents,
    formattedUsdEquivalent,
    protocolFeeDisplay: "$0.00",
    ceremonySummary,
  };
}

export function formatNeutralSettlementPrompt(input: NeutralPromptInput): string {
  const amount = input.amountDisplay.trim();
  const token = input.tokenSymbol.trim().toUpperCase();
  const title = (input.eventTitle ?? "this split").trim() || "this split";
  if (input.action === "reserve") {
    return `Reserve ${amount} ${token} for ${title} · $0.00 fee`;
  }
  if (input.action === "remind") {
    return `TandaBill gentle note: ${amount} ${token} settles ${title} cleanly.`;
  }
  return `Settle ${amount} ${token} to close ${title} · $0.00 fee`;
}

const WEB3_LEAK_RULES: Array<[string, RegExp]> = [
  ["web3-leak:gas", /\bgas(?:\s+fee|\s+limit|\s+price)?\b/i],
  ["web3-leak:gwei", /\bgwei\b/i],
  ["web3-leak:nonce", /\bnonce\b/i],
  ["web3-leak:seed-phrase", /\bseed\s+phrase\b/i],
  ["web3-leak:rpc", /\brpc\b/i],
  ["web3-leak:smart-contract", /\bsmart\s+contract\b/i],
  ["web3-leak:revert", /\brevert(?:ed)?\b/i],
  ["web3-leak:raw-hex", /\b0x[a-fA-F0-9]{8,}\b/],
];

const SHAME_OR_DARK_PATTERN_RULES: Array<[string, RegExp]> = [
  ["shame-framing:overdue-debt", /\boverdue\s+debt\b/i],
  ["shame-framing:defaulted-debt", /\b(?:you\s+owe\s+now|defaulter|delinquent\s+payer)\b/i],
  ["dark-pattern:streak-pressure", /(?<!\bzero\s)(?<!\bno\s)\bstreak(?:s)?\b/i],
];

export function scanUiCopyForScienceViolations(text: string): string[] {
  const violations: string[] = [];
  for (const [code, regex] of [...WEB3_LEAK_RULES, ...SHAME_OR_DARK_PATTERN_RULES]) {
    if (regex.test(text)) violations.push(code);
  }
  return violations;
}

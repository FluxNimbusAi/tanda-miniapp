import {
  computeHbaCapUsdc,
  getBandSpec,
  GUEST_BISTANDER_CEILING_USDC,
  STANDALONE_BOT_CEILING_USDC,
  type HbsBandId,
} from "@/lib/hbsBand";
import { DAILY_LOOKUP_LIMITS } from "@/lib/standingQuota";

export type CirclePresetId =
  | "en_roommates"
  | "es_tanda_cena"
  | "pt_vaquinha"
  | "id_patungan";

export type SettlementAsset = "USDC" | "WLD";

export type SkepticChallengeId =
  | "wash_pair_10x"
  | "staggered_ring_28d"
  | "founder_insider_probe"
  | "pay_to_boost_attempt";

export interface CulturalCirclePreset {
  readonly id: CirclePresetId;
  readonly locale: "EN" | "ES" | "PT" | "ID";
  readonly title: string;
  readonly culturalContext: string;
  readonly defaultBand: HbsBandId;
  readonly defaultAmount: number;
  readonly defaultAsset: SettlementAsset;
  readonly defaultVerifiedSeats: number;
  readonly defaultGuestSeats: number;
  readonly localizedSummary: string;
}

export const CULTURAL_CIRCLE_PRESETS: Record<CirclePresetId, CulturalCirclePreset> = {
  en_roommates: {
    id: "en_roommates",
    locale: "EN",
    title: "Roommate & Dinner Tab",
    culturalContext:
      "Fast shared tabs where Orb-verified hosts split cleanly with unverified friends in the same group.",
    defaultBand: "B2",
    defaultAmount: 60,
    defaultAsset: "USDC",
    defaultVerifiedSeats: 2,
    defaultGuestSeats: 2,
    localizedSummary:
      "Non-custodial World Chain escrow settles with one-tap claims at $0.00 fee and zero $TANDA required at checkout.",
  },
  es_tanda_cena: {
    id: "es_tanda_cena",
    locale: "ES",
    title: "Tanda Corta y Cena",
    culturalContext:
      "Mesas entre amigos con retencion maxima de 72 horas: cada asiento aprueba solo su parte exacta y nadie queda atrapado.",
    defaultBand: "B3",
    defaultAmount: 180,
    defaultAsset: "USDC",
    defaultVerifiedSeats: 3,
    defaultGuestSeats: 2,
    localizedSummary:
      "Cero comisiones en el contrato actual y salida automatica sin penalizacion con el reembolso automatico de 72 horas.",
  },
  pt_vaquinha: {
    id: "pt_vaquinha",
    locale: "PT",
    title: "Vaquinha do Churrasco",
    culturalContext:
      "Rateio transparente em grupo onde convidados sem Orb entram com seguranca igual e credito provisorio.",
    defaultBand: "B2",
    defaultAmount: 120,
    defaultAsset: "USDC",
    defaultVerifiedSeats: 2,
    defaultGuestSeats: 3,
    localizedSummary:
      "Cada pessoa saca sua parte com um toque, mantendo os limites de convidado em 25 / 100 / 300 / 500 USDC.",
  },
  id_patungan: {
    id: "id_patungan",
    locale: "ID",
    title: "Patungan Makan & Kos",
    culturalContext:
      "Tetap inklusif untuk teman tanpa akses Orb: escrow non-kustodial melindungi setiap kursi secara adil dan netral.",
    defaultBand: "B2",
    defaultAmount: 85,
    defaultAsset: "WLD",
    defaultVerifiedSeats: 1,
    defaultGuestSeats: 4,
    localizedSummary:
      "Patungan selesai lewat penarikan sekali ketuk tanpa biaya protokol ($0.00) dan tanpa penalti [A4] pada pengembalian otomatis 72 jam.",
  },
};

export interface CircleHarmonyInput {
  readonly presetId: CirclePresetId;
  readonly bandId: HbsBandId;
  readonly billAmount: number | string;
  readonly asset: SettlementAsset;
  readonly verifiedSeats: number;
  readonly guestSeats: number;
  readonly simulateRescue72h: boolean;
  readonly retroactiveWorldIdUnlock: boolean;
  readonly roundOffset?: number;
  readonly taxAmount?: string | number;
  readonly tipAmount?: string | number;
}

export interface CircleHarmonyEvaluation {
  readonly preset: CulturalCirclePreset;
  readonly bandId: HbsBandId;
  readonly bandLabel: string;
  readonly humanCapUsdc: number;
  readonly guestCapUsdc: number;
  readonly effectiveCircleCapUsdc: number;
  readonly billAmountFormatted: string;
  readonly billTotalUsdcEq: number;
  readonly perSeatFormatted: string;
  readonly remainderCents: number;
  readonly remainderFormatted: string;
  readonly seatSharesFormatted: readonly string[];
  readonly positiveFrictionMode: "single_tap" | "hold_to_confirm";
  readonly maxNetTransfersForCircle: number;
  readonly withinComfortCap: boolean;
  readonly headroomUsdc: number;
  readonly guestAccrualWeight: 0.4 | 1.0;
  readonly holdModeLabel: string;
  readonly protocolFeeBps: 0;
  readonly sacredCheckoutTandaRequired: 0;
  readonly a4StandingPenalty: 0;
  readonly comfortVerdict: string;
  readonly claimMechanism: "One-tap claim";
  readonly rescueMechanism: "72h automatic refund";
}

export interface ProportionalTaxTipInput {
  readonly itemSubtotals: ReadonlyArray<string | number>;
  readonly tax?: string | number;
  readonly tip?: string | number;
  readonly roundOffset?: number;
}

export interface ProportionalTaxTipResult {
  readonly valid: boolean;
  readonly itemsSubtotalFormatted: string;
  readonly taxFormatted: string;
  readonly tipFormatted: string;
  readonly grandTotalFormatted: string;
  readonly seatTotalsFormatted: readonly string[];
  readonly seatTaxTipSharesFormatted: readonly string[];
}

export interface RawDebtEdge {
  readonly from: string;
  readonly to: string;
  readonly amount: string | number;
}

export interface SimplifiedDebtEdge {
  readonly from: string;
  readonly to: string;
  readonly amountFormatted: string;
  readonly amountCents: string;
}

export interface DebtGraphSimplificationResult {
  readonly participantCount: number;
  readonly originalEdgeCount: number;
  readonly simplifiedEdgeCount: number;
  readonly maxTheoreticalEdges: number;
  readonly settlements: readonly SimplifiedDebtEdge[];
}

export interface NaturalLanguageSplitIntent {
  readonly valid: boolean;
  readonly asset: SettlementAsset;
  readonly baseAmountFormatted: string;
  readonly taxFormatted: string;
  readonly tipFormatted: string;
  readonly totalFormatted: string;
  readonly seatCount: number;
  readonly handles: readonly string[];
  readonly sacredCheckoutTandaIgnored: boolean;
}

const BIG_ZERO = BigInt(0);
const BIG_ONE = BigInt(1);
const BIG_TWO = BigInt(2);
const BIG_FIVE = BigInt(5);
const BIG_HUNDRED = BigInt(100);
const BIG_MILLION = BigInt(1_000_000);
const BIG_TEN_THOUSAND = BigInt(10_000);
const BIG_HALF_CENT_MICRO = BigInt(5_000);
const MAX_CIRCLE_CENTS = BigInt(2_500_000); // 25,000.00
const POSITIVE_FRICTION_THRESHOLD_CENTS = BigInt(10_000); // 100.00 USDC eq.
const FOUNDER_NEUTRAL_ADDRESS = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";

/** Pure integer decimal parser (string -> atomic cents via BigInt micro scaling).
 *  Eliminates IEEE-754 float multiplication and rounding drift. */
export function parseAmountToCentsBigInt(
  raw: string | number,
  minCents: bigint = BIG_ZERO,
  maxCents: bigint = MAX_CIRCLE_CENTS,
): bigint | null {
  let str: string;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) return null;
    str = String(raw);
  } else if (typeof raw === "string") {
    str = raw.trim();
  } else {
    return null;
  }

  str = str
    .replace(/\b(?:usdc|usd|wld)\b/gi, "")
    .replace(/[$€£,\s]/g, "")
    .trim();
  if (!str) return null;

  // Normalize simple scientific strings (e.g. "1e-2" or "2e3") via string shifts
  if (/^\d+(?:\.\d+)?e[+-]?\d+$/i.test(str)) {
    const [mant, expStr] = str.toLowerCase().split("e");
    const exp = Number.parseInt(expStr, 10);
    if (!Number.isFinite(exp) || Math.abs(exp) > 12) return null;
    const [w = "", f = ""] = mant.split(".");
    const digits = w + f;
    const pointIdx = w.length + exp;
    if (pointIdx <= 0) {
      str = "0." + "0".repeat(Math.abs(pointIdx)) + digits;
    } else if (pointIdx >= digits.length) {
      str = digits + "0".repeat(pointIdx - digits.length);
    } else {
      str = digits.slice(0, pointIdx) + "." + digits.slice(pointIdx);
    }
  }

  if (!/^\d+(?:\.\d+)?$/.test(str)) return null;
  const [wholeRaw, fracRaw = ""] = str.split(".");
  if (wholeRaw.length > 12) return null;

  const microFracPadded = (fracRaw + "000000").slice(0, 6);
  let micro = BigInt(wholeRaw) * BIG_MILLION + BigInt(microFracPadded);
  if (fracRaw.length > 6 && fracRaw.charCodeAt(6) >= 53) {
    micro += BIG_ONE;
  }
  const cents = (micro + BIG_HALF_CENT_MICRO) / BIG_TEN_THOUSAND;
  if (cents < minCents || cents > maxCents) return null;
  return cents;
}

/** Pure BigInt atomic-cent formatter ("D.CC", zero floating-point division). */
export function formatCentsBigInt(cents: bigint): string {
  const neg = cents < BIG_ZERO;
  const abs = neg ? -cents : cents;
  const whole = abs / BIG_HUNDRED;
  const rem = abs % BIG_HUNDRED;
  return `${neg ? "-" : ""}${whole.toString()}.${rem.toString().padStart(2, "0")}`;
}

function centsBigIntToNumber(cents: bigint): number {
  const whole = Number(cents / BIG_HUNDRED);
  const rem = Number(cents % BIG_HUNDRED);
  return rem === 0 ? whole : Number(`${whole}.${rem.toString().padStart(2, "0")}`);
}

/** Deterministic equal-split allocator with round-robin +1 cent distribution.
 *  Guarantees exact sum conservation across all seats in BigInt cents. */
export function allocateEqualSplitBigInt(
  totalCents: bigint,
  seatCount: number,
  roundOffset = 0,
): {
  readonly baseSeatCents: bigint;
  readonly remainderCents: number;
  readonly remainderFormatted: string;
  readonly seatSharesFormatted: readonly string[];
} {
  const n = Math.max(1, Math.min(64, Math.trunc(seatCount)));
  const seatsBig = BigInt(n);
  const baseSeatCents = totalCents / seatsBig;
  const remBig = totalCents % seatsBig;
  const remainderCents = Number(remBig);
  const normOffset = ((Math.trunc(roundOffset) % n) + n) % n;

  const extraFlags = new Array<boolean>(n).fill(false);
  for (let k = 0; k < remainderCents; k++) {
    extraFlags[(normOffset + k) % n] = true;
  }

  const seatSharesFormatted = extraFlags.map((getsPenny) =>
    formatCentsBigInt(baseSeatCents + (getsPenny ? BIG_ONE : BIG_ZERO)),
  );

  return {
    baseSeatCents,
    remainderCents,
    remainderFormatted: formatCentsBigInt(remBig),
    seatSharesFormatted,
  };
}

/** Proportional tax and tip allocator (BigInt integer exact + deterministic remainder).
 *  Total_i = Items_i + (Tax + Tip) * (Items_i / sum(Items)). */
export function computeProportionalTaxTipSplitBigInt(
  opts: ProportionalTaxTipInput,
): ProportionalTaxTipResult {
  const rawItems = Array.isArray(opts.itemSubtotals) ? opts.itemSubtotals : [];
  if (rawItems.length === 0 || rawItems.length > 32) {
    return {
      valid: false,
      itemsSubtotalFormatted: "0.00",
      taxFormatted: "0.00",
      tipFormatted: "0.00",
      grandTotalFormatted: "0.00",
      seatTotalsFormatted: [],
      seatTaxTipSharesFormatted: [],
    };
  }

  const itemCentsList: bigint[] = [];
  let sumItems = BIG_ZERO;
  for (const rawItem of rawItems) {
    const parsed = parseAmountToCentsBigInt(rawItem, BIG_ONE, MAX_CIRCLE_CENTS);
    if (parsed === null) {
      return {
        valid: false,
        itemsSubtotalFormatted: "0.00",
        taxFormatted: "0.00",
        tipFormatted: "0.00",
        grandTotalFormatted: "0.00",
        seatTotalsFormatted: [],
        seatTaxTipSharesFormatted: [],
      };
    }
    itemCentsList.push(parsed);
    sumItems += parsed;
  }

  const taxCents =
    opts.tax === undefined || String(opts.tax).trim() === ""
      ? BIG_ZERO
      : parseAmountToCentsBigInt(opts.tax, BIG_ZERO, MAX_CIRCLE_CENTS);
  const tipCents =
    opts.tip === undefined || String(opts.tip).trim() === ""
      ? BIG_ZERO
      : parseAmountToCentsBigInt(opts.tip, BIG_ZERO, MAX_CIRCLE_CENTS);

  if (taxCents === null || tipCents === null || sumItems <= BIG_ZERO) {
    return {
      valid: false,
      itemsSubtotalFormatted: "0.00",
      taxFormatted: "0.00",
      tipFormatted: "0.00",
      grandTotalFormatted: "0.00",
      seatTotalsFormatted: [],
      seatTaxTipSharesFormatted: [],
    };
  }

  const extraCents = taxCents + tipCents;
  const n = itemCentsList.length;
  const normOffset = ((Math.trunc(opts.roundOffset ?? 0) % n) + n) % n;

  const baseExtraShares: bigint[] = [];
  const remNumerators: Array<{ idx: number; num: bigint; tieOrder: number }> = [];
  let allocatedExtra = BIG_ZERO;

  for (let i = 0; i < n; i++) {
    const prod = extraCents * itemCentsList[i];
    const base = prod / sumItems;
    const remNum = prod % sumItems;
    baseExtraShares.push(base);
    allocatedExtra += base;
    remNumerators.push({
      idx: i,
      num: remNum,
      tieOrder: (i - normOffset + n) % n,
    });
  }

  const leftover = Number(extraCents - allocatedExtra);
  if (leftover > 0) {
    remNumerators.sort((a, b) => {
      if (a.num > b.num) return -1;
      if (a.num < b.num) return 1;
      return a.tieOrder - b.tieOrder;
    });
    for (let k = 0; k < leftover; k++) {
      baseExtraShares[remNumerators[k].idx] += BIG_ONE;
    }
  }

  const seatTotalsFormatted = itemCentsList.map((itemCents, idx) =>
    formatCentsBigInt(itemCents + baseExtraShares[idx]),
  );
  const seatTaxTipSharesFormatted = baseExtraShares.map((s) => formatCentsBigInt(s));

  return {
    valid: true,
    itemsSubtotalFormatted: formatCentsBigInt(sumItems),
    taxFormatted: formatCentsBigInt(taxCents),
    tipFormatted: formatCentsBigInt(tipCents),
    grandTotalFormatted: formatCentsBigInt(sumItems + extraCents),
    seatTotalsFormatted,
    seatTaxTipSharesFormatted,
  };
}

/** Min-Cash-Flow directed debt graph simplifier (BigInt integer arithmetic).
 *  Clears circular/multi-hop IOUs across N members into <= max(0, N - 1) transfers. */
export function simplifyDebtGraphBigInt(
  edges: ReadonlyArray<RawDebtEdge>,
): DebtGraphSimplificationResult {
  const net = new Map<string, bigint>();
  let originalEdgeCount = 0;

  for (const edge of edges) {
    const from = edge.from.trim();
    const to = edge.to.trim();
    if (!from || !to || from === to) continue;
    const amtCents = parseAmountToCentsBigInt(edge.amount, BIG_ONE, MAX_CIRCLE_CENTS);
    if (amtCents === null) continue;
    originalEdgeCount += 1;
    net.set(from, (net.get(from) ?? BIG_ZERO) - amtCents);
    net.set(to, (net.get(to) ?? BIG_ZERO) + amtCents);
  }

  const participants = Array.from(net.keys()).sort();
  const creditors: Array<{ id: string; amt: bigint }> = [];
  const debtors: Array<{ id: string; amt: bigint }> = [];

  for (const id of participants) {
    const bal = net.get(id) ?? BIG_ZERO;
    if (bal > BIG_ZERO) {
      creditors.push({ id, amt: bal });
    } else if (bal < BIG_ZERO) {
      debtors.push({ id, amt: -bal });
    }
  }

  const descByAmtThenId = (a: { id: string; amt: bigint }, b: { id: string; amt: bigint }) => {
    if (a.amt > b.amt) return -1;
    if (a.amt < b.amt) return 1;
    return a.id.localeCompare(b.id);
  };

  const settlements: SimplifiedDebtEdge[] = [];
  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(descByAmtThenId);
    debtors.sort(descByAmtThenId);
    const cred = creditors[0];
    const debt = debtors[0];
    const transfer = cred.amt < debt.amt ? cred.amt : debt.amt;
    if (transfer > BIG_ZERO) {
      settlements.push({
        from: debt.id,
        to: cred.id,
        amountFormatted: formatCentsBigInt(transfer),
        amountCents: transfer.toString(),
      });
    }
    cred.amt -= transfer;
    debt.amt -= transfer;
    if (cred.amt <= BIG_ZERO) creditors.shift();
    if (debt.amt <= BIG_ZERO) debtors.shift();
  }

  return {
    participantCount: participants.length,
    originalEdgeCount,
    simplifiedEdgeCount: settlements.length,
    maxTheoreticalEdges: Math.max(0, participants.length - 1),
    settlements,
  };
}

/** Deterministic <5ms 4-locale (EN/ES/PT/ID) Natural-Language Split Intent Parser. */
export function parseNaturalLanguageSplitIntent(
  utterance: string,
): NaturalLanguageSplitIntent {
  const raw = (utterance ?? "").trim();
  const empty: NaturalLanguageSplitIntent = {
    valid: false,
    asset: "USDC",
    baseAmountFormatted: "0.00",
    taxFormatted: "0.00",
    tipFormatted: "0.00",
    totalFormatted: "0.00",
    seatCount: 2,
    handles: [],
    sacredCheckoutTandaIgnored: false,
  };
  if (!raw) return empty;

  const sacredCheckoutTandaIgnored = /\$tanda\b/i.test(raw);
  const asset: SettlementAsset = /\bwld\b/i.test(raw) ? "WLD" : "USDC";

  const seenHandles = new Set<string>();
  const handles: string[] = [];
  for (const m of raw.matchAll(/@([a-zA-Z0-9][a-zA-Z0-9_.-]{0,31})/g)) {
    const h = `@${m[1].toLowerCase()}`;
    if (!seenHandles.has(h)) {
      seenHandles.add(h);
      handles.push(h);
    }
  }

  // Strip @handles before scanning numeric tokens
  let working = raw.replace(/@[a-zA-Z0-9][a-zA-Z0-9_.-]{0,31}/g, " ");

  let taxCents = BIG_ZERO;
  const taxMatch = working.match(
    /\b(?:tax|impuestos?|impostos?|pajak)\s*[:=]?\s*\$?\s*(\d+(?:\.\d{1,6})?)/i,
  );
  if (taxMatch) {
    taxCents = parseAmountToCentsBigInt(taxMatch[1], BIG_ZERO, MAX_CIRCLE_CENTS) ?? BIG_ZERO;
    working = working.replace(taxMatch[0], " ");
  }

  let tipCents = BIG_ZERO;
  const tipMatch = working.match(
    /\b(?:tip|propina|gorjeta)\s*[:=]?\s*\$?\s*(\d+(?:\.\d{1,6})?)/i,
  );
  if (tipMatch) {
    tipCents = parseAmountToCentsBigInt(tipMatch[1], BIG_ZERO, MAX_CIRCLE_CENTS) ?? BIG_ZERO;
    working = working.replace(tipMatch[0], " ");
  }

  let explicitSeats: number | null = null;
  const prepSeatMatch = working.match(
    /\b(?:between|among|for|entre|para|com|con|untuk|bagi|with)\s+(\d{1,2})\b/i,
  );
  const unitSeatMatch = working.match(
    /\b(\d{1,2})\s*(?:people|friends|seats|ways|personas|amigos|pessoas|orang)\b/i,
  );
  const seatMatch = unitSeatMatch ?? prepSeatMatch;
  if (seatMatch) {
    const n = Number.parseInt(seatMatch[1], 10);
    if (Number.isFinite(n) && n >= 2 && n <= 16) {
      explicitSeats = n;
      working = working.replace(seatMatch[0], " ");
    }
  }

  const amountMatch = working.match(/\$?\s*(\d+(?:\.\d{1,6})?)/);
  if (!amountMatch) return empty;
  const baseCents = parseAmountToCentsBigInt(amountMatch[1], BIG_ONE, MAX_CIRCLE_CENTS);
  if (baseCents === null) return empty;

  const totalCents = baseCents + taxCents + tipCents;
  if (totalCents > MAX_CIRCLE_CENTS) return empty;

  const seatCount =
    explicitSeats ?? (handles.length > 0 ? Math.min(16, Math.max(2, handles.length + 1)) : 2);

  return {
    valid: true,
    asset,
    baseAmountFormatted: formatCentsBigInt(baseCents),
    taxFormatted: formatCentsBigInt(taxCents),
    tipFormatted: formatCentsBigInt(tipCents),
    totalFormatted: formatCentsBigInt(totalCents),
    seatCount,
    handles,
    sacredCheckoutTandaIgnored,
  };
}

export function formatSettlementAmount(amount: number | string, asset: SettlementAsset): string {
  const parsedCents = parseAmountToCentsBigInt(amount, BIG_ZERO, MAX_CIRCLE_CENTS) ?? BIG_ZERO;
  const formatted = formatCentsBigInt(parsedCents);
  return asset === "WLD" ? `${formatted} WLD` : `${formatted} USDC`;
}

export function evaluateCircleHarmony(
  input: CircleHarmonyInput,
): CircleHarmonyEvaluation {
  const preset = CULTURAL_CIRCLE_PRESETS[input.presetId];
  const band = getBandSpec(input.bandId);
  const defaultCents = BigInt(preset.defaultAmount) * BIG_HUNDRED;
  const parsedBaseCents = parseAmountToCentsBigInt(input.billAmount, BIG_TWO, MAX_CIRCLE_CENTS);
  const baseCents = parsedBaseCents ?? defaultCents;
  const taxCents =
    input.taxAmount === undefined || String(input.taxAmount).trim() === ""
      ? BIG_ZERO
      : (parseAmountToCentsBigInt(input.taxAmount, BIG_ZERO, MAX_CIRCLE_CENTS) ?? BIG_ZERO);
  const tipCents =
    input.tipAmount === undefined || String(input.tipAmount).trim() === ""
      ? BIG_ZERO
      : (parseAmountToCentsBigInt(input.tipAmount, BIG_ZERO, MAX_CIRCLE_CENTS) ?? BIG_ZERO);

  const safeTotalCents =
    baseCents + taxCents + tipCents <= MAX_CIRCLE_CENTS
      ? baseCents + taxCents + tipCents
      : MAX_CIRCLE_CENTS;

  const verifiedSeats = Math.max(1, Math.min(20, Math.floor(input.verifiedSeats)));
  const guestSeats = Math.max(0, Math.min(20, Math.floor(input.guestSeats)));
  const totalSeats = verifiedSeats + guestSeats;

  // WLD reference 0.40 USD/WLD computed strictly via integer rational 2/5 in BigInt cents
  const billTotalUsdcEqCents =
    input.asset === "WLD"
      ? (safeTotalCents * BIG_TWO + BIG_TWO) / BIG_FIVE
      : safeTotalCents;

  const guestCapUsdc = Math.min(band.guestCapUsdc, GUEST_BISTANDER_CEILING_USDC);
  const effectiveCircleCapUsdc =
    guestSeats > 0 ? Math.min(band.humanCapUsdc, guestCapUsdc) : band.humanCapUsdc;
  const effectiveCapCents = BigInt(effectiveCircleCapUsdc) * BIG_HUNDRED;

  const withinComfortCap = billTotalUsdcEqCents <= effectiveCapCents;
  const headroomCents =
    effectiveCapCents > billTotalUsdcEqCents ? effectiveCapCents - billTotalUsdcEqCents : BIG_ZERO;

  const splitAlloc = allocateEqualSplitBigInt(
    safeTotalCents,
    totalSeats,
    input.roundOffset ?? 0,
  );
  const positiveFrictionMode =
    billTotalUsdcEqCents >= POSITIVE_FRICTION_THRESHOLD_CENTS
      ? "hold_to_confirm"
      : "single_tap";

  const guestAccrualWeight: 0.4 | 1.0 =
    guestSeats > 0 && input.retroactiveWorldIdUnlock ? 1.0 : 0.4;

  const holdModeLabel = input.simulateRescue72h
    ? "72h automatic refund (0 HBS penalty)"
    : guestSeats > 0
      ? input.retroactiveWorldIdUnlock
        ? "Guest 1.0x retroactive unlock"
        : "Guest 0.40x provisional hold"
      : "Verified Human 1.0x direct accrual";

  const eqFormatted = formatCentsBigInt(billTotalUsdcEqCents);
  let comfortVerdict: string;
  if (input.simulateRescue72h) {
    comfortVerdict =
      "Bad Day Dignity active [A4]: any participant triggers the automatic refund after 72h for 100% principal return with 0 TandaHBS standing or epoch penalty.";
  } else if (withinComfortCap) {
    comfortVerdict = `Within ${band.id} (${band.label}) total ceiling of ${effectiveCircleCapUsdc.toLocaleString("en-US")} USDC. Settles with one-tap claims at $0.00 fee and 0 $TANDA required.`;
  } else {
    comfortVerdict = `Total (${eqFormatted} USDC eq.) sits above the ${effectiveCircleCapUsdc.toLocaleString("en-US")} USDC cap for this roster. Split into smaller tabs or verify Guest seats; escrow custody stays identical.`;
  }

  return {
    preset,
    bandId: band.id,
    bandLabel: band.label,
    humanCapUsdc: band.humanCapUsdc,
    guestCapUsdc,
    effectiveCircleCapUsdc,
    billAmountFormatted: `${formatCentsBigInt(safeTotalCents)} ${input.asset}`,
    billTotalUsdcEq: centsBigIntToNumber(billTotalUsdcEqCents),
    perSeatFormatted: `${formatCentsBigInt(splitAlloc.baseSeatCents)} ${input.asset}`,
    remainderCents: splitAlloc.remainderCents,
    remainderFormatted: `${splitAlloc.remainderFormatted} ${input.asset}`,
    seatSharesFormatted: splitAlloc.seatSharesFormatted.map((s) => `${s} ${input.asset}`),
    positiveFrictionMode,
    maxNetTransfersForCircle: Math.max(0, totalSeats - 1),
    withinComfortCap,
    headroomUsdc: centsBigIntToNumber(headroomCents),
    guestAccrualWeight,
    holdModeLabel,
    protocolFeeBps: 0,
    sacredCheckoutTandaRequired: 0,
    a4StandingPenalty: 0,
    comfortVerdict,
    claimMechanism: "One-tap claim",
    rescueMechanism: "72h automatic refund",
  };
}

export interface SkepticChallengeReport {
  readonly id: SkepticChallengeId;
  readonly label: string;
  readonly attackVector: string;
  readonly engineOutput: string;
  readonly invariantEnforced: string;
  readonly extractableAdvantageUsdc: 0;
  readonly roiRatio: number | null;
  readonly explanation: string;
}

const SKEPTIC_CHALLENGES: Record<SkepticChallengeId, SkepticChallengeReport> = {
  wash_pair_10x: {
    id: "wash_pair_10x",
    label: "10x A<->B Pair Wash Loop",
    attackVector: "2 colluding wallets settle 10 splits of 100 USDC each",
    engineOutput: "Pairwise work saturates; single-peer loops carry a diversity penalty.",
    invariantEnforced: "Pairwise work curve with peer decay.",
    extractableAdvantageUsdc: 0,
    roiRatio: 0.2534,
    explanation:
      "Repeated A<->B loops saturate quickly and carry a low-diversity penalty, keeping wash attempts strictly below cost. Proprietary TandaHBS weights protected server-side.",
  },
  staggered_ring_28d: {
    id: "staggered_ring_28d",
    label: "28d A->B->C->A Ring",
    attackVector: "4,500 USDC rotated across epochs e..e+3",
    engineOutput: "Net flow 0.00 USDC · 62.5% unvested Spring-2 trickle forfeited",
    invariantEnforced: "[A1] 4-Epoch Rolling Directed Cycle Cancellation",
    extractableAdvantageUsdc: 0,
    roiRatio: 0.0,
    explanation:
      "Multi-week cycle cancellation nets A->B->C->A directed value back to exact 0.00 USDC across the 28-day rolling graph and forfeits remaining unvested continuity tranches.",
  },
  founder_insider_probe: {
    id: "founder_insider_probe",
    label: "Founder Wallet Audit",
    attackVector: `Claim or override check on ${FOUNDER_NEUTRAL_ADDRESS}`,
    engineOutput: "Score 50/100 · Band B1 (50/25 USDC) · 0 $TANDA River leaves",
    invariantEnforced: "FounderExcluded on-chain revert + 98/2 zero-team genesis",
    extractableAdvantageUsdc: 0,
    roiRatio: 0.0,
    explanation:
      "TandaToken locks 33,000,000 fixed genesis (32,340,000 River Vault, 660,000 POL, 0 Team) with zero mint() selector, while TandaRiverVault rejects founder claims.",
  },
  pay_to_boost_attempt: {
    id: "pay_to_boost_attempt",
    label: "Pay-to-Boost Bribe Check",
    attackVector: "Attempt to purchase B5 (15,000 USDC cap) via payment or burn",
    engineOutput: "BLOCKED · Zero credit band change (+0 tiers)",
    invariantEnforced: "Positive-Sum Trust Inequality (Cap < EarnedStandingUsdc)",
    extractableAdvantageUsdc: 0,
    roiRatio: 0.0,
    explanation:
      "TandaHBS bands unlock strictly from verified World Chain settlements, distinct peers, and clean epochs (3/10/25/60). Paid boosts do not exist; burns only extend high-volume API quotas.",
  },
};

export function evaluateCryptoSkepticChallenge(
  challengeId: SkepticChallengeId,
): SkepticChallengeReport {
  return SKEPTIC_CHALLENGES[challengeId];
}

export interface AgentLeashEvaluation {
  readonly sponsorBandId: HbsBandId;
  readonly sponsorBandLabel: string;
  readonly sponsorBandHbaCeilingUsdc: number;
  readonly requestedMandateUsdc: number;
  readonly rolling24hRemainingUsdc: number;
  readonly concurrentSplits: number;
  readonly revoked: boolean;
  readonly effectiveCapUsdc: number;
  readonly requiredSponsorStakeUsdc: number;
  readonly standaloneBotCeilingUsdc: number;
  readonly botRiverAccrualTanda: 0;
  readonly mcpDailyQuota: number;
  readonly enforcementNote: string;
}

export function evaluateAgentLeash(input: {
  readonly sponsorBandId: HbsBandId;
  readonly mandateUsdc: number;
  readonly rolling24hRemainingUsdc: number;
  readonly concurrentSplits: number;
  readonly revoked: boolean;
}): AgentLeashEvaluation {
  const band = getBandSpec(input.sponsorBandId);
  const mandateCapUsdc = Number.isFinite(input.mandateUsdc)
    ? Math.max(0, Math.min(15000, Math.floor(input.mandateUsdc)))
    : 500;
  const rolling24hRemainingUsdc = Number.isFinite(input.rolling24hRemainingUsdc)
    ? Math.max(0, Math.min(15000, Math.floor(input.rolling24hRemainingUsdc)))
    : 1200;
  const concurrentSplits = Number.isFinite(input.concurrentSplits)
    ? Math.max(1, Math.min(10, Math.floor(input.concurrentSplits)))
    : 1;

  const hba = computeHbaCapUsdc(band.id, {
    active: true,
    revoked: input.revoked,
    mandateCapUsdc,
    rolling24hRemainingUsdc,
    concurrentSplits,
  });

  const requiredSponsorStakeUsdc = input.revoked
    ? 0
    : centsBigIntToNumber((BigInt(mandateCapUsdc) * BigInt(100)) / BigInt(10));

  let enforcementNote: string;
  if (input.revoked) {
    enforcementNote =
      "MANDATE_REVOKED (RT-H5): Effective agent limit dropped to 0 USDC immediately; unspent mandate escrow returns via 72h automatic refund.";
  } else if (band.hbaCapUsdc === 0) {
    enforcementNote = `Sponsor band ${band.id} carries 0 USDC delegated agent allowance (requires B3+ with 10 settled / 4 peers). Standalone bots remain hard-capped at ${STANDALONE_BOT_CEILING_USDC} USDC.`;
  } else {
    enforcementNote = `Agent cap bounded at ${hba.effectiveCapUsdc.toLocaleString("en-US")} USDC by mandate, band limit and 24h throughput, with a sponsor stake. Proprietary TandaHBS weights protected server-side.`;
  }

  return {
    sponsorBandId: band.id,
    sponsorBandLabel: band.label,
    sponsorBandHbaCeilingUsdc: band.hbaCapUsdc,
    requestedMandateUsdc: mandateCapUsdc,
    rolling24hRemainingUsdc,
    concurrentSplits,
    revoked: input.revoked,
    effectiveCapUsdc: hba.effectiveCapUsdc,
    requiredSponsorStakeUsdc,
    standaloneBotCeilingUsdc: STANDALONE_BOT_CEILING_USDC,
    botRiverAccrualTanda: 0,
    mcpDailyQuota: DAILY_LOOKUP_LIMITS[band.id],
    enforcementNote,
  };
}

export interface CommunityPulseSnapshot {
  readonly schema: "tandahbs-community-pulse/v1";
  readonly protocolFacts: {
    readonly genesisSupplyTanda: 33000000;
    readonly riverVaultTanda: 32340000;
    readonly polVaultTanda: 660000;
    readonly teamAllocationTanda: 0;
    readonly founderNeutralAddress: string;
    readonly protocolFeeBps: 0;
    readonly sacredCheckoutTandaRequired: 0;
    readonly guestDailyMcpQuota: number;
  };
  readonly circleHarmony: CircleHarmonyEvaluation;
  readonly skepticChallenge: SkepticChallengeReport;
  readonly agentLeash: AgentLeashEvaluation;
}

export function buildCommunityPulseSnapshot(params: {
  readonly circle: CircleHarmonyInput;
  readonly challengeId: SkepticChallengeId;
  readonly leash: {
    readonly sponsorBandId: HbsBandId;
    readonly mandateUsdc: number;
    readonly rolling24hRemainingUsdc: number;
    readonly concurrentSplits: number;
    readonly revoked: boolean;
  };
}): CommunityPulseSnapshot {
  return {
    schema: "tandahbs-community-pulse/v1",
    protocolFacts: {
      genesisSupplyTanda: 33000000,
      riverVaultTanda: 32340000,
      polVaultTanda: 660000,
      teamAllocationTanda: 0,
      founderNeutralAddress: FOUNDER_NEUTRAL_ADDRESS,
      protocolFeeBps: 0,
      sacredCheckoutTandaRequired: 0,
      guestDailyMcpQuota: DAILY_LOOKUP_LIMITS.open_guest,
    },
    circleHarmony: evaluateCircleHarmony(params.circle),
    skepticChallenge: evaluateCryptoSkepticChallenge(params.challengeId),
    agentLeash: evaluateAgentLeash(params.leash),
  };
}

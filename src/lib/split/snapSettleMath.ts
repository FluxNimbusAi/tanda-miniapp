const ZERO = BigInt(0);
const ONE = BigInt(1);

export interface SnapLineItem {
  id: string;
  label: string;
  amountAtomic: bigint;
  claimedBySeatIds: readonly string[];
}

export interface SnapSeatQuote {
  seatId: string;
  personalAtomic: bigint;
  sharedPoolAtomic: bigint;
  permit2ExactAmountAtomic: bigint;
}

export interface SnapSettleQuote {
  seatIds: string[];
  seats: SnapSeatQuote[];
  forTheTablePoolAtomic: bigint;
  grandTotalAtomic: bigint;
}

export function computeSnapSettleQuote(
  rawSeatIds: readonly string[],
  items: readonly SnapLineItem[],
  taxAndTipAtomic: bigint = ZERO,
): SnapSettleQuote {
  if (taxAndTipAtomic < ZERO) {
    throw new Error("taxAndTipAtomic must be non-negative");
  }
  const seatIds: string[] = [];
  const seenSeats = new Set<string>();
  for (const rawId of rawSeatIds) {
    const id = rawId.trim();
    if (id && !seenSeats.has(id)) {
      seenSeats.add(id);
      seatIds.push(id);
    }
  }
  if (seatIds.length === 0) {
    throw new Error("At least one unique seatId is required");
  }

  const personalMap = new Map<string, bigint>();
  for (const id of seatIds) {
    personalMap.set(id, ZERO);
  }

  let forTheTablePool = taxAndTipAtomic;
  let unclaimedItemsAtomic = ZERO;
  let grandTotalAtomic = taxAndTipAtomic;

  for (const item of items) {
    if (item.amountAtomic < ZERO) {
      throw new Error(`Negative amountAtomic rejected for item ${item.id}`);
    }
    grandTotalAtomic += item.amountAtomic;

    const validClaimants: string[] = [];
    const seenClaimants = new Set<string>();
    for (const rawClaimant of item.claimedBySeatIds) {
      const cid = rawClaimant.trim();
      if (seenSeats.has(cid) && !seenClaimants.has(cid)) {
        seenClaimants.add(cid);
        validClaimants.push(cid);
      }
    }

    if (validClaimants.length === 0) {
      unclaimedItemsAtomic += item.amountAtomic;
      forTheTablePool += item.amountAtomic;
      continue;
    }

    const count = BigInt(validClaimants.length);
    const share = item.amountAtomic / count;
    const rem = item.amountAtomic % count;
    for (let i = 0; i < validClaimants.length; i += 1) {
      const cid = validClaimants[i];
      const extra = BigInt(i) < rem ? ONE : ZERO;
      personalMap.set(cid, (personalMap.get(cid) ?? ZERO) + share + extra);
    }
  }

  // Unclaimed items split equally across all seats.
  const seatCount = BigInt(seatIds.length);
  const unclaimedBase = unclaimedItemsAtomic / seatCount;
  const unclaimedRem = unclaimedItemsAtomic % seatCount;

  // Tax and tip apportioned proportionally to each seat's pre-tax subtotal
  // (personal items + equal unclaimed share) via BigInt largest-remainder.
  let totalPreTax = ZERO;
  for (const seatId of seatIds) {
    totalPreTax += personalMap.get(seatId) ?? ZERO;
  }
  totalPreTax += unclaimedItemsAtomic;

  const seats: SnapSeatQuote[] = [];
  if (totalPreTax === ZERO && taxAndTipAtomic > ZERO) {
    // Equal fallback ONLY when sum of pre-tax subtotals is zero.
    const taxBase = taxAndTipAtomic / seatCount;
    const taxRem = taxAndTipAtomic % seatCount;
    for (let idx = 0; idx < seatIds.length; idx++) {
      const seatId = seatIds[idx];
      const personalAtomic = personalMap.get(seatId) ?? ZERO;
      const unclaimedShare = unclaimedBase + (BigInt(idx) < unclaimedRem ? ONE : ZERO);
      const taxShare = taxBase + (BigInt(idx) < taxRem ? ONE : ZERO);
      seats.push({
        seatId,
        personalAtomic,
        sharedPoolAtomic: unclaimedShare + taxShare,
        permit2ExactAmountAtomic: personalAtomic + unclaimedShare + taxShare,
      });
    }
  } else {
    const allocations: Array<{ seatId: string; base: bigint; remainder: bigint }> = [];
    for (const seatId of seatIds) {
      const unclaimedShare = unclaimedBase + (BigInt(seatIds.indexOf(seatId)) < unclaimedRem ? ONE : ZERO);
    const preTax = (personalMap.get(seatId) ?? ZERO) + unclaimedShare;
      if (totalPreTax > ZERO && taxAndTipAtomic > ZERO) {
        const numerator = preTax * taxAndTipAtomic;
        allocations.push({
          seatId,
          base: numerator / totalPreTax,
          remainder: numerator % totalPreTax,
        });
      } else {
        allocations.push({ seatId, base: ZERO, remainder: ZERO });
      }
    }

    const distributed = allocations.reduce((sum, a) => sum + a.base, ZERO);
    let remaining = taxAndTipAtomic - distributed;
    const sortedByRemainder = [...allocations].sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder > a.remainder ? 1 : -1;
      return seatIds.indexOf(a.seatId) - seatIds.indexOf(b.seatId);
    });
    const taxAllocation = new Map<string, bigint>();
    for (const alloc of allocations) {
      taxAllocation.set(alloc.seatId, alloc.base);
    }
    for (let i = 0; i < sortedByRemainder.length && remaining > ZERO; i++) {
      const seatId = sortedByRemainder[i].seatId;
      taxAllocation.set(seatId, (taxAllocation.get(seatId) ?? ZERO) + ONE);
      remaining -= ONE;
    }

    for (let idx = 0; idx < seatIds.length; idx++) {
      const seatId = seatIds[idx];
      const personalAtomic = personalMap.get(seatId) ?? ZERO;
      const unclaimedShare = unclaimedBase + (BigInt(idx) < unclaimedRem ? ONE : ZERO);
      const taxShare = taxAllocation.get(seatId) ?? ZERO;
      seats.push({
        seatId,
        personalAtomic,
        sharedPoolAtomic: unclaimedShare + taxShare,
        permit2ExactAmountAtomic: personalAtomic + unclaimedShare + taxShare,
      });
    }
  }

  const sumCheck = seats.reduce(
    (acc, seat) => acc + seat.permit2ExactAmountAtomic,
    ZERO,
  );
  if (sumCheck !== grandTotalAtomic) {
    throw new Error(
      `Sum invariant failed: seats=${sumCheck.toString()} grandTotal=${grandTotalAtomic.toString()}`,
    );
  }

  return {
    seatIds,
    seats,
    forTheTablePoolAtomic: forTheTablePool,
    grandTotalAtomic,
  };
}

export function formatAtomicToken(atomic: bigint, decimals = 6): string {
  const safeDecimals = Math.max(0, Math.min(18, Math.floor(decimals)));
  const negative = atomic < ZERO;
  const abs = negative ? -atomic : atomic;
  const scale = BigInt(10) ** BigInt(safeDecimals);
  const whole = abs / scale;
  const fracRaw = (abs % scale).toString().padStart(safeDecimals, "0");
  const trimmed = fracRaw.replace(/0+$/, "");
  const frac = trimmed.length >= 2 ? trimmed : trimmed.padEnd(Math.min(2, safeDecimals), "0");
  const sign = negative ? "-" : "";
  return safeDecimals === 0 ? `${sign}${whole.toString()}` : `${sign}${whole.toString()}.${frac}`;
}

export function formatExactAtomicUnits(atomic: bigint, decimals = 6): string {
  const safeDecimals = Math.max(0, Math.min(18, Math.floor(decimals)));
  const negative = atomic < ZERO;
  const abs = negative ? -atomic : atomic;
  const scale = BigInt(10) ** BigInt(safeDecimals);
  const whole = abs / scale;
  const fracFull = (abs % scale).toString().padStart(safeDecimals, "0");
  const minFrac = Math.min(6, safeDecimals);
  const fracTrimmed =
    safeDecimals > 6 ? fracFull.replace(/0+$/, "").padEnd(minFrac, "0") : fracFull;
  const sign = negative ? "-" : "";
  return safeDecimals === 0
    ? `${sign}${whole.toString()}`
    : `${sign}${whole.toString()}.${fracTrimmed}`;
}

export function formatCents2Dec(cents: bigint): string {
  const negative = cents < ZERO;
  const abs = negative ? -cents : cents;
  const whole = abs / BigInt(100);
  const rem = (abs % BigInt(100)).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${rem}`;
}

export function allocateDisplayCents(
  totalAtomic: bigint,
  decimals: number,
  seatCount: number,
): string[] {
  const n = Math.max(1, Math.floor(seatCount));
  const safeDec = Math.max(0, Math.min(18, Math.floor(decimals)));
  const totalCents =
    safeDec >= 2
      ? totalAtomic / BigInt(10) ** BigInt(safeDec - 2)
      : totalAtomic * BigInt(10) ** BigInt(2 - safeDec);
  const base = totalCents / BigInt(n);
  const rem = totalCents % BigInt(n);
  return Array.from({ length: n }, (_, i) =>
    formatCents2Dec(base + (BigInt(i) < rem ? ONE : ZERO)),
  );
}

export function formatEqualSplitSummary(
  quote: SnapSettleQuote,
  decimals: number,
  symbol: "USDC" | "WLD",
): { primary: string; permit2Subline: string; displayShares: string[] } {
  const n = quote.seats.length;
  const displayShares = allocateDisplayCents(quote.grandTotalAtomic, decimals, n);
  const uniqueShares = Array.from(new Set(displayShares));
  const prefix = symbol === "USDC" ? "$" : "";
  const suffix = symbol === "USDC" ? "" : " WLD";

  const primary =
    uniqueShares.length === 1
      ? `${prefix}${uniqueShares[0]}${suffix} each · ${n} seats`
      : `${prefix}${uniqueShares[0]} / ${prefix}${uniqueShares[uniqueShares.length - 1]}${suffix} each · ${n} seats`;

  const exactTerms = quote.seats.map((s) => formatExactAtomicUnits(s.permit2ExactAmountAtomic, decimals));
  const exactTotal = formatExactAtomicUnits(quote.grandTotalAtomic, decimals);
  const permit2Subline = `Exact Permit2 caps: ${exactTerms.join(" + ")} = ${exactTotal} ${symbol} · 0-unit drift`;

  return { primary, permit2Subline, displayShares };
}

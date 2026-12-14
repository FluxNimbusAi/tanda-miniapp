/**
 * Scientific Split & Min-Cash-Flow Debt Graph Engine (`tanda-miniapp`)
 *
 * Implements Part 2.3 & Part 4.1/4.2 (Module B) of the FluxNimbusAi Scientific
 * HCI, Behavioral Economics, & Web3 Application Architecture Specification:
 * - 100% BigInt atomic currency math (IEEE-754 float math strictly banned).
 * - Proportional tax & tip distribution across itemized participant subtotals.
 * - Verifiable deterministic hash-seeded remainder rotation (1 atomic unit to R seats).
 * - Min-Cash-Flow directed debt graph simplification (<= N - 1 net transfers,
 *   0 transfers on balanced cycles) with immutable source receipt lineage.
 */

export interface ItemizedSeatInput {
  readonly seatId: string;
  readonly itemsAtomic: bigint;
}

export interface ItemizedSeatAllocation {
  readonly seatId: string;
  readonly itemsAtomic: bigint;
  readonly proportionalExtraAtomic: bigint;
  readonly remainderAtomic: bigint;
  readonly totalAtomic: bigint;
}

export interface ProportionalSplitInput {
  readonly seats: readonly ItemizedSeatInput[];
  readonly taxAtomic: bigint;
  readonly tipAtomic: bigint;
  readonly roundSeed?: string;
}

export interface ProportionalSplitResult {
  readonly subtotalAtomic: bigint;
  readonly taxAtomic: bigint;
  readonly tipAtomic: bigint;
  readonly grandTotalAtomic: bigint;
  readonly remainderDistributedAtomic: bigint;
  readonly allocations: readonly ItemizedSeatAllocation[];
}

export interface DebtObligation {
  readonly from: string;
  readonly to: string;
  readonly amountAtomic: bigint;
  readonly receiptId: string;
}

export interface SimplifiedSettlementTransfer {
  readonly from: string;
  readonly to: string;
  readonly amountAtomic: bigint;
  readonly sourceReceiptIds: readonly string[];
}

export interface DebtGraphSimplificationResult {
  readonly activeParticipantCount: number;
  readonly maxTheoreticalTransfers: number;
  readonly transfers: readonly SimplifiedSettlementTransfer[];
  readonly netBalancesAtomic: Readonly<Record<string, bigint>>;
}

const ZERO = BigInt(0);
const ONE = BigInt(1);
const FNV64_OFFSET_BASIS = BigInt("0xcbf29ce484222325");
const FNV64_PRIME = BigInt("0x100000001b3");
const FNV64_MASK = BigInt("0xffffffffffffffff");

/** Pure deterministic 64-bit FNV-1a digest for browser/server BigInt tie-breaking. */
export function fnv1a64BigInt(input: string): bigint {
  let hash = FNV64_OFFSET_BASIS;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = (hash * FNV64_PRIME) & FNV64_MASK;
  }
  return hash;
}

/**
 * Distributes tax and tip proportionally to each participant's claimed subtotal:
 *   Total_i = Items_i + floor((Tax + Tip) * Items_i / sum(Items)) + r_i
 * where r_i in {0, 1} is assigned deterministically by largest fractional numerator
 * and `roundSeed` tie-breaking so recurring splits rotate remainders fairly.
 */
export function allocateProportionalItemizedSplit(
  input: ProportionalSplitInput,
): ProportionalSplitResult {
  const { seats, taxAtomic, tipAtomic, roundSeed = "round-0" } = input;
  if (seats.length === 0) {
    throw new RangeError("seats must contain at least one participant");
  }
  if (taxAtomic < ZERO || tipAtomic < ZERO) {
    throw new RangeError("taxAtomic and tipAtomic must be non-negative BigInt values");
  }

  let subtotalAtomic = ZERO;
  for (let i = 0; i < seats.length; i += 1) {
    const seat = seats[i];
    if (!seat.seatId || seat.seatId.trim().length === 0) {
      throw new RangeError(`seat at index ${i} must have a non-empty seatId`);
    }
    if (seat.itemsAtomic < ZERO) {
      throw new RangeError(`seat ${seat.seatId} itemsAtomic must be non-negative`);
    }
    subtotalAtomic += seat.itemsAtomic;
  }

  const extraPoolAtomic = taxAtomic + tipAtomic;
  if (subtotalAtomic === ZERO) {
    if (extraPoolAtomic > ZERO) {
      throw new RangeError("cannot distribute non-zero tax or tip across zero subtotal");
    }
    return {
      subtotalAtomic: ZERO,
      taxAtomic: ZERO,
      tipAtomic: ZERO,
      grandTotalAtomic: ZERO,
      remainderDistributedAtomic: ZERO,
      allocations: seats.map((s) => ({
        seatId: s.seatId,
        itemsAtomic: ZERO,
        proportionalExtraAtomic: ZERO,
        remainderAtomic: ZERO,
        totalAtomic: ZERO,
      })),
    };
  }

  interface ProvisionalRow {
    readonly index: number;
    readonly seatId: string;
    readonly itemsAtomic: bigint;
    readonly floorExtraAtomic: bigint;
    readonly fractionalNumerator: bigint;
    readonly tieDigest: bigint;
  }

  const provisional: ProvisionalRow[] = [];
  let allocatedExtraSum = ZERO;

  for (let i = 0; i < seats.length; i += 1) {
    const seat = seats[i];
    const exactNumerator = extraPoolAtomic * seat.itemsAtomic;
    const floorExtraAtomic = exactNumerator / subtotalAtomic;
    const fractionalNumerator = exactNumerator % subtotalAtomic;
    const tieDigest = fnv1a64BigInt(`${roundSeed}:${seat.seatId}:${i}`);
    provisional.push({
      index: i,
      seatId: seat.seatId,
      itemsAtomic: seat.itemsAtomic,
      floorExtraAtomic,
      fractionalNumerator,
      tieDigest,
    });
    allocatedExtraSum += floorExtraAtomic;
  }

  const remainderCountBig = extraPoolAtomic - allocatedExtraSum;
  const remainderCount = Number(remainderCountBig);
  if (remainderCount < 0 || remainderCount >= seats.length) {
    throw new Error("internal remainder invariant violation");
  }

  const rankedIndices = [...provisional]
    .sort((a, b) => {
      if (b.fractionalNumerator !== a.fractionalNumerator) {
        return b.fractionalNumerator > a.fractionalNumerator ? 1 : -1;
      }
      if (a.tieDigest !== b.tieDigest) {
        return a.tieDigest < b.tieDigest ? -1 : 1;
      }
      return a.index - b.index;
    })
    .slice(0, remainderCount)
    .map((r) => r.index);

  const winnerSet = new Set<number>(rankedIndices);
  let verifiedGrandTotal = ZERO;
  const allocations: ItemizedSeatAllocation[] = provisional.map((row) => {
    const remainderAtomic = winnerSet.has(row.index) ? ONE : ZERO;
    const proportionalExtraAtomic = row.floorExtraAtomic + remainderAtomic;
    const totalAtomic = row.itemsAtomic + proportionalExtraAtomic;
    verifiedGrandTotal += totalAtomic;
    return {
      seatId: row.seatId,
      itemsAtomic: row.itemsAtomic,
      proportionalExtraAtomic,
      remainderAtomic,
      totalAtomic,
    };
  });

  const expectedGrandTotal = subtotalAtomic + extraPoolAtomic;
  if (verifiedGrandTotal !== expectedGrandTotal) {
    throw new Error("monetary conservation invariant failed");
  }

  return {
    subtotalAtomic,
    taxAtomic,
    tipAtomic,
    grandTotalAtomic: expectedGrandTotal,
    remainderDistributedAtomic: remainderCountBig,
    allocations,
  };
}

/**
 * Simplifies a directed multi-party debt graph G = (V, E) into at most N - 1
 * net settlement transfers while preserving receipt-ID audit traceability.
 */
export function simplifyDebtGraphMinCashFlow(
  obligations: readonly DebtObligation[],
): DebtGraphSimplificationResult {
  const netMap = new Map<string, bigint>();
  const receiptLineage = new Map<string, Set<string>>();

  for (let i = 0; i < obligations.length; i += 1) {
    const edge = obligations[i];
    if (edge.amountAtomic < ZERO) {
      throw new RangeError("obligation amountAtomic must be non-negative");
    }
    const from = edge.from.trim();
    const to = edge.to.trim();
    if (!from || !to) {
      throw new RangeError("obligation endpoints must be non-empty");
    }
    if (edge.amountAtomic === ZERO || from === to) {
      continue;
    }
    netMap.set(from, (netMap.get(from) ?? ZERO) - edge.amountAtomic);
    netMap.set(to, (netMap.get(to) ?? ZERO) + edge.amountAtomic);

    if (edge.receiptId.trim().length > 0) {
      let fromSet = receiptLineage.get(from);
      if (!fromSet) {
        fromSet = new Set<string>();
        receiptLineage.set(from, fromSet);
      }
      fromSet.add(edge.receiptId.trim());

      let toSet = receiptLineage.get(to);
      if (!toSet) {
        toSet = new Set<string>();
        receiptLineage.set(to, toSet);
      }
      toSet.add(edge.receiptId.trim());
    }
  }

  let totalNetSum = ZERO;
  const netBalancesAtomic: Record<string, bigint> = {};
  const debtors: Array<{ party: string; remaining: bigint }> = [];
  const creditors: Array<{ party: string; remaining: bigint }> = [];

  for (const [party, bal] of netMap.entries()) {
    netBalancesAtomic[party] = bal;
    totalNetSum += bal;
    if (bal < ZERO) {
      debtors.push({ party, remaining: -bal });
    } else if (bal > ZERO) {
      creditors.push({ party, remaining: bal });
    }
  }

  if (totalNetSum !== ZERO) {
    throw new Error("closed debt graph net balance conservation failed");
  }

  const sortByMagnitudeDesc = (
    a: { party: string; remaining: bigint },
    b: { party: string; remaining: bigint },
  ): number => {
    if (b.remaining !== a.remaining) {
      return b.remaining > a.remaining ? 1 : -1;
    }
    return a.party.localeCompare(b.party);
  };

  debtors.sort(sortByMagnitudeDesc);
  creditors.sort(sortByMagnitudeDesc);

  const activeParticipantCount = debtors.length + creditors.length;
  const maxTheoreticalTransfers =
    activeParticipantCount > 0 ? activeParticipantCount - 1 : 0;

  const transfers: SimplifiedSettlementTransfer[] = [];
  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort(sortByMagnitudeDesc);
    creditors.sort(sortByMagnitudeDesc);

    const debtor = debtors[0];
    const creditor = creditors[0];
    const settled =
      debtor.remaining < creditor.remaining ? debtor.remaining : creditor.remaining;

    const mergedReceipts = new Set<string>();
    for (const r of receiptLineage.get(debtor.party) ?? []) mergedReceipts.add(r);
    for (const r of receiptLineage.get(creditor.party) ?? []) mergedReceipts.add(r);

    transfers.push({
      from: debtor.party,
      to: creditor.party,
      amountAtomic: settled,
      sourceReceiptIds: [...mergedReceipts].sort(),
    });

    debtor.remaining -= settled;
    creditor.remaining -= settled;
    if (debtor.remaining === ZERO) debtors.shift();
    if (creditor.remaining === ZERO) creditors.shift();
  }

  if (transfers.length > maxTheoreticalTransfers) {
    throw new Error("Min-Cash-Flow N - 1 upper bound invariant violated");
  }

  return {
    activeParticipantCount,
    maxTheoreticalTransfers,
    transfers,
    netBalancesAtomic,
  };
}

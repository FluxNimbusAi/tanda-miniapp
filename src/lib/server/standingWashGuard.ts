// CSO-P0-03 (Wave S-P0 slice S1, card t_9d121251) — anti-wash settlement guard.
// Pure, deterministic, zero I/O. Consumed by /api/hbs-standing BEFORE
// deriveHbsProfile / PSTI accumulation so wash patterns can never promote a
// wallet to B3 ($1,500) or farm $TANDA river standing.
//
// Laws enforced here:
//  1) $10 minimum qualifying settlement floor — sub-$10 settlements earn only
//     fractional credit (0.5 bill-units each), capped at 2 per counterparty
//     pair per 7d UTC calendar epoch, so $0.20 dust cannot inflate volume.
//  2) True 7d UTC calendar epoch bucketing — 10 rapid wash splits inside one
//     epoch collapse to cleanEpochs = 1, never the legacy Math.max(2, n)
//     collapse that let time be wishful.
//  3) 4-epoch directed cycle cancellation — directed flows that loop back
//     (A->B->...->A) within a span of <= 4 seven-day epochs net to zero
//     before PSTI accumulation, so recirculated rings earn nothing.
//  4) PoH-weighted Renyi-Hill N_eff,2 — the effective counterparty count
//     weights every peer by surviving (post-cancellation) net volume:
//     N_eff,2 = (sum w)^2 / sum(w^2). Dust and rings collapse toward 0 and
//     cannot meet B3's minCounterparties = 4.

export const SEVEN_DAY_EPOCH_SECONDS = 7 * 24 * 60 * 60;
export const MIN_QUALIFYING_SETTLEMENT_USDC = 10;
export const FRACTIONAL_CREDIT_CAP_PER_PAIR_PER_EPOCH = 2;
export const FRACTIONAL_CREDIT_BILL_UNITS = 0.5;
export const CYCLE_CANCELLATION_MAX_EPOCH_SPAN = 4;
const CYCLE_MAX_EDGES = 5; // wallet + 4 counterparties
const CANCELLATION_ITERATION_CAP = 64;
const RESIDUAL_EPSILON_USDC = 0.005;

export interface WashSettlement {
  billId: string;
  payer: string; // lowercase 0x address
  payee: string; // lowercase 0x address
  amountUsdc: number;
  settledAt: number | null; // epoch seconds; null = unknown (fail-closed)
}

export interface WashGuardResult {
  /** Bills surviving the $10 floor + 4-epoch cycle cancellation, plus half-unit
   *  credit for capped fractional dust settlements. */
  qualifyingSettledBills: number;
  /** Distinct 7d UTC calendar epochs holding surviving qualifying volume. */
  cleanEpochs: number;
  /** PoH-weighted Renyi-Hill N_eff,2 over surviving net counterparty volume. */
  effectiveCounterparties: number;
  /** Total USDC netted out by directed cycle cancellation. */
  cycleCancelledUsdc: number;
  /** Sum of surviving net counterparty volume — the PSTI accumulation input. */
  netVolumeUsdc: number;
  /** Fractional dust credits actually granted (capped per pair per epoch). */
  fractionalCredits: number;
}

/** Normalize an ISO string or epoch number (s or ms) to epoch seconds. */
export function normalizeEpochSeconds(x: unknown): number | null {
  if (typeof x === "string") {
    const ms = Date.parse(x);
    return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : null;
  }
  if (typeof x === "number" && Number.isFinite(x) && x > 0) {
    return Math.floor(x > 1e12 ? x / 1000 : x);
  }
  return null;
}

/** 7d UTC calendar epoch index for a timestamp; null when unknown. */
export function epochBucket(settledAt: number | null): number | null {
  return settledAt === null ? null : Math.floor(settledAt / SEVEN_DAY_EPOCH_SECONDS);
}

interface ResidualEdge {
  amount: number;
  epochs: Set<number>;
  hasUnknownEpoch: boolean;
  /** billId -> contribution still carried by this edge. */
  bills: Map<string, number>;
}

export function evaluateWashGuard(
  wallet: string,
  settlements: readonly WashSettlement[],
): WashGuardResult {
  const w = wallet.toLowerCase();

  // 1) Dedupe per bill: keep the largest amount, prefer a known timestamp.
  const byBill = new Map<string, WashSettlement>();
  for (const s of settlements) {
    const id = String(s.billId ?? "").toLowerCase();
    const amt = Number.isFinite(s.amountUsdc) ? s.amountUsdc : 0;
    if (!id || amt <= 0) continue;
    const payer = String(s.payer ?? "").toLowerCase();
    const payee = String(s.payee ?? "").toLowerCase();
    if (!payer || !payee || payer === payee) continue; // no self-settlements
    const prev = byBill.get(id);
    if (
      !prev ||
      amt > prev.amountUsdc ||
      (amt === prev.amountUsdc && prev.settledAt === null && s.settledAt !== null)
    ) {
      byBill.set(id, { billId: id, payer, payee, amountUsdc: amt, settledAt: s.settledAt ?? null });
    }
  }

  // 2) $10 floor: full settlements vs fractional dust credit.
  interface FullBill {
    billId: string;
    payer: string;
    payee: string;
    amountUsdc: number;
    epoch: number | null;
  }
  const fullBills: FullBill[] = [];
  const dustCredits = new Map<string, number>(); // `${pair}|${epoch}` -> count
  for (const s of byBill.values()) {
    if (s.amountUsdc >= MIN_QUALIFYING_SETTLEMENT_USDC) {
      fullBills.push({
        billId: s.billId,
        payer: s.payer,
        payee: s.payee,
        amountUsdc: s.amountUsdc,
        epoch: epochBucket(s.settledAt),
      });
    } else {
      const pairKey = [s.payer, s.payee].sort().join(">");
      const key = `${pairKey}|${epochBucket(s.settledAt) ?? "unknown"}`;
      dustCredits.set(key, (dustCredits.get(key) ?? 0) + 1);
    }
  }
  let fractionalCredits = 0;
  for (const n of dustCredits.values()) {
    fractionalCredits += Math.min(n, FRACTIONAL_CREDIT_CAP_PER_PAIR_PER_EPOCH);
  }

  // 3) Directed residual graph + per-bill residual for cycle cancellation.
  const edges = new Map<string, ResidualEdge>(); // key `${from}>${to}`
  const billResidual = new Map<string, number>();
  for (const f of fullBills) {
    billResidual.set(f.billId, f.amountUsdc);
    const key = `${f.payer}>${f.payee}`;
    let e = edges.get(key);
    if (!e) {
      e = { amount: 0, epochs: new Set(), hasUnknownEpoch: false, bills: new Map() };
      edges.set(key, e);
    }
    e.amount += f.amountUsdc;
    e.bills.set(f.billId, (e.bills.get(f.billId) ?? 0) + f.amountUsdc);
    if (f.epoch === null) e.hasUnknownEpoch = true;
    else e.epochs.add(f.epoch);
  }

  const edgeSpanOk = (keys: readonly string[]): boolean => {
    // 2-cycles (A->B->A) cancel even with unknown epochs — an out-and-back on
    // one pair is unambiguous wash. Longer cycles require every edge to carry
    // a known epoch and fit inside a 4-epoch span.
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const k of keys) {
      const e = edges.get(k);
      if (!e) return false;
      if (e.epochs.size === 0) {
        if (keys.length > 2) return false; // unknown epoch on a longer cycle
        continue;
      }
      for (const ep of e.epochs) {
        if (ep < min) min = ep;
        if (ep > max) max = ep;
      }
    }
    if (!Number.isFinite(min)) return true; // all-unknown 2-cycle
    return max - min <= CYCLE_CANCELLATION_MAX_EPOCH_SPAN - 1;
  };

  const findCycle = (): string[] | null => {
    const adj = new Map<string, Array<{ to: string; key: string }>>();
    for (const [key, e] of edges) {
      if (e.amount <= RESIDUAL_EPSILON_USDC) continue;
      const gt = key.indexOf(">");
      const from = key.slice(0, gt);
      const to = key.slice(gt + 1);
      if (!adj.has(from)) adj.set(from, []);
      adj.get(from)!.push({ to, key });
    }
    const dfs = (
      node: string,
      start: string,
      pathKeys: string[],
      visited: Set<string>,
    ): string[] | null => {
      if (pathKeys.length >= CYCLE_MAX_EDGES) return null;
      for (const { to, key } of adj.get(node) ?? []) {
        const e = edges.get(key);
        if (!e || e.amount <= RESIDUAL_EPSILON_USDC) continue;
        if (to === start && pathKeys.length >= 1) {
          const candidate = [...pathKeys, key];
          if (edgeSpanOk(candidate)) return candidate;
          continue;
        }
        if (visited.has(to)) continue;
        visited.add(to);
        const res = dfs(to, start, [...pathKeys, key], visited);
        visited.delete(to);
        if (res) return res;
      }
      return null;
    };
    for (const start of adj.keys()) {
      const visited = new Set<string>([start]);
      const found = dfs(start, start, [], visited);
      if (found) return found;
    }
    return null;
  };

  let cycleCancelledUsdc = 0;
  for (let iter = 0; iter < CANCELLATION_ITERATION_CAP; iter += 1) {
    const cycle = findCycle();
    if (!cycle) break;
    let minAmt = Number.POSITIVE_INFINITY;
    for (const k of cycle) {
      const e = edges.get(k);
      if (!e) break;
      if (e.amount < minAmt) minAmt = e.amount;
    }
    if (!Number.isFinite(minAmt) || minAmt <= RESIDUAL_EPSILON_USDC) break;
    for (const k of cycle) {
      const e = edges.get(k);
      if (!e) continue;
      e.amount -= minAmt;
      let remaining = minAmt;
      for (const [billId, contrib] of [...e.bills.entries()]) {
        if (remaining <= RESIDUAL_EPSILON_USDC) break;
        const share = Math.min(contrib, remaining);
        billResidual.set(billId, Math.max(0, (billResidual.get(billId) ?? 0) - share));
        e.bills.set(billId, contrib - share);
        remaining -= share;
      }
    }
    // A 2-cycle (out-and-back) nets ONE principal round trip (the $50 wash
    // event); longer directed cycles net every cancelled leg's mass.
    cycleCancelledUsdc += cycle.length === 2 ? minAmt : minAmt * cycle.length;
  }

  // 4) Surviving volume -> qualifying bills, epochs, Hill-weighted peers.
  let survivingFull = 0;
  const survivingEpochs = new Set<number>();
  for (const f of fullBills) {
    const residual = billResidual.get(f.billId) ?? 0;
    if (residual > RESIDUAL_EPSILON_USDC) {
      survivingFull += 1;
      if (f.epoch !== null) survivingEpochs.add(f.epoch);
    }
  }
  const qualifyingSettledBills = Math.floor(
    survivingFull + FRACTIONAL_CREDIT_BILL_UNITS * fractionalCredits,
  );

  const weights = new Map<string, number>(); // counterparty -> surviving net volume
  for (const [key, e] of edges) {
    if (e.amount <= RESIDUAL_EPSILON_USDC) continue;
    const gt = key.indexOf(">");
    const from = key.slice(0, gt);
    const to = key.slice(gt + 1);
    const other = from === w ? to : to === w ? from : null;
    if (!other) continue; // edges not touching the subject wallet
    weights.set(other, (weights.get(other) ?? 0) + e.amount);
  }
  let sumW = 0;
  let sumSq = 0;
  for (const v of weights.values()) {
    sumW += v;
    sumSq += v * v;
  }
  const effectiveCounterparties = sumW > 0 && sumSq > 0 ? (sumW * sumW) / sumSq : 0;
  const netVolumeUsdc = sumW;

  return {
    qualifyingSettledBills,
    cleanEpochs: survivingEpochs.size,
    effectiveCounterparties,
    cycleCancelledUsdc: Math.round(cycleCancelledUsdc * 100) / 100,
    netVolumeUsdc: Math.round(netVolumeUsdc * 100) / 100,
    fractionalCredits,
  };
}
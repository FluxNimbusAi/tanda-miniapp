// CSO-P0-03 (Wave S-P0 slice S1, card t_9d121251): anti-wash settlement guard.
// Pure, deterministic, zero I/O. Consumed by /api/hbs-standing BEFORE
// deriveHbsProfile / PSTI accumulation so wash patterns can never promote a
// wallet to B3 ($1,500) or farm $TANDA river standing.
//
// Laws enforced here:
//  1) $10 minimum qualifying settlement floor so sub-$10 settlements earn only
//     fractional credit (0.5 bill-units each), capped at 2 per counterparty
//     pair per 7d UTC calendar epoch, so $0.20 dust cannot inflate volume.
//  2) True 7d UTC calendar epoch bucketing: 10 rapid wash splits inside one
//     epoch collapse to cleanEpochs = 1, never the legacy Math.max(2, n)
//     collapse that let time be wishful.
//  3) 4-epoch directed cycle cancellation: directed flows that loop back
//     (A->B->...->A) within a span of <= 4 seven-day epochs net to zero
//     before PSTI accumulation, so recirculated rings earn nothing.
//  4) PoH-weighted Renyi-Hill N_eff,2: the effective counterparty count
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
  /** Sum of surviving net counterparty volume, the PSTI accumulation input. */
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
    } else if (s.payer === w || s.payee === w) {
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
    // 2-cycles (A->B->A) cancel even with unknown epochs: an out-and-back on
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

  // 4) Surviving volume -> qualifying bills, epochs, Hill-weighted peers (subject-incident only after full-graph cycle strip).
  let survivingFull = 0;
  const survivingEpochs = new Set<number>();
  for (const f of fullBills) {
    if (f.payer !== w && f.payee !== w) continue;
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

/**
 * Full-graph 4-epoch directed cycle strip (supports k >= 3 triangles/polygons
 * across closing chords). Returns surviving subject-agnostic residuals so
 * callers slice to 1-hop subject edges strictly AFTER cycle cancellation.
 */
export function stripDirectedCycles(
  settlements: readonly WashSettlement[],
): { surviving: WashSettlement[]; cycleCancelledUsdc: number } {
  const byBill = new Map<string, WashSettlement>();
  for (const s of settlements) {
    const id = String(s.billId ?? "").toLowerCase();
    const amt = Number.isFinite(s.amountUsdc) ? s.amountUsdc : 0;
    if (!id || amt <= 0) continue;
    const payer = String(s.payer ?? "").toLowerCase();
    const payee = String(s.payee ?? "").toLowerCase();
    if (!payer || !payee || payer === payee) continue;
    const prev = byBill.get(id);
    if (!prev || amt > prev.amountUsdc || (amt === prev.amountUsdc && prev.settledAt === null && s.settledAt !== null)) {
      byBill.set(id, { billId: id, payer, payee, amountUsdc: amt, settledAt: s.settledAt ?? null });
    }
  }
  const billResidual = new Map<string, number>();
  const edges = new Map<string, ResidualEdge>();
  for (const s of byBill.values()) {
    if (s.amountUsdc < MIN_QUALIFYING_SETTLEMENT_USDC) {
      billResidual.set(s.billId, s.amountUsdc);
      continue;
    }
    billResidual.set(s.billId, s.amountUsdc);
    const key = `${s.payer}>${s.payee}`;
    let e = edges.get(key);
    if (!e) {
      e = { amount: 0, epochs: new Set(), hasUnknownEpoch: false, bills: new Map() };
      edges.set(key, e);
    }
    e.amount += s.amountUsdc;
    e.bills.set(s.billId, (e.bills.get(s.billId) ?? 0) + s.amountUsdc);
    const ep = epochBucket(s.settledAt);
    if (ep === null) e.hasUnknownEpoch = true;
    else e.epochs.add(ep);
  }
  const spanOk = (keys: readonly string[]): boolean => {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const k of keys) {
      const e = edges.get(k);
      if (!e) return false;
      if (e.epochs.size === 0) {
        if (keys.length > 2) return false;
        continue;
      }
      for (const ep of e.epochs) {
        if (ep < min) min = ep;
        if (ep > max) max = ep;
      }
    }
    if (!Number.isFinite(min)) return true;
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
    const dfs = (node: string, start: string, pathKeys: string[], visited: Set<string>): string[] | null => {
      if (pathKeys.length >= CYCLE_MAX_EDGES) return null;
      for (const { to, key } of adj.get(node) ?? []) {
        const e = edges.get(key);
        if (!e || e.amount <= RESIDUAL_EPSILON_USDC) continue;
        if (to === start && pathKeys.length >= 1) {
          const cand = [...pathKeys, key];
          if (spanOk(cand)) return cand;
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
      const res = dfs(start, start, [], new Set<string>([start]));
      if (res) return res;
    }
    return null;
  };
  let cancelled = 0;
  for (let iter = 0; iter < CANCELLATION_ITERATION_CAP; iter += 1) {
    const cycle = findCycle();
    if (!cycle) break;
    let minAmt = Number.POSITIVE_INFINITY;
    for (const k of cycle) {
      const e = edges.get(k);
      if (e && e.amount < minAmt) minAmt = e.amount;
    }
    if (!Number.isFinite(minAmt) || minAmt <= RESIDUAL_EPSILON_USDC) break;
    for (const k of cycle) {
      const e = edges.get(k);
      if (!e) continue;
      e.amount -= minAmt;
      let rem = minAmt;
      for (const [bid, contrib] of [...e.bills.entries()]) {
        if (rem <= RESIDUAL_EPSILON_USDC) break;
        const share = Math.min(contrib, rem);
        billResidual.set(bid, Math.max(0, (billResidual.get(bid) ?? 0) - share));
        e.bills.set(bid, contrib - share);
        rem -= share;
      }
    }
    cancelled += cycle.length === 2 ? minAmt : minAmt * cycle.length;
  }
  const surviving: WashSettlement[] = [];
  for (const s of byBill.values()) {
    const res = billResidual.get(s.billId) ?? 0;
    if (res > RESIDUAL_EPSILON_USDC) {
      surviving.push({ ...s, amountUsdc: s.amountUsdc < MIN_QUALIFYING_SETTLEMENT_USDC ? s.amountUsdc : res });
    }
  }
  return { surviving, cycleCancelledUsdc: Math.round(cancelled * 100) / 100 };
}
// ---------------------------------------------------------------------------
// HBS_Pass3.12 (card t_9d121395, HBS_Pass3.01 Sections 3.1 to 3.3 + Amendment
// A1): Personhood Normalized Concave Credit (PNCC). Pure, deterministic and
// order invariant. Standing accrues per counterparty PAIR, never per bill:
//   1) Each settled bill counts at most $250 toward its pair (per bill cap).
//   2) A pair needs at least 2 distinct known 7d UTC epochs of dwell.
//   3) Verified human counterparties with dwell count in full. Every other
//      pair is a guest: at most 2 guest pairs, sharing $250 in total.
//   4) Each counted pair earns v0 * ln(1 + V / v0) with v0 = 500, so a
//      single whale pair cannot dominate and a star of fresh EOAs earns
//      nothing (no verification, no dwell).
//   5) B3 and above require an endorser already at B2 or better. A subject
//      fault within H = 4 epochs voids the endorser pairs.
//   6) Amendment A1: after a fault, each bill's rehabilitation increment is
//      weighted by min(1, V_bill / max(25, V_last_fault)), so twenty $0.50
//      micro splits can never wash away a $400 fault.
// ERC20 transfers are ledgered for flow accounting only and earn zero PNCC.
// ---------------------------------------------------------------------------

export const PNCC_V0_USDC = 500;
export const PNCC_PER_BILL_CAP_USDC = 250;
export const PNCC_MIN_DWELL_EPOCHS = 2;
export const PNCC_MAX_GUEST_COUNTERPARTIES = 2;
export const PNCC_GUEST_TOTAL_CAP_USDC = 250;
export const PNCC_PAIR_VOID_EPOCHS = 4;
export const PNCC_ENDORSER_MIN_BAND_ORDER = 2;
export const REHAB_FAULT_FLOOR_USDC = 25;

export interface PnccLedgerEntry {
  billId: string;
  payer: string;
  payee: string;
  amountUsdc: number;
  settledAt: number | null;
  /** "bill" (default) earns PNCC; "erc20" is ledgered for Hodge accounting only. */
  kind?: "bill" | "erc20";
}

export interface PnccFault {
  counterparty?: string | null;
  amountUsdc: number;
  at: number | null;
}

export interface PnccOptions {
  /** Counterparties verified human server side (lowercase 0x). */
  verifiedCounterparties?: ReadonlySet<string>;
  /** Optional mapping from lowercase 0x counterparty to PoH nullifier commitment for Sybil grouping. */
  counterpartyNullifiers?: ReadonlyMap<string, string>;
  /** Counterparty to band order (B1 = 1 ... B5 = 5) for the endorser gate. */
  endorserBandOrders?: ReadonlyMap<string, number>;
  /** Subject faults (stall, default, model swap); the latest drives A1 rehab. */
  faults?: readonly PnccFault[];
  nowSec?: number;
}

export type PnccPairRole = "verified" | "guest" | "excluded";

export interface PnccPair {
  counterparty: string;
  volumeUsdc: number;
  countedUsdc: number;
  dwellEpochs: number;
  role: PnccPairRole;
  credit: number;
  voided: boolean;
}

export interface PnccResult {
  /** Sum of concave pair credits, in USDC equivalent standing units. */
  standingUsdc: number;
  /** Counted qualifying bills (A1 weighted after a fault) plus capped dust. */
  qualifyingSettledBills: number;
  cleanEpochs: number;
  countedCounterparties: number;
  verifiedPairs: number;
  guestPairs: number;
  endorserGateOpen: boolean;
  faultActive: boolean;
  rehabNEff: number;
  erc20LedgeredUsdc: number;
  pairs: PnccPair[];
}

/** Amendment A1: stake proportional rehabilitation step in [0, 1]. */
export function stakeProportionalRehabStep(vBill: number, vLastFault: number): number {
  const b = Number.isFinite(vBill) && vBill > 0 ? vBill : 0;
  const f = Number.isFinite(vLastFault) && vLastFault > 0 ? vLastFault : 0;
  return Math.min(1, b / Math.max(REHAB_FAULT_FLOOR_USDC, f));
}

/** Concave per pair credit v0 * ln(1 + V / v0). */
export function pnccPairCredit(volumeUsdc: number, v0: number = PNCC_V0_USDC): number {
  if (!Number.isFinite(volumeUsdc) || volumeUsdc <= 0) return 0;
  return v0 * Math.log1p(volumeUsdc / v0);
}

interface PairAccumulator {
  volume: number;
  epochs: Set<number>;
  bills: Array<{ amount: number; epoch: number | null; settledAt: number | null }>;
  dust: Map<string, number>;
}

export function evaluatePnccStanding(
  subject: string,
  ledger: readonly PnccLedgerEntry[],
  opts: PnccOptions = {},
): PnccResult {
  const w = subject.toLowerCase();
  const verifiedSet = opts.verifiedCounterparties ?? new Set<string>();
  const endorsers = opts.endorserBandOrders ?? new Map<string, number>();

  // 1) Dedupe by billId (largest amount wins, known timestamp preferred).
  const byBill = new Map<string, PnccLedgerEntry>();
  let erc20LedgeredUsdc = 0;
  for (const e of ledger) {
    const id = String(e.billId ?? "").toLowerCase();
    const amt = Number.isFinite(e.amountUsdc) ? e.amountUsdc : 0;
    const payer = String(e.payer ?? "").toLowerCase();
    const payee = String(e.payee ?? "").toLowerCase();
    if (!id || amt <= 0 || !payer || !payee || payer === payee) continue;
    if (payer !== w && payee !== w) continue;
    if (e.kind === "erc20") {
      erc20LedgeredUsdc += amt;
      continue;
    }
    const prev = byBill.get(id);
    if (
      !prev ||
      amt > prev.amountUsdc ||
      (amt === prev.amountUsdc && prev.settledAt === null && e.settledAt !== null)
    ) {
      byBill.set(id, { billId: id, payer, payee, amountUsdc: amt, settledAt: e.settledAt ?? null });
    }
  }

  // 2) Accumulate per identity key (PoH nullifier when provided, else lowercase wallet).
  const nullifiers = opts.counterpartyNullifiers ?? new Map<string, string>();
  const identityOf = (cp: string): string => {
    const n = nullifiers.get(cp);
    return n && n.trim().length > 0 ? `nullifier:${n.trim().toLowerCase()}` : cp;
  };
  const verifiedKeys = new Set<string>();
  for (const v of verifiedSet) verifiedKeys.add(identityOf(v.toLowerCase()));
  const pairs = new Map<string, PairAccumulator>();
  for (const b of byBill.values()) {
    const other = identityOf(b.payer === w ? b.payee : b.payer);
    let acc = pairs.get(other);
    if (!acc) {
      acc = { volume: 0, epochs: new Set(), bills: [], dust: new Map() };
      pairs.set(other, acc);
    }
    const epoch = epochBucket(b.settledAt);
    if (b.amountUsdc >= MIN_QUALIFYING_SETTLEMENT_USDC) {
      const capped = Math.min(b.amountUsdc, PNCC_PER_BILL_CAP_USDC);
      acc.volume += capped;
      if (epoch !== null) acc.epochs.add(epoch);
      acc.bills.push({ amount: capped, epoch, settledAt: b.settledAt });
    } else {
      const key = String(epoch ?? "unknown");
      acc.dust.set(key, (acc.dust.get(key) ?? 0) + 1);
    }
  }

  // 3) Faults: latest fault drives A1 rehab and the H = 4 pair void window.
  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  let lastFault: PnccFault | null = null;
  for (const f of opts.faults ?? []) {
    if (!f || !Number.isFinite(f.amountUsdc) || f.amountUsdc <= 0) continue;
    const at = f.at ?? null;
    if (
      !lastFault ||
      (at ?? Number.NEGATIVE_INFINITY) > (lastFault.at ?? Number.NEGATIVE_INFINITY) ||
      (at === lastFault.at && f.amountUsdc > lastFault.amountUsdc)
    ) {
      lastFault = { counterparty: f.counterparty ?? null, amountUsdc: f.amountUsdc, at };
    }
  }
  const faultEpoch = lastFault ? epochBucket(lastFault.at) : null;
  const nowEpoch = epochBucket(nowSec);
  const faultActive =
    lastFault !== null &&
    (faultEpoch === null || nowEpoch === null || nowEpoch - faultEpoch < PNCC_PAIR_VOID_EPOCHS);

  // 4) Classify pairs (order invariant: sorted by volume desc, address asc).
  const sorted = [...pairs.entries()].sort((a, b) =>
    b[1].volume !== a[1].volume ? b[1].volume - a[1].volume : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
  );
  const out: PnccPair[] = [];
  let guestBudget = PNCC_GUEST_TOTAL_CAP_USDC;
  let guestPairs = 0;
  let verifiedPairs = 0;
  let maxEndorserOrder = 0;
  for (const [cp, acc] of sorted) {
    const dwell = acc.epochs.size;
    const endorserOrder = endorsers.get(cp) ?? 0;
    const voided = faultActive && endorserOrder >= PNCC_ENDORSER_MIN_BAND_ORDER;
    let role: PnccPairRole = "excluded";
    let counted = 0;
    if (!voided && acc.volume > 0) {
      if ((verifiedSet.has(cp) || verifiedKeys.has(cp)) && dwell >= PNCC_MIN_DWELL_EPOCHS) {
        role = "verified";
        counted = acc.volume;
        verifiedPairs += 1;
      } else if (guestPairs < PNCC_MAX_GUEST_COUNTERPARTIES && guestBudget > 0) {
        role = "guest";
        counted = Math.min(acc.volume, guestBudget);
        guestBudget -= counted;
        guestPairs += 1;
      }
    }
    if (role !== "excluded" && endorserOrder > maxEndorserOrder) maxEndorserOrder = endorserOrder;
    out.push({
      counterparty: cp,
      volumeUsdc: Math.round(acc.volume * 100) / 100,
      countedUsdc: Math.round(counted * 100) / 100,
      dwellEpochs: dwell,
      role,
      credit: Math.round(pnccPairCredit(counted) * 100) / 100,
      voided,
    });
  }

  // 5) Qualifying bills, epochs and A1 weighted rehab over counted pairs.
  // Post fault bills earn min(1, V_bill / max(25, V_fault)) units until one
  // full fault sized unit of stake has settled (rehab closed), then count 1.
  // Bills are walked in canonical time order so the result is order invariant.
  let billUnits = 0;
  let rehabNEff = 0;
  let dustCredits = 0;
  const epochs = new Set<number>();
  const counted: Array<{ cp: string; amount: number; epoch: number | null; settledAt: number | null }> = [];
  for (const p of out) {
    if (p.role === "excluded") continue;
    const acc = pairs.get(p.counterparty)!;
    for (const b of acc.bills) counted.push({ cp: p.counterparty, ...b });
    for (const n of acc.dust.values()) {
      dustCredits += Math.min(n, FRACTIONAL_CREDIT_CAP_PER_PAIR_PER_EPOCH);
    }
  }
  counted.sort((a, b) => {
    const ta = a.settledAt ?? Number.POSITIVE_INFINITY;
    const tb = b.settledAt ?? Number.POSITIVE_INFINITY;
    if (ta !== tb) return ta - tb;
    if (a.amount !== b.amount) return b.amount - a.amount;
    return a.cp < b.cp ? -1 : a.cp > b.cp ? 1 : 0;
  });
  for (const b of counted) {
    if (b.epoch !== null) epochs.add(b.epoch);
    const afterFault =
      lastFault !== null &&
      (lastFault.at === null || b.settledAt === null || b.settledAt >= lastFault.at);
    if (afterFault && rehabNEff < 1) {
      const step = stakeProportionalRehabStep(b.amount, lastFault!.amountUsdc);
      billUnits += step;
      rehabNEff += step;
    } else {
      billUnits += 1;
    }
  }
  // Dust never rehabilitates an active fault (A1: $0.50 splits earn zero).
  // Shared concave guest-pool credit: pool all guest volume before applying
  // v0 * ln(1 + V_guest / v0) so k unverified Sybils can never beat 1 honest pair.
  const guestEntries = out.filter((p) => p.role === "guest" && p.countedUsdc > 0);
  if (guestEntries.length > 1) {
    const totalGuestVol = Math.min(
      PNCC_GUEST_TOTAL_CAP_USDC,
      guestEntries.reduce((s, p) => s + p.countedUsdc, 0),
    );
    const pooledCredit = Math.round(pnccPairCredit(totalGuestVol) * 100) / 100;
    let assigned = 0;
    guestEntries.forEach((p, idx) => {
      if (idx === guestEntries.length - 1) {
        p.credit = Math.max(0, Math.round((pooledCredit - assigned) * 100) / 100);
      } else {
        const share = Math.round(pooledCredit * (p.countedUsdc / totalGuestVol) * 100) / 100;
        p.credit = share;
        assigned += share;
      }
    });
  }
  const dustUnits = faultActive ? 0 : FRACTIONAL_CREDIT_BILL_UNITS * dustCredits;
  const standingUsdc = out.reduce((sum, p) => sum + p.credit, 0);
  const countedGuestDiversity = guestPairs > 0 ? 1 : 0;

  return {
    standingUsdc: Math.round(standingUsdc * 100) / 100,
    qualifyingSettledBills: Math.floor(billUnits + dustUnits + 1e-9),
    cleanEpochs: epochs.size,
    countedCounterparties: verifiedPairs + countedGuestDiversity,
    verifiedPairs,
    guestPairs,
    endorserGateOpen: maxEndorserOrder >= PNCC_ENDORSER_MIN_BAND_ORDER,
    faultActive,
    rehabNEff: Math.round(rehabNEff * 1000) / 1000,
    erc20LedgeredUsdc: Math.round(erc20LedgeredUsdc * 100) / 100,
    pairs: out,
  };
}

// ---------------------------------------------------------------------------
// HBS_Pass3.01 Section 3.2: Hodge decomposition helper. Splits a directed
// flow graph into a gradient (acyclic, potential driven) part and a residual
// circulation (rings, wash loops). Plain TS conjugate gradient on the graph
// Laplacian with sorted nodes and a mean zero gauge, so results are permutation
// invariant. Callers credit only the gradient part of a flow.
// ---------------------------------------------------------------------------

export interface HodgeEdge {
  from: string;
  to: string;
  amount: number;
}

export interface HodgeResult {
  potentials: Record<string, number>;
  /** Per input edge: gradient part (potential difference) and residual part. */
  edges: Array<{ from: string; to: string; amount: number; gradient: number; residual: number }>;
  /** Total absolute residual flow, the circulation mass rings carry. */
  circulation: number;
  /** Share of total absolute flow that is circulation, in [0, 1]. */
  residualRatio: number;
  /** Per node net inflow of the residual part (near zero by construction). */
  residualInflow: Record<string, number>;
}

export function hodgeResidualDag(input: readonly HodgeEdge[], iterations = 200): HodgeResult {
  // Canonicalize: merge parallel edges into one signed flow per unordered pair.
  const flow = new Map<string, number>(); // key "a|b" with a < b, positive a -> b
  for (const e of input) {
    const a = String(e.from ?? "").toLowerCase();
    const b = String(e.to ?? "").toLowerCase();
    const amt = Number.isFinite(e.amount) ? e.amount : 0;
    if (!a || !b || a === b || amt === 0) continue;
    const [lo, hi, sign] = a < b ? [a, b, 1] : [b, a, -1];
    const key = `${lo}|${hi}`;
    flow.set(key, (flow.get(key) ?? 0) + sign * amt);
  }
  const nodes = [...new Set([...flow.keys()].flatMap((k) => k.split("|")))].sort();
  const idx = new Map(nodes.map((n, i) => [n, i] as const));
  const n = nodes.length;
  const keys = [...flow.keys()].sort();
  const adj: Array<Array<number>> = nodes.map(() => []);
  const div = new Array<number>(n).fill(0); // divergence: outflow minus inflow
  for (const k of keys) {
    const [lo, hi] = k.split("|");
    const i = idx.get(lo)!;
    const j = idx.get(hi)!;
    adj[i].push(j);
    adj[j].push(i);
    const f = flow.get(k)!;
    div[i] += f;
    div[j] -= f;
  }
  // Solve L p = div (gradient flow i -> j equals p_i minus p_j), mean zero gauge.
  const lap = (x: number[]): number[] =>
    x.map((xi, i) => adj[i].reduce((s, j) => s + (xi - x[j]), 0));
  const p = new Array<number>(n).fill(0);
  const meanDiv = n > 0 ? div.reduce((s, v) => s + v, 0) / n : 0;
  const r = div.map((v) => v - meanDiv);
  let d = [...r];
  let rr = r.reduce((s, v) => s + v * v, 0);
  for (let it = 0; it < iterations && rr > 1e-18; it += 1) {
    const ld = lap(d);
    const dld = d.reduce((s, v, i) => s + v * ld[i], 0);
    if (dld <= 1e-18) break;
    const alpha = rr / dld;
    for (let i = 0; i < n; i += 1) {
      p[i] += alpha * d[i];
      r[i] -= alpha * ld[i];
    }
    const rrNew = r.reduce((s, v) => s + v * v, 0);
    const beta = rrNew / rr;
    rr = rrNew;
    d = r.map((v, i) => v + beta * d[i]);
  }
  const meanP = n > 0 ? p.reduce((s, v) => s + v, 0) / n : 0;
  const pot = p.map((v) => v - meanP);
  const round = (v: number) => Math.round(v * 1e6) / 1e6;
  const potentials: Record<string, number> = {};
  nodes.forEach((nd, i) => {
    potentials[nd] = round(pot[i]);
  });
  const residualInflow: Record<string, number> = Object.fromEntries(nodes.map((nd) => [nd, 0]));
  let circulation = 0;
  let total = 0;
  const edges = input
    .filter((e) => e && e.from && e.to && String(e.from).toLowerCase() !== String(e.to).toLowerCase())
    .map((e) => {
      const a = String(e.from).toLowerCase();
      const b = String(e.to).toLowerCase();
      const amt = Number.isFinite(e.amount) ? e.amount : 0;
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const merged = flow.get(`${lo}|${hi}`) ?? 0;
      const gradMerged = pot[idx.get(lo)!] - pot[idx.get(hi)!];
      // Attribute the merged decomposition to this edge pro rata.
      const share = merged !== 0 ? (a < b ? amt : -amt) / merged : 0;
      const gradient = round(gradMerged * share);
      const residual = round(amt - gradient);
      return { from: a, to: b, amount: amt, gradient, residual };
    });
  for (const k of keys) {
    const [lo, hi] = k.split("|");
    const f = flow.get(k)!;
    const g = pot[idx.get(lo)!] - pot[idx.get(hi)!];
    const res = f - g;
    circulation += Math.abs(res);
    total += Math.abs(f);
    residualInflow[hi] = round(residualInflow[hi] + res);
    residualInflow[lo] = round(residualInflow[lo] - res);
  }
  return {
    potentials,
    edges,
    circulation: round(circulation),
    residualRatio: total > 0 ? round(Math.min(1, circulation / total)) : 0,
    residualInflow,
  };
}

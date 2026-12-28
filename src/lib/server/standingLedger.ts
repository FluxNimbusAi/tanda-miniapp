// HBS_Pass3.12 (card t_9d121395): shared PNCC standing ledger. Consumed by
// BOTH /api/hbs-standing and /api/badge/[wallet] so the two surfaces derive
// standing from the exact same pair ledger (contract parity, Harley catch).
// Pure snapshot decode, zero I/O. Builds settled flows in BOTH directions:
//   * settlement with a payer: the pair is (payer, bill creator) whenever the
//     subject is one of the two; seat to seat flows are never attributed.
//   * settlement without a payer (live snapshot shape): the creator pairs
//     with each non creator seat at total / seats, and a seat pairs with the
//     creator at the same per seat share.
//   * optional ERC20 token_transfers are ledgered as kind "erc20" for flow
//     accounting only; they never earn PNCC standing.

import type { Snapshot } from "@/lib/snapshot";
import {
  MIN_QUALIFYING_SETTLEMENT_USDC,
  PNCC_MIN_DWELL_EPOCHS,
  epochBucket,
  evaluatePnccStanding,
  evaluateWashGuard,
  normalizeEpochSeconds,
  stripDirectedCycles,
  type PnccFault,
  type PnccLedgerEntry,
  type PnccResult,
} from "@/lib/server/standingWashGuard";

const ADDR_RE = /^0x[a-f0-9]{40}$/;
export const PNCC_MAX_VERIFICATION_CANDIDATES = 15;

function lc(x: unknown): string {
  return String(x ?? "").toLowerCase();
}

function billSeats(bill: Snapshot["bills"][number]): string[] {
  const creator = lc(bill.creator);
  const seats = new Set<string>();
  for (const leg of bill.legs ?? []) {
    const who = lc(leg.who);
    if (ADDR_RE.test(who) && who !== creator) seats.add(who);
  }
  return [...seats].sort();
}

/** Settled pair ledger for one subject, both directions, deduped by bill id. */
export function buildStandingLedger(
  snapshot: Snapshot | null | undefined,
  subject: string,
): PnccLedgerEntry[] {
  if (!snapshot) return [];
  const w = subject.toLowerCase();
  const billsById = new Map<string, Snapshot["bills"][number]>();
  for (const b of snapshot.bills ?? []) billsById.set(lc(b.bill_address), b);
  const out: PnccLedgerEntry[] = [];
  for (const s of snapshot.settlements ?? []) {
    if (!s || s.refunded) continue;
    const bid = lc(s.bill_id);
    const bill = billsById.get(bid);
    if (!bid || !bill) continue;
    const units = Number(s.total_amount ?? s.amount_units ?? 0);
    if (!Number.isFinite(units) || units <= 0) continue;
    const total = units / 1e6;
    const settledAt = normalizeEpochSeconds(s.settled_at ?? s.fully_confirmed_at ?? s.confirmed_at);
    const creator = lc(bill.creator);
    const payer = lc(s.payer);
    if (ADDR_RE.test(payer) && payer !== creator) {
      if (w !== payer && w !== creator) continue;
      out.push({ billId: bid, payer, payee: creator, amountUsdc: total, settledAt, kind: "bill" });
      continue;
    }
    const seats = billSeats(bill);
    if (seats.length === 0) continue;
    const share = total / seats.length;
    if (w === creator) {
      for (const seat of seats) {
        out.push({ billId: `${bid}:${seat}`, payer: seat, payee: creator, amountUsdc: share, settledAt, kind: "bill" });
      }
    } else if (seats.includes(w)) {
      out.push({ billId: `${bid}:${w}`, payer: w, payee: creator, amountUsdc: share, settledAt, kind: "bill" });
    }
  }
  const transfers = snapshot.token_transfers ?? [];
  for (const t of transfers) {
    const from = lc(t?.from);
    const to = lc(t?.to);
    if (!ADDR_RE.test(from) || !ADDR_RE.test(to) || (from !== w && to !== w)) continue;
    const units = Number(t.amount_units ?? 0);
    if (!Number.isFinite(units) || units <= 0) continue;
    out.push({
      billId: `erc20:${lc(t.tx_hash)}:${t.log_index ?? 0}`,
      payer: from,
      payee: to,
      amountUsdc: units / 1e6,
      settledAt: normalizeEpochSeconds(t.at),
      kind: "erc20",
    });
  }
  return out;
}

/**
 * Behavioral band proxy for an endorser (B1 = 1 ... B5 = 5), derived from
 * the endorser's own snapshot ledger: qualifying bills, known epochs and
 * distinct partners against the canonical HBS band minimums. Qualitative
 * gate input only; never a published score.
 */
/**
 * 2-hop induced bill settlement subgraph around `subject` (1-hop edges plus
 * closing chords (u, v) among N1(subject)), enabling k >= 3 cycle stripping
 * before slicing back to subject-incident edges.
 */
export function buildTwoHopBillSubgraph(
  snapshot: Snapshot | null | undefined,
  subject: string,
): PnccLedgerEntry[] {
  if (!snapshot) return [];
  const w = subject.toLowerCase();
  const billsById = new Map<string, Snapshot["bills"][number]>();
  for (const b of snapshot.bills ?? []) billsById.set(lc(b.bill_address), b);
  const allEdges: PnccLedgerEntry[] = [];
  const neighbors = new Set<string>([w]);
  for (const s of snapshot.settlements ?? []) {
    if (!s || s.refunded) continue;
    const bid = lc(s.bill_id);
    const bill = billsById.get(bid);
    if (!bid || !bill) continue;
    const units = Number(s.total_amount ?? s.amount_units ?? 0);
    if (!Number.isFinite(units) || units <= 0) continue;
    const total = units / 1e6;
    const settledAt = normalizeEpochSeconds(s.settled_at ?? s.fully_confirmed_at ?? s.confirmed_at);
    const creator = lc(bill.creator);
    const payer = lc(s.payer);
    if (ADDR_RE.test(payer) && payer !== creator) {
      allEdges.push({ billId: bid, payer, payee: creator, amountUsdc: total, settledAt, kind: "bill" });
      if (payer === w) neighbors.add(creator);
      if (creator === w) neighbors.add(payer);
      continue;
    }
    const seats = billSeats(bill);
    if (seats.length === 0) continue;
    const share = total / seats.length;
    for (const seat of seats) {
      allEdges.push({ billId: `${bid}:${seat}`, payer: seat, payee: creator, amountUsdc: share, settledAt, kind: "bill" });
      if (creator === w) neighbors.add(seat);
      if (seat === w) neighbors.add(creator);
    }
  }
  return allEdges.filter((e) => neighbors.has(e.payer) && neighbors.has(e.payee));
}

export function endorserBandOrderFromSnapshot(
  snapshot: Snapshot | null | undefined,
  wallet: string,
): number {
  const w = wallet.toLowerCase();
  const twoHop = buildTwoHopBillSubgraph(snapshot, w);
  const { surviving } = stripDirectedCycles(
    twoHop.map((e) => ({ billId: e.billId, payer: e.payer, payee: e.payee, amountUsdc: e.amountUsdc, settledAt: e.settledAt })),
  );
  const ledger = surviving.filter((e) => e.payer === w || e.payee === w);
  let bills = 0;
  const epochs = new Set<number>();
  const partners = new Set<string>();
  for (const e of ledger) {
    if (e.amountUsdc < MIN_QUALIFYING_SETTLEMENT_USDC) continue;
    bills += 1;
    const ep = epochBucket(e.settledAt);
    if (ep !== null) epochs.add(ep);
    partners.add(e.payer === w ? e.payee : e.payer);
  }
  const mins: Array<[number, number, number, number]> = [
    [5, 60, 16, 15],
    [4, 25, 8, 8],
    [3, 10, 4, 4],
    [2, 3, 2, 2],
  ];
  for (const [order, b, ep, cp] of mins) {
    if (bills >= b && epochs.size >= ep && partners.size >= cp) return order;
  }
  return 1;
}

/** Dwell eligible counterparties worth a server side verification lookup. */
export function pnccVerificationCandidates(
  ledger: readonly PnccLedgerEntry[],
  subject: string,
  max = PNCC_MAX_VERIFICATION_CANDIDATES,
): string[] {
  const w = subject.toLowerCase();
  const vol = new Map<string, number>();
  const ep = new Map<string, Set<number>>();
  for (const e of ledger) {
    if (e.kind === "erc20" || e.amountUsdc < MIN_QUALIFYING_SETTLEMENT_USDC) continue;
    const cp = e.payer === w ? e.payee : e.payer;
    vol.set(cp, (vol.get(cp) ?? 0) + e.amountUsdc);
    const b = epochBucket(e.settledAt);
    if (b !== null) {
      if (!ep.has(cp)) ep.set(cp, new Set());
      ep.get(cp)!.add(b);
    }
  }
  return [...vol.entries()]
    .filter(([cp]) => (ep.get(cp)?.size ?? 0) >= PNCC_MIN_DWELL_EPOCHS)
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0] < b[0] ? -1 : 1))
    .slice(0, max)
    .map(([cp]) => cp);
}

/** Endorser band orders for every counterparty in the subject's ledger. */
export function endorserBandOrders(
  snapshot: Snapshot | null | undefined,
  ledger: readonly PnccLedgerEntry[],
  subject: string,
): Map<string, number> {
  const w = subject.toLowerCase();
  const out = new Map<string, number>();
  for (const e of ledger) {
    if (e.kind === "erc20") continue;
    const cp = e.payer === w ? e.payee : e.payer;
    if (!out.has(cp)) out.set(cp, endorserBandOrderFromSnapshot(snapshot, cp));
  }
  return out;
}

/**
 * Resolve server side verification for PNCC candidates in parallel under one
 * overall deadline. Any failure or timeout counts the pair as a guest
 * (fail closed: an outage never verifies a counterparty).
 */
export async function resolveVerifiedCounterparties(
  candidates: readonly string[],
  resolve: (wallet: string) => Promise<{ verified: boolean; stickyQuarantined: boolean }>,
  deadlineMs = 2500,
): Promise<Set<string>> {
  const verified = new Set<string>();
  if (candidates.length === 0) return verified;
  const work = Promise.all(
    candidates.map(async (cp) => {
      try {
        const r = await resolve(cp);
        if (r.verified && !r.stickyQuarantined) verified.add(cp);
      } catch {
        /* fail closed */
      }
    }),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    work,
    new Promise<void>((res) => {
      timer = setTimeout(res, deadlineMs);
    }),
  ]);
  if (timer) clearTimeout(timer);
  return new Set(verified);
}

export interface SharedStandingInputs {
  /** True when the snapshot carries a settled pair ledger for the subject. */
  hasLedger: boolean;
  settledBills: number;
  cleanEpochs: number;
  counterparties: number;
  standingUsdc: number;
  endorserGateOpen: boolean | undefined;
  /** Qualitative concave pair credits, fed to the v2 engine diversity input. */
  pairCredits: number[];
  pncc: PnccResult | null;
  washCycleCancelledUsdc: number;
}

/**
 * Single derivation of band inputs shared by /api/hbs-standing and
 * /api/badge/[wallet]. PNCC tightens, never loosens: every input is the
 * minimum of the PNCC view and the 4 epoch cycle cancelled wash guard view
 * over the SAME both direction ledger.
 */
export async function deriveSharedStandingInputs(
  snapshot: Snapshot | null | undefined,
  subject: string,
  resolveVerified: (wallet: string) => Promise<{ verified: boolean; stickyQuarantined: boolean }>,
  opts: { faults?: readonly PnccFault[]; nowSec?: number; deadlineMs?: number } = {},
): Promise<SharedStandingInputs> {
  const w = subject.toLowerCase();
  const ledger = buildStandingLedger(snapshot, w);
  const billLedger = ledger.filter((e) => e.kind !== "erc20");
  if (billLedger.length === 0) {
    return {
      hasLedger: false,
      settledBills: 0,
      cleanEpochs: 0,
      counterparties: 0,
      standingUsdc: 0,
      endorserGateOpen: undefined,
      pairCredits: [],
      pncc: null,
      washCycleCancelledUsdc: 0,
    };
  }
  // Door-B 2-hop 4-epoch wash strip: cancel k >= 3 closed rings across closing chords BEFORE slicing to subject edges.
  const twoHopBills = buildTwoHopBillSubgraph(snapshot, w);
  const twoHopWashInput = twoHopBills.map((e) => ({
    billId: e.billId,
    payer: e.payer,
    payee: e.payee,
    amountUsdc: e.amountUsdc,
    settledAt: e.settledAt,
  }));
  const stripped = stripDirectedCycles(twoHopWashInput);
  const strippedSubjectBills: PnccLedgerEntry[] = stripped.surviving
    .filter((e) => e.payer === w || e.payee === w)
    .map((e) => ({ ...e, kind: "bill" as const }));
  const erc20Only = ledger.filter((e) => e.kind === "erc20");
  const candidates = pnccVerificationCandidates(strippedSubjectBills, w);
  const verifiedCounterparties = await resolveVerifiedCounterparties(
    candidates,
    resolveVerified,
    opts.deadlineMs ?? 2500,
  );
  const pncc = evaluatePnccStanding(w, [...strippedSubjectBills, ...erc20Only], {
    verifiedCounterparties,
    endorserBandOrders: endorserBandOrders(snapshot, strippedSubjectBills, w),
    faults: opts.faults,
    nowSec: opts.nowSec,
  });
  const wash = evaluateWashGuard(w, twoHopWashInput);
  return {
    hasLedger: true,
    settledBills: Math.min(pncc.qualifyingSettledBills, wash.qualifyingSettledBills),
    cleanEpochs: Math.min(pncc.cleanEpochs, wash.cleanEpochs),
    counterparties: Math.min(pncc.countedCounterparties, Math.floor(wash.effectiveCounterparties)),
    standingUsdc: Math.max(0, Math.round(Math.min(pncc.standingUsdc, wash.netVolumeUsdc))),
    endorserGateOpen: pncc.endorserGateOpen,
    pairCredits: pncc.pairs.filter((p) => p.role !== "excluded").map((p) => p.credit),
    pncc,
    washCycleCancelledUsdc: wash.cycleCancelledUsdc,
  };
}

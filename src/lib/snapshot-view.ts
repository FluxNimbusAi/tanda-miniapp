import { feedSortKey } from "./feedSelector";

/** L1b: snapshot created_at arrives as ISO string; rows need epoch seconds. */
const dateKey = (x: unknown): number => {
  const n = typeof x === "string" ? Date.parse(x) / 1000 : Number(x);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
// S29K snapshot wiring (Flux directive T-002, 2026-11-29): the read model that
// turns the cron-walker snapshot into route-shaped rows. Two decode traps fixed:
//   (1) mapper renames bill_address -> bill_id so routes/goldens share one key;
//   (2) payee legs[] decode — a payee is only visible through legs[], since the
//       seed carries creator-only creators (snapshots seed 34ba9e3, bills=7).
// Pure module: no fetch here; routes keep their proxy-first + local sqlite lanes.
import type { Snapshot } from "./snapshot";

// Seed-status remap (Fix-2 t_f2c0b2e6): the cron-walker seed carries raw
// "success" for executed bills; the app vocabulary is lifecycle states, so the
// view layer normalizes on read — never a rewrite of the seed file.
export function normalizeStatus(status: string): string {
  return status === "success" ? "executed" : status;
}

// UX-TRUST §6: `counterparty` rides the row (wallet of the other side) so
// Home/dashboard can resolve a @handle instead of showing a bare bill address.
export type ViewRow = { bill_id: string; status: string; block?: number; counterparty?: string }; // L1b: recency key rides the row

export function billRows(snapshot: Snapshot): Array<ViewRow & { creator: string }> {
  const settleKeyByBill = new Map<string, number>();
  for (const s of snapshot.settlements ?? []) {
    const raw = s as { bill_id: string; settled_at?: string | null; block?: number | string | null };
    const billId = raw.bill_id.toLowerCase();
    const key = dateKey(raw.settled_at) || (Number(raw.block ?? 0) || 0);
    const prev = settleKeyByBill.get(billId) ?? 0;
    if (key > prev) settleKeyByBill.set(billId, key);
  }
  return snapshot.bills.map((b) => {
    const raw = b as typeof b & { settled_at?: string | null };
    const billId = b.bill_address.toLowerCase();
    const status = normalizeStatus(b.status);
    const block =
      dateKey(b.created_at) ||
      dateKey(raw.settled_at) ||
      (settleKeyByBill.get(billId) ?? 0) ||
      (status === "refunded" ? 1 : 0);
    return {
      bill_id: billId,
      status,
      creator: b.creator.toLowerCase(),
      block, // L1b: render window sorts on this, not on hex
    };
  });
}

// Payee decode: legs[] is the only place a payee appears on the snapshot lane.
// PROD-RUNG-LADDER (t_77fd2d28): the rung must not stop at seat-join. House
// lifecycle precedence (settles/route.ts, Explorer ladder) is
// refunded > executed > fully_confirmed > initiated/joined — a payee leg on a
// bill with settlement rows surfaces the settlement status, not "joined".
// View layer only: never a rewrite of the seed file.
export function billsForPayee(snapshot: Snapshot, wallet: string): Array<ViewRow> {
  const want = wallet.toLowerCase();
  return snapshot.bills
    .filter((b) => b.legs.some((l) => l.who.toLowerCase() === want))
    .map((b) => {
      const billId = b.bill_address.toLowerCase();
      const settlements = snapshot.settlements.filter(
        (s) => String(s.bill_id ?? "").toLowerCase() === billId,
      );
      const other =
        b.creator.toLowerCase() !== want
          ? b.creator.toLowerCase()
          : b.legs.map((l) => l.who.toLowerCase()).find((w) => w !== want);
      // When no settlement row exists, preserve `refunded` parent state
      // (`success` deploy receipts still represent the seat-join rung `joined`).
      if (settlements.length === 0) {
        const status = normalizeStatus(b.status) === "refunded" ? "refunded" : "joined";
        return { bill_id: billId, status, block: dateKey(b.created_at), counterparty: other };
      }
      let status = normalizeStatus(b.status);
      if (settlements.some((s) => s.refunded)) status = "refunded";
      else status = "executed";
      return { bill_id: billId, status, block: dateKey(b.created_at), counterparty: other };
    });
}

// U7A (owner 12-14): My Splits must ALSO see the CREATOR's own bills —
// snapshot seed rows whose legs[] omit a `created` leg left the creator
// invisible on the snapshot lane. Same decode, wider membership: legs[]
// match OR creator match. billsForPayee's documented contract (and its
// golden pin) stays untouched.
export function billsForUser(
  snapshot: Snapshot,
  wallet: string,
): Array<ReturnType<typeof billsForPayee>[number]> {
  const direct = billsForPayee(snapshot, wallet);
  const want = wallet.toLowerCase();
  const seen = new Set(direct.map((r) => r.bill_id));
  const extra: Array<ReturnType<typeof billsForPayee>[number]> = [];
  for (const b of snapshot.bills) {
    if (b.creator.toLowerCase() !== want) continue;
    const billId = b.bill_address.toLowerCase();
    if (seen.has(billId)) continue;
    seen.add(billId);
    const other = b.legs.map((l) => l.who.toLowerCase()).find((w) => w !== want);
    extra.push({
      bill_id: billId,
      status: normalizeStatus(b.status) === "refunded" ? "refunded" : "created",
      block: dateKey(b.created_at),
      counterparty: other,
    });
  }
  return [...direct, ...extra];
}

// Fix-2 (t_f2c0b2e6): settlement rows for the /proofs chain rung — real seed
// rows only, no fabricated timestamps or statuses. Latest settlement wins per
// house precedence; amounts stay in units until the UI formats them.
export type SnapshotSettlementRow = {
  bill_id: string;
  settlement_id: number | null;
  amount_units: number;
  tx_hash: string;
  settled_at: number | null;
  // OWNER CHROME AUDIT (2026-12-04): 'Paid out' pill needs the claim progress
  // the snapshot already carries — optional so older seeds still typecheck.
  claimed_amount?: number;
  total_amount?: number;
  // P0-480-FIX (Flux 2026-12-04): the settlement's token, joined from its parent
  // bill row (the snapshot settlements array carries no token field). Without it
  // the Explorer card formats every child with the feed token and prints raw
  // base units for 18-dec WLD under a USDC-context feed.
  token: string | null;
};

export function settlementRows(snapshot: Snapshot): Array<SnapshotSettlementRow> {
  // P0-480-FIX (Flux 2026-12-04): join each settlement to its parent bill's token
  // (the snapshot settlements array carries no token field). Consumers format per
  // row through the canonical formatter; without this a 18-dec WLD settlement
  // under a USDC-context feed printed raw base units.
  const billTokens = new Map<string, string>(
    snapshot.bills.map((b) => [b.bill_address.toLowerCase(), b.token]),
  );
  return snapshot.settlements.map((s) => ({
    bill_id: s.bill_id.toLowerCase(),
    settlement_id: s.settlement_id ?? null,
    // FIX-5: seed settlements carry total_amount, not amount_units — the
    // em-dash column was a key mismatch, not a null value.
    amount_units: s.amount_units ?? s.total_amount,
    tx_hash: s.tx_hash,
    settled_at: s.settled_at ?? null,
    claimed_amount: s.claimed_amount,
    total_amount: s.total_amount,
    token: billTokens.get(s.bill_id.toLowerCase()) ?? null,
  }));
}
// S29E chain-fallback rung for /api/claims (Flux directive 2026-11-30): when the
// indexer DB is unavailable on the hosted lane, the snapshot carries just enough
// to answer honestly. A grantee holding a payee leg on a SETTLED bill with no
// recorded settlement tx from that wallet = open claim slot (the seat paid in,
// nothing pulled out yet). Honest-math rule holds: unclaimed_units is the
// BILL-LEVEL pool, never a fabricated per-seat payout; settled_at is null here
// because the snapshot carries no settlement timestamps. Deterministic ordering
// mirrors claimSweep.compareRows (bill lex, then leg index as settlement proxy).
export type ClaimViewRow = {
  bill: string;
  settlement_id: number;
  unclaimed_units: number;
  settled_at: number | null;
};

export function claimsForPayee(snapshot: Snapshot, wallet: string): Array<ClaimViewRow> {
  const want = wallet.toLowerCase();
  const rows: ClaimViewRow[] = [];
  for (const b of snapshot.bills) {
    // Fix-2 (t_f2c0b2e6): honest-math rule reads lifecycle state, so the seed's
    // raw walker status ("success") must normalize here too — same remap as billRows.
    if (normalizeStatus(b.status) !== "executed") continue;
    const bill = b.bill_address.toLowerCase();
    const payeeLegs = b.legs.filter(
      (l) => l.what === "payee" && l.who.toLowerCase() === want && l.amount_units !== null && l.amount_units > 0,
    );
    if (payeeLegs.length === 0) continue;
    const claimedRows = snapshot.settlements.filter(
      (s) => s.bill_id.toLowerCase() === bill && s.payer.toLowerCase() === want,
    );
    if (claimedRows.length >= payeeLegs.length) continue; // all seats pulled already
    // Deterministic settlement_id proxy: leg index order minus claimed count —
    // stable across runs, never fabricates which specific settlement is open.
    const firstOpenIdx = b.legs.findIndex(
      (l) => l.what === "payee" && l.who.toLowerCase() === want && l.amount_units !== null && l.amount_units > 0,
    );
    const pool = payeeLegs.reduce((a, l) => a + (l.amount_units as number), 0) -
      claimedRows.reduce((a, r) => a + r.amount_units, 0);
    if (pool <= 0) continue;
    rows.push({ bill, settlement_id: firstOpenIdx, unclaimed_units: pool, settled_at: null });
  }
  // L1b SELECTOR LAW: newest-first by the shared chronological key
rows.sort((a, c) => feedSortKey(c) - feedSortKey(a));
  return rows;
}

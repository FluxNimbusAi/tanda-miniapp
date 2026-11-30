// S29K snapshot wiring (Flux directive T-002, 2026-11-29): the read model that
// turns the cron-walker snapshot into route-shaped rows. Two decode traps fixed:
//   (1) mapper renames bill_address -> bill_id so routes/goldens share one key;
//   (2) payee legs[] decode — a payee is only visible through legs[], since the
//       seed carries creator-only creators (snapshots seed 34ba9e3, bills=7).
// Pure module: no fetch here; routes keep their proxy-first + local sqlite lanes.
import type { Snapshot } from "./snapshot";

export type ViewRow = { bill_id: string; status: string };

export function billRows(snapshot: Snapshot): Array<ViewRow & { creator: string }> {
  return snapshot.bills.map((b) => ({
    bill_id: b.bill_address.toLowerCase(),
    status: b.status,
    creator: b.creator.toLowerCase(),
  }));
}

// Payee decode: legs[] is the only place a payee appears on the snapshot lane.
export function billsForPayee(snapshot: Snapshot, wallet: string): Array<ViewRow> {
  const want = wallet.toLowerCase();
  return snapshot.bills
    .filter((b) => b.legs.some((l) => l.who.toLowerCase() === want))
    .map((b) => ({ bill_id: b.bill_address.toLowerCase(), status: "joined" }));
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
    if (b.status !== "executed") continue;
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
  rows.sort((a, c) => (a.bill < c.bill ? -1 : a.bill > c.bill ? 1 : a.settlement_id - c.settlement_id));
  return rows;
}

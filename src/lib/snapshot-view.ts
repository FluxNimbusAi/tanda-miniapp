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

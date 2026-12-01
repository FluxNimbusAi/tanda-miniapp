// FIX-5 (t_f5c0d5e9): seed snapshots carry total_amount, not amount_units —
// settlement chips rendered em-dashes from a key mismatch, not null values.
import { settlementRows } from "@/lib/snapshot-view";
import type { Snapshot } from "@/lib/snapshot";
import { describe, expect, it } from "vitest";

const snap = {
  schema: "tanda-bill-snapshot/v1", chain_id: 4801, as_of_block: 1,
  bills: [], seat_grants: [],
  settlements: [{ tx_hash: "0xaa", bill_id: "0xBB", payer: "0xc", total_amount: 60_000_00, settlement_id: 0 }],
} as unknown as Snapshot;

describe("FIX-5 settlementRows amount fallback [t_f5c0d5e9]", () => {
  const rows = settlementRows(snap);
  it("falls back amount_units -> total_amount (no em-dash rows)", () => {
    expect(rows[0].amount_units).toBe(60_000_00);
  });
});

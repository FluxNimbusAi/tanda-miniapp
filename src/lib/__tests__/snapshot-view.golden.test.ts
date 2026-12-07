// S29K golden: snapshot -> route-row mapping + payee legs[] decode. Offline fixture
// (no network): the live snapshot lane is covered by chain-direct goldens.
import { describe, expect, it } from "vitest";
import { billRows, billsForPayee, claimsForPayee, normalizeStatus, settlementRows } from "../snapshot-view";
import type { Snapshot } from "../snapshot";

const CREATOR = "0x1111111111111111111111111111111111111111";
const PAYEE = "0xdb8e84c552954862bda7e0e8cc5571356b0eddc5";

const snap: Snapshot = {
  schema: "tanda-bill-snapshot/v1",
  as_of_block: 123,
  generated_at: "2026-11-29T00:00:00Z",
  factory: "0x010872d47bd7bb001037577a15d090556bfd24c3",
  chain_id: 4801,
  bills: [
    {
      bill_address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      tx_hash: "0xdead",
      user_op_hash: null,
      creator: CREATOR,
      status: "initiated",
      token: "0xtoken",
      seat_count: 2,
      created_at: "2026-11-29T00:00:00Z",
      legs: [
        { who: CREATOR, what: "created", amount_units: null },
        { who: PAYEE.toUpperCase(), what: "payee", amount_units: 5000000 },
      ],
    },
  ],
  settlements: [],
  seat_grants: [],
};

describe("snapshot-view (S29K wiring)", () => {
  it("seed-status remap: raw 'success' normalizes to lifecycle 'executed' on read", () => {
    // Fix-2 t_f2c0b2e6: the cron-walker seed carries raw "success"; the view
    // layer normalizes without rewriting the seed file.
    const rawSeed: Snapshot = { ...snap, bills: [{ ...snap.bills[0], status: "success" }] };
    expect(normalizeStatus("success")).toBe("executed");
    expect(billRows(rawSeed)).toEqual([
      { bill_id: snap.bills[0].bill_address, status: "executed", creator: CREATOR, block: 1795910400 },
    ]);
  });
  it("bill_address -> bill_id key rename, lowercased", () => {
    const rows = billRows(snap);
    expect(rows[0].bill_id).toBe("0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
    expect(rows[0]).not.toHaveProperty("bill_address");
  });
  it("payee visible only via legs[] decode, case-insensitive", () => {
    const rows = billsForPayee(snap, PAYEE.toUpperCase());
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("joined");
    expect(billsForPayee(snap, "0x2222222222222222222222222222222222222222")).toHaveLength(0);
  });
  it("PROD-RUNG-LADDER t_77fd2d28: payee leg on a settled bill surfaces 'executed', not 'joined'", () => {
    // Live anchor: bill 0xdc44845b8152ce1891c1a3265ad428382103185d executed at
    // block 37785999 (tx 0x970900b6...), payee leg present, settlement row on
    // the snapshot lane — the rung must materialize the executed status.
    const settled: Snapshot = {
      ...snap,
      settlements: [
        {
          tx_hash: "0x970900b6e08ab09430f11188b80a2250daf7175ffd32a3ca7434f547c19375df",
          bill_id: snap.bills[0].bill_address,
          payer: CREATOR,
          amount_units: 5000000,
        },
      ],
    };
    const rows = billsForPayee(settled, PAYEE);
    expect(rows).toEqual([
      { bill_id: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", status: "executed", block: 1795910400, counterparty: CREATOR },
    ]);
    // refunded precedence still wins over executed
    const refunded: Snapshot = {
      ...settled,
      settlements: [{ ...settled.settlements[0], refunded: true }],
    };
    expect(billsForPayee(refunded, PAYEE)[0].status).toBe("refunded");
  });
});

// S29E golden: snapshot claims rung — payee leg on an executed bill with no
// settlement tx from the wallet = open claim slot; claimed seats excluded.
const snapClaim: Snapshot = {
  schema: "tanda-bill-snapshot/v1",
  as_of_block: 124,
  generated_at: "2026-11-30T00:00:00Z",
  factory: "0x010872d47bd7bb001037577a15d090556bfd24c3",
  chain_id: 4801,
  bills: [
    {
      bill_address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      tx_hash: "0xdead",
      user_op_hash: null,
      creator: CREATOR,
      status: "executed",
      token: "0xtoken",
      seat_count: 2,
      created_at: "2026-11-30T00:00:00Z",
      legs: [
        { who: CREATOR, what: "created", amount_units: null },
        { who: PAYEE, what: "payee", amount_units: 5000000 },
        { who: PAYEE.toUpperCase(), what: "payee", amount_units: 3000000 },
      ],
    },
    {
      bill_address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      tx_hash: "0xbeef",
      user_op_hash: null,
      creator: CREATOR,
      status: "initiated",
      token: "0xtoken",
      seat_count: 1,
      created_at: "2026-11-30T00:00:00Z",
      legs: [{ who: PAYEE, what: "payee", amount_units: 9000000 }],
    },
  ],
  settlements: [
    { tx_hash: "0xcafe", bill_id: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", payer: PAYEE, amount_units: 5000000 },
  ],
  seat_grants: [],
};

describe("snapshot-view claims rung (S29E)", () => {
  it("open claim slot for unclaimed payee leg on executed bill; claimed excluded", () => {
    const rows = claimsForPayee(snapClaim, PAYEE);
    expect(rows).toEqual([
      {
        bill: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        settlement_id: 1,
        unclaimed_units: 3000000,
        settled_at: null,
      },
    ]);
  });
  it("non-executed bills never yield claims (honest-math rule)", () => {
    const rows = claimsForPayee(snapClaim, CREATOR);
    expect(rows).toEqual([]);
  });

  it("settlement rows render real seed fields only (Fix-2 t_f2c0b2e6)", () => {
    // t_f2c0b2e6 golden #4: settlementRows emits exactly the seed's own fields —
    // no fabricated ids/timestamps; missing optional fields render as null.
    const rows = settlementRows(snapClaim);
    expect(rows).toEqual([
      {
        bill_id: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        settlement_id: null,
        amount_units: 5000000,
        tx_hash: "0xcafe",
        settled_at: null,
        token: "0xtoken",
        total_amount: undefined,
        claimed_amount: undefined,
      },
    ]);
  });

  it("seed-status remap on the claims fixture too (success -> executed)", () => {
    const raw = { ...snapClaim, bills: [{ ...snapClaim.bills[0], status: "success" }] };
    expect(normalizeStatus("success")).toBe("executed");
    // honest-math rule holds after remap: normalized 'executed' still yields the open slot
    expect(claimsForPayee(raw, PAYEE)).toEqual([
      { bill: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", settlement_id: 1, unclaimed_units: 3000000, settled_at: null },
    ]);
  });
});

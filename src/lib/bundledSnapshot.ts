import billSnapshot480 from "@/data/bill_snapshot_480.json";
import { CHAIN } from "@/config/chainProfile";
import type { Snapshot } from "@/lib/snapshot";

export function getBundledSnapshot(): Snapshot | null {
  try {
    const raw = billSnapshot480 as unknown as Snapshot | null;
    if (
      !raw ||
      raw.schema !== "tanda-bill-snapshot/v1" ||
      Number(raw.chain_id) !== CHAIN.chainId
    ) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

export type BundledBillStatusSeed = {
  bill: string;
  exists: true;
  missing: false;
  state: string;
  settled: boolean;
  refunded: boolean;
  token: string;
  decimals: number;
  amount_units: string;
  committed_units: string;
  settled_units: string;
  active_seats: number;
  seat_wallets: string[];
  funded_wallets: string[];
  bill_owner: string;
  settlement_id: number | null;
  as_of_block: number;
  source: "snapshot";
  chainId: number;
  blockNumber: number;
  indexedAt: string;
};

const WLD_LOWER = "0x2cfc85d8e48f8eab294be644d9e25c3030863003";

export function getBundledBillSeed(billId: string): BundledBillStatusSeed | null {
  const snap = getBundledSnapshot();
  if (!snap) return null;
  const lower = billId.toLowerCase();
  const bill = snap.bills?.find((b) => String(b.bill_address ?? "").toLowerCase() === lower);
  if (!bill) return null;
  const settlements = (snap.settlements ?? []).filter(
    (s) => String(s.bill_id ?? "").toLowerCase() === lower,
  );
  const last = settlements[settlements.length - 1] ?? null;
  const st = String(bill.status ?? "open").toLowerCase();
  const settled = st === "executed" || st === "settled";
  const refunded = st === "refunded";
  const legUnits = (bill.legs ?? []).reduce((acc, l) => acc + (Number(l.amount_units) || 0), 0);
  const totalUnits =
    Number(last?.total_amount ?? last?.claimed_amount ?? last?.amount_units ?? legUnits) || 0;
  const token = String(bill.token ?? "").toLowerCase();
  const decimals = token === WLD_LOWER ? 18 : 6;
  const seats = Array.from(
    new Set(
      [bill.creator, ...(bill.legs ?? []).map((l) => l.who)].filter(
        (w): w is string => typeof w === "string" && /^0x[a-fA-F0-9]{40}$/.test(w),
      ),
    ),
  );
  return {
    bill: bill.bill_address,
    exists: true,
    missing: false,
    state: refunded ? "refunded" : settled ? "executed" : "open",
    settled,
    refunded,
    token: bill.token,
    decimals,
    amount_units: settled || refunded ? "0" : String(totalUnits),
    committed_units: settled || refunded ? "0" : String(totalUnits),
    settled_units: settled ? String(totalUnits) : "0",
    active_seats: Number(bill.seat_count) || Math.max(1, seats.length),
    seat_wallets: seats,
    funded_wallets: settled ? seats : [],
    bill_owner: bill.creator,
    settlement_id:
      typeof last?.settlement_id === "number" ? last.settlement_id : settled ? 0 : null,
    as_of_block: snap.as_of_block,
    source: "snapshot",
    chainId: snap.chain_id,
    blockNumber: snap.as_of_block,
    indexedAt: snap.generated_at,
  };
}

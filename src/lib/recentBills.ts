import type { BillRow } from "@/components/BillsDashboard/model";

// U7A (owner 12-14): the client-side "recent bills" lane. Vercel has no
// bill_index.db, so a bill created from a browser wallet was invisible in
// My Splits until the server indexer caught up. CreateBillForm drops every
// successfully decoded BillCreated here; BillsDashboard merges it back in
// (server rows win on bill_id collision) so the creator sees their own
// bills immediately. Best-effort: private mode / SSR degrade to no-ops.

export const RECENT_BILLS_KEY = "tandabill_recent_bills_v1";

export interface RecentBillRow {
  bill_id: string;
  creator: string;
  seats: string[];
  token: string;
  amount: string;
  decimals: number;
  created_at: string;
}

export function writeRecentBill(row: RecentBillRow): void {
  try {
    const raw = localStorage.getItem(RECENT_BILLS_KEY);
    const list: RecentBillRow[] = raw ? JSON.parse(raw) : [];
    const next = [
      row,
      ...list.filter((r) => r.bill_id?.toLowerCase() !== row.bill_id.toLowerCase()),
    ].slice(0, 25);
    localStorage.setItem(RECENT_BILLS_KEY, JSON.stringify(next));
  } catch {
    // private mode / SSR — the recent-bills lane is best-effort
  }
}

export function readRecentBills(): RecentBillRow[] {
  try {
    const raw = localStorage.getItem(RECENT_BILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentBillRow[]) : [];
  } catch {
    return [];
  }
}

function toUnits(amount: string, decimals: number): string | null {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return null;
  try {
    return BigInt(Math.round(n * 10 ** decimals)).toString();
  } catch {
    return null;
  }
}

export function mergeRecentBills(rows: BillRow[], wallet: string | null): BillRow[] {
  const want = (wallet ?? "").toLowerCase();
  if (!want) return rows;
  const recent = readRecentBills().filter((r) => {
    const inCreator = r.creator?.toLowerCase() === want;
    const inSeats =
      Array.isArray(r.seats) && r.seats.some((s) => s?.toLowerCase() === want);
    return inCreator || inSeats;
  });
  const known = new Set(rows.map((r) => (r.bill_id ?? "").toLowerCase()));
  const extras: BillRow[] = [];
  for (const r of recent) {
    const id = (r.bill_id ?? "").toLowerCase();
    if (!id || known.has(id)) continue;
    known.add(id);
    const other =
      (r.seats ?? []).find((s) => s?.toLowerCase() !== want) ?? null;
    extras.push({
      bill_id: r.bill_id,
      status: "created",
      amount_units: toUnits(r.amount ?? "", r.decimals ?? 6),
      counterparty: other ?? undefined,
      token: r.token,
      decimals: r.decimals,
      created_at: r.created_at,
    });
  }
  return [...rows, ...extras];
}

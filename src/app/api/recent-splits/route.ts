// Wave U2 (owner dispatch 2026-12-13): /api/recent-splits — the newest REAL
// on-chain settlements from the public snapshot, powering the /create
// "Recent Verified Splits" section. Same omission law as /api/latest-settled:
// no rows -> { splits: [] } -> the section renders nothing. Nothing here is
// synthesized, and no payer identity ever leaves this lane.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { loadSnapshot } from "@/lib/snapshot";

const LIMIT = 5;

export async function GET() {
  const snap = await loadSnapshot().catch(() => null);
  if (!snap) return NextResponse.json({ splits: [], via: "none" });
  const splits = (snap.settlements ?? [])
    .filter((s) => Number(s.amount_units ?? 0) > 0)
    .sort((a, b) => Number(b.settled_at ?? b.block ?? 0) - Number(a.settled_at ?? a.block ?? 0))
    .slice(0, LIMIT)
    .map((s) => {
      const bill = snap.bills.find(
        (b) => b.bill_address.toLowerCase() === String(s.bill_id).toLowerCase(),
      );
      return {
        bill_id: s.bill_id,
        amount_units: s.amount_units,
        token: bill?.token ?? null,
        settled_at: s.settled_at ?? s.block ?? null,
      };
    });
  return NextResponse.json({ splits, via: "chain" });
}

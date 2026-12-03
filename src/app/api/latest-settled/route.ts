/* P0 hotfix (2026-12-03): /api/latest-settled — the newest REAL settlement,
   public read, server-side snapshot lane. Exists because ModeGate is a client
   boundary and must never import the async server HomeProofBar directly.
   Omission law preserved: no rows / no amount -> { top: null } -> no bar. */
import { NextResponse } from "next/server";
import { loadSnapshot } from "@/lib/snapshot";
import { settlementRows } from "@/lib/snapshot-view";
import { newestFirst } from "@/lib/feedSelector";

export const dynamic = "force-dynamic";

export async function GET() {
  const snap = await loadSnapshot().catch(() => null);
  if (!snap) return NextResponse.json({ top: null, via: "none" });
  const settled = newestFirst(settlementRows(snap));
  const top = settled[0] as { total_amount?: number; amount_units?: number; bill_id?: string } | undefined;
  const amt = top?.total_amount ?? top?.amount_units;
  if (!(top && amt)) return NextResponse.json({ top: null, via: "chain" });
  // PHASE 2A §3.5: the bill's token rides the row so the client formats at
  // bill.decimals (USDC 6 / $WLD 18) instead of assuming 6.
  const bill = top.bill_id ? snap.bills.find((b) => b.bill_address.toLowerCase() === String(top.bill_id).toLowerCase()) : undefined;
  return NextResponse.json({ top: { amount_units: amt, token: bill?.token ?? null }, via: "chain" });
}

import { NextRequest, NextResponse } from "next/server";
import { DatabaseSync } from "node:sqlite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// U7A (owner 12-14): the browser-wallet create lane cannot rely on the
// server indexer (no bill_index.db on Vercel), so CreateBillForm writes
// tandabill_recent_bills_v1 client-side and pings this endpoint
// best-effort. Where a bill_index.db EXISTS (local node), the row is
// inserted so /api/bills-for serves it without the client lane. Where it
// does not, the answer is an honest indexed:false — the client lane still
// carries the bill. Never fabricates, never throws.

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, indexed: false, reason: "bad-json" }, { status: 400 });
  }
  const billAddress = typeof body.billAddress === "string" ? body.billAddress : "";
  const creator = typeof body.creator === "string" ? body.creator : "";
  if (!ADDR_RE.test(billAddress) || !ADDR_RE.test(creator)) {
    return NextResponse.json({ ok: false, indexed: false, reason: "bad-address" }, { status: 400 });
  }
  let indexed = false;
  try {
    const path = await import("node:path");
    const dbPath = path.resolve(process.cwd(), "..", "tanda-sync", "bill_index.db");
    const db = new DatabaseSync(dbPath);
    db.prepare(
      "INSERT OR IGNORE INTO bill_index (bill_address, creator, status, created_at) VALUES (?, ?, 'success', ?)",
    ).run(billAddress.toLowerCase(), creator.toLowerCase(), new Date().toISOString());
    db.close();
    indexed = true;
  } catch {
    // no local DB on Vercel (and never let a write failure break the receipt)
  }
  return NextResponse.json({ ok: true, indexed });
}

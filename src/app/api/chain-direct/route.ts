// GET /api/chain-direct — returns the full bill trail (historical + fresh).
// The historical part comes from the cron-walker snapshot on `snapshots` branch;
// fresh bills are bridged from as_of_block+1 to head in bounded chunks.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchChainData, type LogEntry } from "@/lib/snapshot";

// BillCreated event decode — normalized to the API response contract (bill_id/amount_units),
// NOT the snapshot-file wire format (bill_address/what); mapping lives in snapshot.ts per ruling.
function decodeBill(log: LogEntry) {
  const creator = "0x" + ((log.topics ?? [])[2]?.slice(2) ?? "");
  return {
    tx_hash: log.transactionHash,
    bill_id: (log.topics ?? [])[1] ?? null,
    creator,
    amount_units: parseInt((log.data ?? "").slice(2), 16) || 0,
    legs: [{ who: creator, role: "creator" as const }], // decoded from event topic — never fabricated
  };
}

export async function GET() {
  const { snapshot, gapLogs } = await fetchChainData();
  if (!snapshot) return NextResponse.json({ via: "none", error: "index db unavailable", bills: [], settlements: [], seat_grants: [] }, { status: 200 });

  const freshBills = gapLogs.map(decodeBill);

  return NextResponse.json({ via: "chain", snapshot, freshBills }, { status: 200 });
}

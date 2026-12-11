// GET /api/chain-direct — returns the full bill trail (historical + fresh).
// The historical part comes from the cron-walker snapshot on `snapshots` branch;
// fresh bills are bridged from as_of_block+1 to head in bounded chunks.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchChainData, type LogEntry } from "@/lib/snapshot";

function topicAddr(topic?: string): string | null {
  if (!topic || topic.length < 42) return null;
  const tail = topic.slice(-40);
  return /^[0-9a-fA-F]{40}$/.test(tail) ? ("0x" + tail).toLowerCase() : null;
}

// BillInitialized(owner, token) is emitted from the clone itself (log.address);
// fall back cleanly to topic slicing for legacy BillCreated fixtures.
function decodeBill(log: LogEntry) {
  const hasCloneAddr =
    typeof log.address === "string" && /^0x[0-9a-fA-F]{40}$/.test(log.address);
  const billId = hasCloneAddr
    ? log.address!.toLowerCase()
    : topicAddr((log.topics ?? [])[1]) ?? (log.topics ?? [])[1] ?? null;
  const creator =
    (hasCloneAddr
      ? topicAddr((log.topics ?? [])[1])
      : topicAddr((log.topics ?? [])[2])) ??
    "0x" + ((log.topics ?? [])[2]?.slice(-40) ?? "");
  return {
    tx_hash: log.transactionHash,
    bill_id: billId,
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

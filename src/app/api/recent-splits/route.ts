// Wave U2 (owner dispatch 2026-12-13) + Chain-480 live tail bridge:
// /api/recent-splits reads the newest REAL on-chain settlements from the public
// snapshot and bridges up to 500 blocks above snapshot.as_of_block via RPC
// SettlementExecuted logs so fresh splits appear before the next cron walker tick.
// Fails open cleanly to snapshot rows on any RPC error or timeout.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { CHAIN } from "@/config/chainProfile";
import { loadSnapshot, type Snapshot } from "@/lib/snapshot";
import { isCanaryHba } from "@/lib/u6Prb";

const LIMIT = 5;
const MAX_CHUNKS = 5;
const CHUNK_SIZE = 100;
const TOPIC_SETTLEMENT_EXECUTED =
  "0x6e15c64adb1391003365f3c4b622f5e671638baa46af47c046068a9154f37858";
const TOPIC_BILL_INITIALIZED =
  "0x24dc5ada2b726791fa145e2059c857f0f3aa97c5e7664e54cb7b9e3400e49bb4";
const SEL_TOKEN = "0xfc0c546a";
const SEL_OWNER = "0x8da5cb5b";

type RpcLog = {
  address?: string;
  topics?: string[];
  data?: string;
  blockNumber?: string;
  transactionHash?: string;
};

type SplitCandidate = {
  dedupeKey: string;
  txHashLower: string;
  bill_id: string;
  amount_units: number;
  token: string | null;
  settled_at: number | null;
  sortKey: number;
  protocol_canary: boolean;
};

function parseSettledAtSeconds(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw > 1_000_000_000_000 ? Math.floor(raw / 1000) : Math.floor(raw);
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n) && n > 0) {
        return n > 1_000_000_000_000 ? Math.floor(n / 1000) : Math.floor(n);
      }
    }
    const ms = Date.parse(trimmed);
    if (!Number.isNaN(ms) && ms > 0) return Math.floor(ms / 1000);
  }
  return null;
}

function decodeWordBigInt(data: string, wordIndex: number): bigint {
  const clean = data.startsWith("0x") ? data.slice(2) : data;
  const start = wordIndex * 64;
  if (clean.length < start + 64) return BigInt(0);
  return BigInt("0x" + clean.slice(start, start + 64));
}

function addrFromTopic(topic?: string): string | null {
  if (!topic || topic.length < 42) return null;
  return ("0x" + topic.slice(-40)).toLowerCase();
}

function isBillCanary(
  bill: { creator?: string; legs?: Array<{ who?: string }> } | undefined,
  creatorOverride?: string | null,
): boolean {
  if (creatorOverride && isCanaryHba(creatorOverride)) return true;
  if (bill?.creator && isCanaryHba(bill.creator)) return true;
  if (Array.isArray(bill?.legs)) {
    return bill.legs.some((l) => Boolean(l?.who && isCanaryHba(l.who)));
  }
  return false;
}

async function rpcCall(
  rpcUrl: string,
  method: string,
  params: unknown[],
): Promise<unknown> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal: AbortSignal.timeout(1500),
  });
  if (!res.ok) throw new Error(`rpc_${res.status}`);
  const body = (await res.json()) as { result?: unknown; error?: unknown };
  if (body.error) throw new Error("rpc_error");
  return body.result;
}

async function bridgeTailSettlements(
  snap: Snapshot,
  billByLower: Map<string, Snapshot["bills"][number]>,
): Promise<SplitCandidate[]> {
  const rpcUrl = process.env.WORLDCHAIN_RPC_URL ?? CHAIN.rpcUrl;
  const headHex = await rpcCall(rpcUrl, "eth_blockNumber", []);
  const head = parseInt(String(headHex ?? "0"), 16);
  const asOf = Number(snap.as_of_block ?? 0);
  if (!Number.isFinite(head) || head <= asOf) return [];

  const start = Math.max(asOf + 1, head - MAX_CHUNKS * CHUNK_SIZE + 1);
  const ranges: Array<[number, number]> = [];
  for (let cur = start; cur <= head && ranges.length < MAX_CHUNKS; cur += CHUNK_SIZE) {
    ranges.push([cur, Math.min(head, cur + CHUNK_SIZE - 1)]);
  }

  const [settleChunks, initChunks] = await Promise.all([
    Promise.all(
      ranges.map(([fromB, toB]) =>
        rpcCall(rpcUrl, "eth_getLogs", [
          {
            fromBlock: `0x${fromB.toString(16)}`,
            toBlock: `0x${toB.toString(16)}`,
            topics: [TOPIC_SETTLEMENT_EXECUTED],
          },
        ]).catch(() => [] as RpcLog[]),
      ),
    ),
    Promise.all(
      ranges.map(([fromB, toB]) =>
        rpcCall(rpcUrl, "eth_getLogs", [
          {
            fromBlock: `0x${fromB.toString(16)}`,
            toBlock: `0x${toB.toString(16)}`,
            topics: [TOPIC_BILL_INITIALIZED],
          },
        ]).catch(() => [] as RpcLog[]),
      ),
    ),
  ]);

  const initMeta = new Map<string, { token: string | null; creator: string | null }>();
  for (const lg of initChunks.flat() as RpcLog[]) {
    const ba = String(lg?.address ?? "").toLowerCase();
    if (!ba) continue;
    initMeta.set(ba, {
      token: addrFromTopic(lg.topics?.[1]),
      creator: addrFromTopic(lg.topics?.[2]),
    });
  }

  const out: SplitCandidate[] = [];
  for (const lg of settleChunks.flat() as RpcLog[]) {
    const billId = String(lg?.address ?? "");
    const lower = billId.toLowerCase();
    if (!lower) continue;
    const rawData = String(lg?.data ?? "0x");
    const totalAmount = Number(decodeWordBigInt(rawData, 0));
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) continue;

    const settledAtRaw = Number(decodeWordBigInt(rawData, 1));
    const settledAtSec = settledAtRaw > 0 ? settledAtRaw : null;
    const blockNum = parseInt(String(lg?.blockNumber ?? "0"), 16) || 0;
    const settlementId = lg.topics?.[1] ? parseInt(lg.topics[1], 16) : 0;

    const snapBill = billByLower.get(lower);
    const gapBill = initMeta.get(lower);
    let token = snapBill?.token ?? gapBill?.token ?? null;
    let creator = snapBill?.creator ?? gapBill?.creator ?? null;

    if (!token || !creator) {
      const [tokRes, ownRes] = await Promise.all([
        !token
          ? rpcCall(rpcUrl, "eth_call", [{ to: billId, data: SEL_TOKEN }, "latest"]).catch(
              () => null,
            )
          : Promise.resolve(null),
        !creator
          ? rpcCall(rpcUrl, "eth_call", [{ to: billId, data: SEL_OWNER }, "latest"]).catch(
              () => null,
            )
          : Promise.resolve(null),
      ]);
      if (!token && typeof tokRes === "string" && tokRes.length >= 42) {
        token = ("0x" + tokRes.slice(-40)).toLowerCase();
      }
      if (!creator && typeof ownRes === "string" && ownRes.length >= 42) {
        creator = ("0x" + ownRes.slice(-40)).toLowerCase();
      }
    }

    out.push({
      dedupeKey: `${lower}:${Number.isFinite(settlementId) ? settlementId : 0}`,
      txHashLower: String(lg?.transactionHash ?? "").toLowerCase(),
      bill_id: billId,
      amount_units: totalAmount,
      token,
      settled_at: settledAtSec,
      sortKey: settledAtSec ?? blockNum,
      protocol_canary: isBillCanary(snapBill, creator),
    });
  }

  return out;
}

export async function GET() {
  const snap = await loadSnapshot().catch(() => null);
  if (!snap) return NextResponse.json({ splits: [], via: "none" });

  const billByLower = new Map<string, Snapshot["bills"][number]>();
  for (const b of snap.bills ?? []) {
    billByLower.set(b.bill_address.toLowerCase(), b);
  }

  const byKey = new Map<string, SplitCandidate>();
  const seenTx = new Set<string>();

  for (const s of snap.settlements ?? []) {
    if (s.refunded === true) continue;
    const amountUnits = Number(s.amount_units ?? s.total_amount ?? 0);
    if (!Number.isFinite(amountUnits) || amountUnits <= 0) continue;
    const lower = String(s.bill_id ?? "").toLowerCase();
    if (!lower) continue;
    const bill = billByLower.get(lower);
    const settledAtSec = parseSettledAtSeconds(s.settled_at);
    const blockNum = Number(s.block ?? 0);
    const sid = Number(s.settlement_id ?? 0);
    const key = `${lower}:${Number.isFinite(sid) ? sid : 0}`;
    const txLower = String(s.tx_hash ?? "").toLowerCase();

    byKey.set(key, {
      dedupeKey: key,
      txHashLower: txLower,
      bill_id: s.bill_id,
      amount_units: amountUnits,
      token: bill?.token ?? null,
      settled_at: settledAtSec,
      sortKey: settledAtSec ?? (Number.isFinite(blockNum) ? blockNum : 0),
      protocol_canary: isBillCanary(bill),
    });
    if (txLower) seenTx.add(txLower);
  }

  let bridgedCount = 0;
  try {
    const bridged = await bridgeTailSettlements(snap, billByLower);
    for (const row of bridged) {
      if (byKey.has(row.dedupeKey)) continue;
      if (row.txHashLower && seenTx.has(row.txHashLower)) continue;
      byKey.set(row.dedupeKey, row);
      if (row.txHashLower) seenTx.add(row.txHashLower);
      bridgedCount += 1;
    }
  } catch {
    // Fail open cleanly to snapshot rows on RPC lag or timeout.
  }

  const splits = Array.from(byKey.values())
    .sort((a, b) => b.sortKey - a.sortKey)
    .slice(0, LIMIT)
    .map(({ bill_id, amount_units, token, settled_at, protocol_canary }) => ({
      bill_id,
      amount_units,
      token,
      settled_at,
      protocol_canary,
    }));

  return NextResponse.json(
    {
      splits,
      via: bridgedCount > 0 ? "chain+bridge" : "chain",
    },
    {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=15",
      },
    },
  );
}

// C4 SHARE DEEP-LINK (Flux scan item 9): GET /api/bills-for?address=0x… ->
// the public settlement trail of one wallet, the payload behind /bill/[address].
// House posture (settlements/route.ts + seat-grants): READ-ONLY node:sqlite,
// single-writer invariant (Python indexer owns the file), degradation =
// empty list at 200, never an error state. No wallet/nullifier internals
// cross the wire: bill_id, status, amounts, tx hashes only — everything the
// chain already exposes, re-cut for humans.
//
// S29B-4 rank 15 (t_64696f38) — two trapped-state fixes:
//  (1) PROXY-FIRST parity with seat-grants: on Vercel TANDA_INDEX_DB is simply
//      absent, so when BILL_INDEX_URL is set the indexer's address-keyed
//      /api/bills-for answers; any failure falls through to the local lane.
//  (2) The local SQL never actually worked against the LIVE schema: it joined
//      seat_grants.bill_id and read settlements.amount_units, but the real
//      tables carry seat_grants.bill_address and settlements.total_amount —
//      every query threw and the catch returned an empty 200 FOREVER, dev
//      lane included. Columns fixed, and fresh states are listed now:
//      BillCreated rows (bill_index creator) join the answer as 'created',
//      granted-but-unsettled bills as 'joined' — before, a created/funded
//      bill with no settlement row could never appear on the dashboard.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createRequire } from "node:module";
import path from "node:path";
import { billsForPayee, billsForUser } from "../../../lib/snapshot-view";
import { loadSnapshot, type Snapshot } from "../../../lib/snapshot";
import { CHAIN } from "../../../config/chainProfile";
import { DEPLOY_STATE } from "../../../config/deployState";
import { BILLCREATED_TOPIC0 } from "../../../lib/chainBillCreated";

const INDEX_URL = (process.env.BILL_INDEX_URL ?? "").replace(/\/+$/, "");
const PROXY_TIMEOUT_MS = 4000;

const DEFAULT_DB = () =>
  process.env.TANDA_INDEX_DB ??
  path.resolve(process.cwd(), "..", "tanda-sync", "bill_index.db");

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

type Row = {
  bill_id: string;
  amount_units: string | number | null;
  tx_hash: string | null;
  settled_at: number | null;
  fully_confirmed_at: number | null;
  refunded: number;
  // PHASE 2A §3.5: bill token identity joins from bill_index (USDC 6 / WLD 18).
  token?: string | null;
};

function enrichSnapshotRows(snap: Snapshot, rows: ReturnType<typeof billsForPayee>) {
  const billByAddr = new Map(
    snap.bills.map((b) => [b.bill_address.toLowerCase(), b]),
  );
  const settleByBill = new Map<string, Snapshot["settlements"][number]>();
  for (const s of snap.settlements ?? []) {
    const id = String(s.bill_id ?? "").toLowerCase();
    const prev = settleByBill.get(id);
    const sStamp = Number(s.settled_at ?? s.block ?? 0);
    const pStamp = Number(prev?.settled_at ?? prev?.block ?? 0);
    if (!prev || sStamp >= pStamp) settleByBill.set(id, s);
  }
  return rows.map((r) => {
    const id = r.bill_id.toLowerCase();
    const parent = billByAddr.get(id);
    const settle = settleByBill.get(id);
    let amountUnits: string | undefined;
    const rawSettleAmt = settle?.total_amount ?? settle?.amount_units;
    if (rawSettleAmt != null && Number(rawSettleAmt) > 0) {
      amountUnits = String(rawSettleAmt);
    } else if (parent?.legs?.length) {
      const legSum = parent.legs.reduce(
        (acc, l) => acc + (typeof l.amount_units === "number" && l.amount_units > 0 ? l.amount_units : 0),
        0,
      );
      if (legSum > 0) amountUnits = String(legSum);
    }
    return {
      ...r,
      ...(amountUnits ? { amount_units: amountUnits } : {}),
      ...(parent?.token ? { token: parent.token } : {}),
      ...(settle?.tx_hash ? { tx_hash: settle.tx_hash } : {}),
    };
  });
}

function statusOf(r: Row): string {
  if (r.refunded) return "refunded";
  if (r.settled_at !== null) return "executed";
  if (r.fully_confirmed_at !== null) return "fully_confirmed";
  return "initiated";
}

// O3-N1b: bounded Chain-480 Factory fallback — the LAST rung. When every
// prior lane answered empty (serverless Vercel: no TANDA_INDEX_DB, indexer
// unreachable, snapshot stale for this wallet), scan the most recent
// <= 2,000 blocks of Factory BillCreated logs for fresh creates. Chain RPC
// only — the frozen :8096 indexer lane is never touched. RPC failure
// degrades to the honest empty list (house posture), never an error state.
// O3-N1b: bounded Chain-480 Factory fallback scan — ROUTE-LOCAL on purpose.
// snapshot.ts stays in the bill-scoped BillInitialized lane; snapshot.golden
// pins out the factory BillCreated topic0 there (issue #152 law). The
// factory-scoped scan belongs HERE: the Factory emits BillCreated at bill
// creation, so a creator-keyed eth_getLogs window over DEPLOY_STATE.factory
// answers fresh creates when every prior rung is empty. Topic0 single-sourced
// from lib/chainBillCreated.ts (viem-computed, pinned by its test — never
// hand-typed). null = RPC unavailable (honest degrade); [] = clean window.
const FALLBACK_MAX_BLOCKS = 2000;
const fallbackRpcUrl = (): string => process.env.WORLDCHAIN_RPC_URL ?? CHAIN.rpcUrl;

type FactoryBillHit = {
  bill_address: string;
  creator: string;
  token: string | null;
  tx_hash: string;
  block_number: number;
};

/** BillCreated(bill indexed, creator indexed, token indexed, seatCount):
 *  topics = [sig, bill, creator, token]. Creator is a topic slot, so the
 *  window filter runs server-side - never a client-side decode scan. */
async function factoryRecentBillsForCreator(
  want: string,
  maxBlocks = FALLBACK_MAX_BLOCKS,
): Promise<FactoryBillHit[] | null> {
  const lower = want.toLowerCase();
  const paddedCreator = `0x${"0".repeat(24)}${lower.slice(2)}`;
  const signal = AbortSignal.timeout(6000);
  const jsonRpc = async (method: string, params: unknown[]): Promise<unknown> => {
    const res = await fetch(fallbackRpcUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      cache: "no-store",
      signal,
    });
    if (!res.ok) throw new Error(`rpc HTTP ${res.status}`);
    const j = (await res.json()) as { result?: unknown };
    return j.result ?? null;
  };
  try {
    const bounded = Math.max(1, Math.min(maxBlocks, FALLBACK_MAX_BLOCKS));
    const headRaw = await jsonRpc("eth_blockNumber", []);
    const head = parseInt(String(headRaw ?? "0"), 16);
    if (!Number.isFinite(head) || head <= 0) return null;
    const from = Math.max(0, head - bounded + 1);
    const logsRaw = await jsonRpc("eth_getLogs", [
      {
        fromBlock: `0x${from.toString(16)}`,
        toBlock: `0x${head.toString(16)}`,
        address: DEPLOY_STATE.factory,
        topics: [BILLCREATED_TOPIC0, null, paddedCreator],
      },
    ]);
    const logs = Array.isArray(logsRaw) ? logsRaw : [];
    const hits: FactoryBillHit[] = [];
    for (const log of logs as Array<Record<string, unknown>>) {
      const t = log.topics as string[] | undefined;
      if (!t || t.length < 4) continue;
      if (String(t[2]).toLowerCase() !== paddedCreator) continue; // defensive
      if (!/^0x0{24}[0-9a-fA-F]{40}$/.test(String(t[1]))) continue;
      const tokenRaw = String(t[3] ?? "");
      hits.push({
        bill_address: `0x${String(t[1]).slice(-40).toLowerCase()}`,
        creator: lower,
        token: /^0x0{24}[0-9a-fA-F]{40}$/.test(tokenRaw)
          ? `0x${tokenRaw.slice(-40).toLowerCase()}`
          : null,
        tx_hash: String(log.transactionHash ?? ""),
        block_number:
          typeof log.block_number === "number"
            ? (log.block_number as number)
            : parseInt(String(log.blockNumber ?? "0x0"), 16),
      });
    }
    return hits;
  } catch {
    return null;
  }
}

async function factoryFallbackRows(want: string) {
  const hits = await factoryRecentBillsForCreator(want);
  if (!hits || hits.length === 0) return null;
  return hits.map((h) => ({
    bill_id: h.bill_address,
    status: "created",
    amount_units: null as string | number | null,
    tx_hash: h.tx_hash,
    token: h.token,
  }));
}

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address") ?? "";
  if (!ADDRESS_RE.test(address)) {
    return NextResponse.json({ error: "address must be 0x + 40 hex" }, { status: 400 });
  }
  const want = address.toLowerCase();
  // W3 task 1 (owner 12-03): authenticated Home passes live=1 — the indexer
  // rung answers FIRST for that caller; snapshot keeps its C4 priority for
  // everyone else and as the explicit fallback when the indexer is unreachable.
  const live = req.nextUrl.searchParams.get("live") === "1";

  // T-003 rung mount (Flux directive 2026-11-29): snapshot-view chain rung,
  // wired as the LAST lane — proxy-first and local sqlite keep their order and
  // shapes; a pure snapshot hit returns via:"chain" instead of via:"none".
  if (live && INDEX_URL) {
    try {
      const up = await fetch(`${INDEX_URL}/api/bills-for?address=${encodeURIComponent(want)}`,
        { signal: AbortSignal.timeout(PROXY_TIMEOUT_MS), cache: "no-store" });
      if (up.ok) {
        const j = (await up.json()) as { bills?: unknown[] };
        if (Array.isArray(j.bills) && j.bills.length > 0) {
          return NextResponse.json({ address: want, bills: j.bills, count: j.bills.length, via: "indexer-http" });
        }
      }
    } catch {
      // indexer unreachable: fall through to the snapshot chain lane (logged-out fallback law)
    }
  }

  const snap = await loadSnapshot();
  if (snap) {
    const bills = enrichSnapshotRows(snap, billsForUser(snap, want));
    if (bills.length > 0) {
      return NextResponse.json({ address: want, bills, count: bills.length, via: "chain" });
    }
  }

  if (INDEX_URL) {
    try {
      const upstream = await fetch(
        `${INDEX_URL}/api/bills-for?address=${encodeURIComponent(want)}`,
        { signal: AbortSignal.timeout(PROXY_TIMEOUT_MS), cache: "no-store" },
      );
      if (upstream.ok) {
        const j = (await upstream.json()) as { bills?: unknown[] };
        if (Array.isArray(j.bills)) {
          return NextResponse.json({
            address: want,
            bills: j.bills,
            count: j.bills.length,
            via: "indexer-http",
          });
        }
      }
    } catch {
      // unreachable/timeout: degrade to the local read-only lane below
    }
  }

  try {
    const require = createRequire(import.meta.url);
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(DEFAULT_DB(), { readOnly: true });
    const bills: Array<{
      bill_id: string;
      status: string;
      amount_units: string | number | null;
      tx_hash: string | null;
      token?: string | null;
    }> = [];
    const seen = new Set<string>();
    try {
      // lifecycle states: the wallet touched the bill through a seat grant
      // (live column name: seat_grants.bill_address), latest settlement wins
      const rows = db
        .prepare(
          `SELECT s.bill_id, s.total_amount AS amount_units, s.tx_hash,
                  s.settled_at, s.fully_confirmed_at, s.refunded
           FROM settlements s
           WHERE EXISTS (
             SELECT 1 FROM seat_grants g
             WHERE lower(g.bill_address) = lower(s.bill_id)
               AND lower(g.wallet_address) = ?)
           ORDER BY COALESCE(s.settled_at, s.fully_confirmed_at) DESC, s.settlement_id DESC`,
        )
        .all(want) as Row[];
      for (const r of rows) {
        const id = String(r.bill_id).toLowerCase();
        if (seen.has(id)) continue; // latest settlement per bill only
        seen.add(id);
        let token: string | null = null;
        try {
          const trow = db
            .prepare(`SELECT token FROM bill_index WHERE lower(bill_address) = ? LIMIT 1`)
            .get(id) as { token?: string | null } | undefined;
          token = trow?.token ?? null;
        } catch {
          token = null;
        }
        bills.push({
          bill_id: id,
          status: statusOf(r),
          amount_units: r.amount_units,
          tx_hash: r.tx_hash,
          token,
        });
      }
    } catch {
      /* settlements/seat_grants absent (pre-bootstrap dev DB) — fresh
         states below still answer; never trap the dashboard on a throw */
    }
    try {
      // fresh created states (BillCreated landed, no settlement yet) — the
      // old JOIN-only query made these invisible forever
      const created = db
        .prepare(
          `SELECT lower(bill_address) AS bill_id FROM bill_index
           WHERE lower(creator) = ? AND status = 'success'
             AND bill_address IS NOT NULL`,
        )
        .all(want) as { bill_id: string }[];
      for (const c of created) {
        if (seen.has(c.bill_id)) continue;
        seen.add(c.bill_id);
        bills.push({ bill_id: c.bill_id, status: "created", amount_units: null, tx_hash: null });
      }
    } catch {
      /* bill_index absent — seat_grants below still answers */
    }
    try {
      const joined = db
        .prepare(
          `SELECT lower(bill_address) AS bill_id FROM seat_grants
           WHERE lower(wallet_address) = ?`,
        )
        .all(want) as { bill_id: string }[];
      for (const c of joined) {
        if (seen.has(c.bill_id)) continue;
        seen.add(c.bill_id);
        bills.push({ bill_id: c.bill_id, status: "joined", amount_units: null, tx_hash: null });
      }
    } catch {
      /* seat_grants absent — empty list at 200 stays the house posture */
    }
    db.close();
    if (bills.length === 0) {
      const fb = await factoryFallbackRows(want);
      if (fb) {
        return NextResponse.json({
          address: want,
          bills: fb,
          count: fb.length,
          via: "chain-factory-fallback",
        });
      }
    }
    return NextResponse.json({ address: want, bills, count: bills.length, via: "local" });
  } catch {
    // DB unreadable but snapshot loaded — decode through the rung
    const bills = snap ? billsForUser(snap, want) : [];
    if (bills.length === 0) {
      const fb = await factoryFallbackRows(want);
      if (fb) {
        return NextResponse.json({
          address: want,
          bills: fb,
          count: fb.length,
          via: "chain-factory-fallback",
        });
      }
    }
    return NextResponse.json({ address: want, bills, count: bills.length, via: "chain" });
  }
}

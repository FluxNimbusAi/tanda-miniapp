// CHAIN-DIRECT SNAPSHOT LANE (Flux ruling 2026-11-29, traps fixed):
// The app reads the cron-walker snapshot from the `snapshots` branch via raw.githubusercontent.com
// (NOT committed to main — bot commits pollute proof-of-work history and fight branch protection).
// World Chain runs 2-second blocks; a 100-block rung covers ~3.3 minutes only, so we bridge
// snapshot.as_of_block + 1 -> head in bounded parallel chunks capped for serverless time (max 5 chunks).

// Explicit .ts leaf imports ON PURPOSE: this module is consumed by the
// node:test golden lane (chain-direct route), which runs
// --experimental-strip-types with no bundler resolver — "@/..." and
// extensionless specifiers both ERR_MODULE_NOT_FOUND there (same style as
// route.golden.test.ts). Leaf configs only: tanda.ts composes further
// extensionless imports and stays out of this lane's module graph.
import { CHAIN } from "../config/chainProfile.ts";
// O3-N1b: lane-resolved factory coordinates (deployState.ts is leaf-safe —
// type-only viem import, env-foldable — so the node:test strip-types lane
// resolves it exactly like chainProfile above).
import { DEPLOY_STATE } from "../config/deployState.ts";

const SNAPSHOT_URL = process.env.TANDA_SNAPSHOT_URL ?? "https://raw.githubusercontent.com/FluxNimbusAi/tanda-miniapp/snapshots/bill_snapshot.json";
// #241: read plane follows the profile (single-source chainProfile + deployState)
// — rehearsal values byte-identical by default, LIVE mainnet on 480 builds.
const RPC_URL = process.env.WORLDCHAIN_RPC_URL ?? CHAIN.rpcUrl;
const TOPIC0 = "24dc5ada2b726791fa145e2059c857f0f3aa97c5e7664e54cb7b9e3400e49bb4"; // Keccak-256("BillInitialized(address,address)") — canonical ABI (src/abi/TandaBillV2.json, PR #151); pinned by __tests__/snapshot.golden.test.ts. Old b6216d64 = BillCreated(...) was the FACTORY event and never fired on the bill-scoped scan (issue #152).
const MAX_CHUNKS = 5; // bounded for serverless time, ~2 RPC calls per chunk
const CHUNK_SIZE = 100;

export type LogEntry = { address?: string; who?: string; what?: string; tx_hash?: string; block_number?: number; topics?: string[]; data?: string; transactionHash?: string };

export interface Snapshot {
  schema: string;
  as_of_block: number;
  generated_at: string;
  factory: string;
  chain_id: number;
  bills: Array<{
    bill_address: string;
    tx_hash: string;
    user_op_hash: string | null;
    creator: string;
    status: string;
    token: string;
    seat_count: number;
    created_at: string;
    legs: Array<{ who: string; what: string; amount_units: number | null }>;
  }>;
  settlements: Array<{ tx_hash: string; bill_id: string; payer: string; amount_units: number; settlement_id?: number; block?: number; settled_at?: number; confirmed_at?: string; total_amount?: number; claimed_amount?: number; claimed_count?: number; refunded?: boolean; initiated_block?: number; fully_confirmed_at?: number; user_op_hash?: string }>;
  seat_grants: Array<{ tx_hash: string; bill_id: string; grantee: string }>;
}

const SNAP_MEMO_TTL_MS = 20_000;
let _snapMemo: { at: number; snap: Snapshot } | null = null;

async function fetchJson(url: string, opts?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store", ...opts });
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  return res.json();
}

export async function loadSnapshot(): Promise<Snapshot | null> {
  const useMemo = process.env.NODE_ENV === "production";
  if (useMemo && _snapMemo && Date.now() - _snapMemo.at < SNAP_MEMO_TTL_MS) {
    return _snapMemo.snap;
  }
  try {
    const raw = await fetchJson(SNAPSHOT_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    const snap = raw as Snapshot | null;
    if (snap?.schema !== "tanda-bill-snapshot/v1") return null;
    // UX-TRUST P1 (owner brief 12-03, Flux live evidence): the cron-walker
    // snapshot is branch-published data — on a stale branch it can still
    // carry the PRE-CUTOVER rehearsal chain. A snapshot whose chain_id is not
    // THIS build's profile chain is not this chain's truth: every consumer
    // (proof bar, latest-settled, /bills trail, /claims, Explorer seed, og
    // image) degrades to the honest empty state, never renders wrong-chain rows
    // on mainnet. CHAIN.chainId resolves through the compile-foldable env lane.
    if (Number(snap?.chain_id) !== CHAIN.chainId) return null;
    if (useMemo) {
      _snapMemo = { at: Date.now(), snap };
    }
    return snap;
  } catch {
    return useMemo && _snapMemo ? _snapMemo.snap : null;
  }
}

async function rpcLogs(fromBlock: number, toBlock: number): Promise<LogEntry[]> {
  const res = await fetchJson(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getLogs", params: [
      { fromBlock: `0x${fromBlock.toString(16)}`, toBlock: `0x${toBlock.toString(16)}`, topics: [`0x${TOPIC0}`] }
    ]}),
  });
  return ((res as { result?: LogEntry[] }).result) ?? [];
}

export async function bridgeGap(snapshot: Snapshot): Promise<LogEntry[]> {
  const headRaw = await fetchJson(RPC_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }) });
  const head = parseInt((headRaw as { result?: string }).result ?? "0", 16);
  const start = snapshot.as_of_block + 1;
  if (start > head) return [];
  const chunks: Promise<LogEntry[]>[] = [];
  for (let i = 0; i < MAX_CHUNKS && start + i * CHUNK_SIZE <= head; i++) {
    chunks.push(rpcLogs(start + i * CHUNK_SIZE, Math.min(head, start + (i + 1) * CHUNK_SIZE - 1)));
  }
  const logs = await Promise.all(chunks);
  return logs.flat();
}

export async function fetchChainData(): Promise<{ snapshot: Snapshot | null; gapLogs: LogEntry[] }> {
  const snapshot = await loadSnapshot();
  if (!snapshot) return { snapshot: null, gapLogs: [] };
  const gapLogs = await bridgeGap(snapshot);
  return { snapshot, gapLogs };
}

// ---------------------------------------------------------------------------
// O3-N1b (Overnight Sprint 2026-12-16): bounded Chain-480 Factory fallback.
// When the snapshot + indexer rungs answer empty for a wallet, scan the most
// recent <= 2,000 blocks of the Factory's BillCreated logs — chain RPC only;
// the frozen :8096 indexer is never touched, written, or restarted.
// ---------------------------------------------------------------------------
const FALLBACK_MAX_BLOCKS = 2000;
// keccak256("BillCreated(address,address,address,uint256)") — computed with
// viem in src/lib/chainBillCreated.ts and pinned to the live value by
// src/lib/__tests__/chainBillCreated.test.ts. Copied here as a cited pin
// because chainBillCreated.ts pulls the "@/..." alias, which this module's
// node:test leaf lane (--experimental-strip-types) cannot resolve.
const BILLCREATED_TOPIC0 =
  "0xb6216d646e5d618b749776ebeba03f10245718ba2872d5b57ce0ebac8d3beae9";

export type FactoryBillHit = {
  bill_address: string;
  creator: string;
  token: string | null;
  tx_hash: string;
  block_number: number;
};

/** BillCreated(bill indexed, creator indexed, token indexed, seatCount):
 *  topics = [sig, bill, creator, token]. Creator is a topic slot, so the
 *  window filter runs server-side — never a client-side decode scan. */
export async function factoryRecentBillsForCreator(
  want: string,
  maxBlocks = FALLBACK_MAX_BLOCKS,
): Promise<FactoryBillHit[] | null> {
  // null = RPC unavailable (honest degrade — callers answer empty at 200);
  // [] = scanned clean inside the bounded window. Never an error state.
  const lower = want.toLowerCase();
  const paddedCreator = `0x${"0".repeat(24)}${lower.slice(2)}`;
  const signal = AbortSignal.timeout(6000);
  try {
    const bounded = Math.max(1, Math.min(maxBlocks, FALLBACK_MAX_BLOCKS));
    const headRes = (await fetchJson(RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [],
      }),
      signal,
    })) as { result?: string };
    const head = parseInt(headRes.result ?? "0", 16);
    if (!Number.isFinite(head) || head <= 0) return null;
    const from = Math.max(0, head - bounded + 1);
    const logsRes = (await fetchJson(RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "eth_getLogs",
        params: [
          {
            fromBlock: `0x${from.toString(16)}`,
            toBlock: `0x${head.toString(16)}`,
            address: DEPLOY_STATE.factory,
            topics: [BILLCREATED_TOPIC0, null, paddedCreator],
          },
        ],
      }),
      signal,
    })) as { result?: Array<LogEntry & { blockNumber?: string }> };
    const logs = Array.isArray(logsRes.result) ? logsRes.result : [];
    const hits: FactoryBillHit[] = [];
    for (const log of logs) {
      const t = log.topics;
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
            ? log.block_number
            : parseInt(String(log.blockNumber ?? "0x0"), 16),
      });
    }
    return hits;
  } catch {
    return null;
  }
}
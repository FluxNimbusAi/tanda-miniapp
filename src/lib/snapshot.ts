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

// #379 non-determinism source: the RPC legs (eth_getLogs x MAX_CHUNKS +
// eth_blockNumber) were UNBOUNDED — a slow/hung RPC stalled the (protected)
// route server render past any flush window, streaming the loading gate as a
// hidden-div swap that waits on client runtime boot (12-45s silent gates).
// Bounded 4s abort degrades to the honest empty state (throw preserved;
// callers catch -> null/empty), never an eternal suspension.
const RPC_TIMEOUT_MS = 4000;

async function rpcLogs(fromBlock: number, toBlock: number): Promise<LogEntry[]> {
  const res = await fetchJson(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getLogs", params: [
      { fromBlock: `0x${fromBlock.toString(16)}`, toBlock: `0x${toBlock.toString(16)}`, topics: [`0x${TOPIC0}`] }
    ]}),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  return ((res as { result?: LogEntry[] }).result) ?? [];
}

export async function bridgeGap(snapshot: Snapshot): Promise<LogEntry[]> {
  const headRaw = await fetchJson(RPC_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }), signal: AbortSignal.timeout(RPC_TIMEOUT_MS) });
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
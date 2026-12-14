// WAVE V1-B (owner directive 2026-12-14, card t_9d121046, slice 3-1):
// same-origin read-only JSON-RPC proxy. Inside the World App WebView the
// direct client call to worldchain-mainnet.g.alchemy.com can fail silently
// when that host is not in the Portal's Additional Domains list. This route
// shields browser viem reads: allowlisted read-only methods only, strict
// batch/range/size caps, and fail-closed rejection of every write method
// (eth_sendRawTransaction, eth_accounts, personal_sign*, admin_*, …) before
// any upstream call. The upstream URL is PINNED to the configured lane's
// rpcUrl from config/chainProfile.ts — arbitrary hosts can never be reached.
//
// Fail-closed statuses: 403 method_not_allowed / params_not_array /
// lane_not_configured · 400 malformed params/ranges · 413 oversize payload ·
// 502/504 upstream failure · 429 upstream throttle passthrough.
import { NextRequest, NextResponse } from "next/server";
import { CHAIN } from "@/config/chainProfile";

const ALLOWED_METHODS = new Set([
  "eth_call",
  "eth_getBalance",
  "eth_getCode",
  "eth_blockNumber",
  "eth_chainId",
  "eth_getTransactionReceipt",
  "eth_getLogs",
]);

const MAX_BODY_SINGLE_BYTES = 16 * 1024;
const MAX_BODY_BATCH_BYTES = 64 * 1024;
const MAX_BATCH_LEN = 10;
// Strict fromBlock..toBlock window cap for eth_getLogs (no unbounded scans).
const MAX_LOG_RANGE_BLOCKS = BigInt(2000);
const MAX_CALL_DATA_HEX = 10_240; // ~5 KB calldata cap
const UPSTREAM_TIMEOUT_MS = 10_000;
// chainId === 480 (mainnet) or the active configured testnet lane; anything
// else is a misconfiguration and fails closed rather than proxying blindly.
const VALID_LANES = new Set([480, 4801]);

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const HEX_QTY_RE = /^0x[0-9a-fA-F]{1,32}$/;
const HEX_DATA_RE = /^0x[0-9a-fA-F]*$/;
const NO_STORE = { "Cache-Control": "no-store, max-age=0" } as const;

type RpcRequest = {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
};

function blockNumberOf(v: unknown): bigint | null {
  if (typeof v === "number" && Number.isInteger(v) && v >= 0) return BigInt(v);
  if (typeof v === "string" && HEX_QTY_RE.test(v)) {
    try {
      return BigInt(v);
    } catch {
      return null;
    }
  }
  return null;
}

/** Returns an error code when the request must be rejected, else null. */
function validateRequest(entry: RpcRequest): string | null {
  const method = entry.method;
  if (typeof method !== "string" || !ALLOWED_METHODS.has(method)) {
    return "method_not_allowed";
  }
  const params = entry.params === undefined ? [] : entry.params;
  if (!Array.isArray(params)) return "params_not_array";

  if (method === "eth_getLogs") {
    const filter = params[0];
    if (!filter || typeof filter !== "object") return "logs_filter_required";
    const f = filter as Record<string, unknown>;
    const from = blockNumberOf(f.fromBlock);
    const to = blockNumberOf(f.toBlock);
    if (from === null || to === null) return "logs_range_required";
    if (to < from) return "logs_range_inverted";
    if (to - from > MAX_LOG_RANGE_BLOCKS) return "logs_range_too_wide";
    return null;
  }
  if (method === "eth_call") {
    const call = params[0];
    if (!call || typeof call !== "object") return "call_object_required";
    const c = call as Record<string, unknown>;
    if (typeof c.to !== "string" || !ADDR_RE.test(c.to)) return "call_to_invalid";
    if (
      c.data !== undefined &&
      (typeof c.data !== "string" ||
        !HEX_DATA_RE.test(c.data) ||
        c.data.length > MAX_CALL_DATA_HEX)
    ) {
      return "call_data_invalid";
    }
    return null;
  }
  if (method === "eth_getCode" || method === "eth_getBalance") {
    if (typeof params[0] !== "string" || !ADDR_RE.test(params[0])) {
      return "address_required";
    }
    return null;
  }
  if (method === "eth_getTransactionReceipt") {
    if (typeof params[0] !== "string" || !HASH_RE.test(params[0])) {
      return "txhash_required";
    }
    return null;
  }
  // eth_blockNumber, eth_chainId: no params required.
  return null;
}

async function forward(entry: RpcRequest): Promise<unknown> {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: entry.id ?? null,
    method: entry.method,
    params: entry.params ?? [],
  });
  const res = await fetch(CHAIN.rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`upstream_${res.status}`);
  return res.json();
}

export async function POST(req: NextRequest) {
  // Lane guard — fail closed when the configured lane is not valid.
  if (!VALID_LANES.has(CHAIN.chainId)) {
    return NextResponse.json(
      { error: "lane_not_configured" },
      { status: 403, headers: NO_STORE },
    );
  }

  let text: string;
  try {
    text = await req.text();
  } catch {
    return NextResponse.json(
      { error: "body_unreadable" },
      { status: 400, headers: NO_STORE },
    );
  }
  const isBatch = text.trimStart().startsWith("[");
  const byteLen = new TextEncoder().encode(text).length;
  if (byteLen > (isBatch ? MAX_BODY_BATCH_BYTES : MAX_BODY_SINGLE_BYTES)) {
    return NextResponse.json(
      { error: "payload_too_large" },
      { status: 413, headers: NO_STORE },
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return NextResponse.json(
      { error: "invalid_json" },
      { status: 400, headers: NO_STORE },
    );
  }
  const entries: RpcRequest[] = Array.isArray(parsed)
    ? (parsed as RpcRequest[])
    : [parsed as RpcRequest];
  if (Array.isArray(parsed) && parsed.length > MAX_BATCH_LEN) {
    return NextResponse.json(
      { error: "batch_too_large" },
      { status: 413, headers: NO_STORE },
    );
  }
  if (entries.length === 0) {
    return NextResponse.json(
      { error: "empty_batch" },
      { status: 400, headers: NO_STORE },
    );
  }
  for (const entry of entries) {
    const err = validateRequest(
      entry && typeof entry === "object" ? (entry as RpcRequest) : {},
    );
    if (err) {
      const status =
        err === "method_not_allowed" || err === "params_not_array" ? 403 : 400;
      return NextResponse.json({ error: err }, { status, headers: NO_STORE });
    }
  }

  try {
    if (Array.isArray(parsed)) {
      const results = await Promise.all(entries.map(forward));
      return NextResponse.json(results, { headers: NO_STORE });
    }
    const result = await forward(entries[0]);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "upstream_error";
    const status =
      msg === "upstream_429"
        ? 429
        : msg.startsWith("upstream_")
          ? 502
          : 504;
    return NextResponse.json({ error: msg }, { status, headers: NO_STORE });
  }
}
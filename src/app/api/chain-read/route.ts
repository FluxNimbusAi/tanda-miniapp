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
import { CHAIN, CHAIN_SUPPORTED } from "@/config/chainProfile";
import { extractTrustedClientIpKey } from "@/lib/csoHbsShield";
import { registerStandingQuotaResetHook } from "@/lib/standingQuota";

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
const RATE_WINDOW_MS = 60_000;
const MAX_REQS_PER_MIN = 60;
const MAX_BUCKETS = 2048;
const HEAD_MEMO_TTL_MS = 2_000;
const PRECOMPILE_MAX_ADDR = BigInt(0xff);
const ALLOWED_ORIGIN_HOSTNAMES = new Set([
  "app.tandabill.world",
  "tandabill.world",
  "localhost",
  "127.0.0.1",
]);
// Configured chain profile gate (CHAIN_SUPPORTED from config/chainProfile.ts);
// unsupported lanes fail closed rather than proxying blindly.

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const HEX_QTY_RE = /^0x[0-9a-fA-F]{1,32}$/;
const HEX_DATA_RE = /^0x[0-9a-fA-F]*$/;
const NO_STORE = { "Cache-Control": "no-store, max-age=0" } as const;

const _rateBuckets = new Map<string, number[]>();
const _headMemo = new Map<string, { ts: number; result: unknown }>();

registerStandingQuotaResetHook(() => {
  _rateBuckets.clear();
  _headMemo.clear();
});

type RpcRequest = {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
};

type RpcResponse = Record<string, unknown>;

function checkRateLimit(ipKey: string, now = Date.now()): boolean {
  const bucket = (_rateBuckets.get(ipKey) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (bucket.length >= MAX_REQS_PER_MIN) {
    _rateBuckets.set(ipKey, bucket);
    return false;
  }
  bucket.push(now);
  if (_rateBuckets.has(ipKey)) {
    _rateBuckets.delete(ipKey);
  } else if (_rateBuckets.size >= MAX_BUCKETS) {
    const oldest = _rateBuckets.keys().next().value;
    if (oldest !== undefined) _rateBuckets.delete(oldest);
  }
  _rateBuckets.set(ipKey, bucket);
  return true;
}

function checkSameSiteOrigin(req: NextRequest): string | null {
  const secFetchSite = (req.headers?.get?.("sec-fetch-site") ?? "").trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return "cross_site_forbidden";
  }
  const origin = (req.headers?.get?.("origin") ?? "").trim();
  if (origin) {
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      return "origin_not_allowed";
    }
    const reqHost = (req.headers?.get?.("host") ?? req.nextUrl?.host ?? "").trim().toLowerCase();
    const originHost = parsedOrigin.host.toLowerCase();
    const originHostname = parsedOrigin.hostname.toLowerCase();
    if (
      (reqHost && originHost === reqHost) ||
      ALLOWED_ORIGIN_HOSTNAMES.has(originHostname)
    ) {
      return null;
    }
    return "origin_not_allowed";
  }
  return null;
}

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
    if (typeof c.to !== "string" || !ADDR_RE.test(c.to) || BigInt(c.to) <= PRECOMPILE_MAX_ADDR) {
      return "call_to_invalid";
    }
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

function memoKeyFor(method: unknown): string | null {
  if (method === "eth_blockNumber" || method === "eth_chainId") {
    return `${CHAIN.chainId}:${method}`;
  }
  return null;
}

async function forwardBatchOrSingle(entries: RpcRequest[], now = Date.now()): Promise<RpcResponse[]> {
  const slots: Array<RpcResponse | null> = new Array(entries.length).fill(null);
  const uncached: Array<{ idx: number; entry: RpcRequest; memoKey: string | null }> = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const mKey = memoKeyFor(entry.method);
    if (mKey) {
      const hit = _headMemo.get(mKey);
      if (hit && now - hit.ts < HEAD_MEMO_TTL_MS) {
        slots[i] = { jsonrpc: "2.0", id: entry.id ?? null, result: hit.result };
        continue;
      }
    }
    uncached.push({ idx: i, entry, memoKey: mKey });
  }

  if (uncached.length === 0) {
    return slots as RpcResponse[];
  }

  const bodyPayload =
    uncached.length === 1
      ? {
          jsonrpc: "2.0",
          id: 1,
          method: uncached[0].entry.method,
          params: uncached[0].entry.params ?? [],
        }
      : uncached.map((u, wireIdx) => ({
          jsonrpc: "2.0",
          id: wireIdx + 1,
          method: u.entry.method,
          params: u.entry.params ?? [],
        }));

  const res = await fetch(CHAIN.rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(bodyPayload),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`upstream_${res.status}`);
  const rawJson: unknown = await res.json();

  if (uncached.length === 1) {
    const u = uncached[0];
    const respObj =
      rawJson && typeof rawJson === "object" && !Array.isArray(rawJson)
        ? (rawJson as RpcResponse)
        : Array.isArray(rawJson) && rawJson[0] && typeof rawJson[0] === "object"
          ? (rawJson[0] as RpcResponse)
          : { jsonrpc: "2.0", error: { code: -32603, message: "invalid_upstream_response" } };
    if (u.memoKey && respObj.error === undefined && respObj.result !== undefined) {
      _headMemo.set(u.memoKey, { ts: now, result: respObj.result });
    }
    slots[u.idx] = { ...respObj, jsonrpc: "2.0", id: u.entry.id ?? null };
    return slots as RpcResponse[];
  }

  if (!Array.isArray(rawJson)) {
    throw new Error("upstream_bad_batch");
  }
  const byWireId = new Map<number, RpcResponse>();
  for (const item of rawJson) {
    if (item && typeof item === "object" && typeof (item as RpcResponse).id === "number") {
      byWireId.set((item as RpcResponse).id as number, item as RpcResponse);
    }
  }
  for (let j = 0; j < uncached.length; j += 1) {
    const u = uncached[j];
    const candidate =
      byWireId.get(j + 1) ??
      (rawJson[j] && typeof rawJson[j] === "object" ? (rawJson[j] as RpcResponse) : null);
    const respObj = candidate ?? {
      jsonrpc: "2.0",
      error: { code: -32603, message: "missing_batch_item" },
    };
    if (u.memoKey && respObj.error === undefined && respObj.result !== undefined) {
      _headMemo.set(u.memoKey, { ts: now, result: respObj.result });
    }
    slots[u.idx] = { ...respObj, jsonrpc: "2.0", id: u.entry.id ?? null };
  }

  return slots as RpcResponse[];
}

export async function POST(req: NextRequest) {
  const originErr = checkSameSiteOrigin(req);
  if (originErr) {
    return NextResponse.json({ error: originErr }, { status: 403, headers: NO_STORE });
  }

  const ipKey = extractTrustedClientIpKey(req.headers);
  if (!checkRateLimit(ipKey)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: NO_STORE });
  }

  // Lane guard — fail closed when the configured lane is not valid.
  if (!CHAIN_SUPPORTED) {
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
    const results = await forwardBatchOrSingle(entries);
    if (Array.isArray(parsed)) {
      return NextResponse.json(results, { headers: NO_STORE });
    }
    return NextResponse.json(results[0], { headers: NO_STORE });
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
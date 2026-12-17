export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { createPublicKey, verify as cryptoVerify } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { decodeFunctionResult, encodeFunctionData, type Hex } from "viem";
import { extractTrustedClientIpKey } from "@/lib/csoHbsShield";
import { registerStandingQuotaResetHook } from "@/lib/standingQuota";

// CSO-P0-04: Fail-closed Farcaster JFS Ed25519 webhook verifier.
// Enforces POST-only, <=16 KiB body, 30 req/min per IPv6 /64 subnet,
// Ed25519 signature over `${header}.${payload}`, notification URL host
// allowlist, and Optimism Mainnet KeyRegistry active key state lookup.
const MAX_BODY_BYTES = 16 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQS = 30;
const MAX_RATE_BUCKETS = 2048;
const KEY_CACHE_TTL_MS = 60_000;
const KEY_REGISTRY_TIMEOUT_MS = 4_000;

const FARCASTER_KEY_REGISTRY_OP = "0x00000000Fc1237824fb747aBDE0FF18990E59b7e" as const;
const DEFAULT_OPTIMISM_RPC_URL = "https://mainnet.optimism.io";
const ALLOWED_NOTIFICATION_HOSTS = new Set(["api.farcaster.xyz", "api.warpcast.com"]);
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const ED25519_KEY_HEX_RE = /^0x[0-9a-fA-F]{64}$/;
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

const NO_STORE = { "Cache-Control": "no-store, max-age=0" } as const;
const METHOD_405_HEADERS = {
  Allow: "POST",
  "Cache-Control": "no-store, max-age=0",
} as const;

const KEY_REGISTRY_ABI = [
  {
    type: "function",
    name: "keyDataOf",
    stateMutability: "view",
    inputs: [
      { name: "fid", type: "uint256" },
      { name: "key", type: "bytes" },
    ],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "state", type: "uint8" },
          { name: "keyType", type: "uint32" },
        ],
      },
    ],
  },
] as const;

const _rateBuckets = new Map<string, number[]>();
const _keyCache = new Map<string, number>();

registerStandingQuotaResetHook(() => {
  _rateBuckets.clear();
  _keyCache.clear();
});

function checkRateLimit(ipKey: string, now = Date.now()): boolean {
  const bucket = (_rateBuckets.get(ipKey) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (bucket.length >= RATE_MAX_REQS) {
    _rateBuckets.set(ipKey, bucket);
    return false;
  }
  bucket.push(now);
  if (_rateBuckets.has(ipKey)) {
    _rateBuckets.delete(ipKey);
  } else if (_rateBuckets.size >= MAX_RATE_BUCKETS) {
    const oldest = _rateBuckets.keys().next().value;
    if (oldest !== undefined) _rateBuckets.delete(oldest);
  }
  _rateBuckets.set(ipKey, bucket);
  return true;
}

function decodeBase64UrlJson(b64: string): Record<string, unknown> | null {
  try {
    const text = Buffer.from(b64, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function verifyEd25519Jfs(
  headerB64: string,
  payloadB64: string,
  sigB64: string,
  keyHex: string,
): boolean {
  try {
    const sigBuf = Buffer.from(sigB64, "base64url");
    if (sigBuf.length !== 64) return false;
    const rawKey = Buffer.from(keyHex.slice(2), "hex");
    if (rawKey.length !== 32) return false;
    const pubKey = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, rawKey]),
      format: "der",
      type: "spki",
    });
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
    return cryptoVerify(null, signingInput, pubKey, sigBuf);
  } catch {
    return false;
  }
}

async function isKeyRegisteredActive(fid: number, keyHex: Hex, now = Date.now()): Promise<boolean> {
  const normKey = keyHex.toLowerCase() as Hex;
  const cacheKey = `${fid}:${normKey}`;
  const cachedExp = _keyCache.get(cacheKey);
  if (cachedExp !== undefined && cachedExp > now) {
    return true;
  }
  const rpcUrl = (process.env.FARCASTER_OPTIMISM_RPC_URL ?? DEFAULT_OPTIMISM_RPC_URL).trim();
  if (!rpcUrl) return false;
  try {
    const calldata = encodeFunctionData({
      abi: KEY_REGISTRY_ABI,
      functionName: "keyDataOf",
      args: [BigInt(fid), normKey],
    });
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_call",
        params: [{ to: FARCASTER_KEY_REGISTRY_OP, data: calldata }, "latest"],
      }),
      signal: AbortSignal.timeout(KEY_REGISTRY_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { result?: unknown; error?: unknown };
    if (json.error || typeof json.result !== "string" || !json.result.startsWith("0x")) {
      return false;
    }
    const decoded = decodeFunctionResult({
      abi: KEY_REGISTRY_ABI,
      functionName: "keyDataOf",
      data: json.result as Hex,
    });
    const active = Number(decoded.state) === 1 && Number(decoded.keyType) === 1;
    if (active) {
      if (_keyCache.size >= MAX_RATE_BUCKETS) {
        const oldest = _keyCache.keys().next().value;
        if (oldest !== undefined) _keyCache.delete(oldest);
      }
      _keyCache.set(cacheKey, now + KEY_CACHE_TTL_MS);
    }
    return active;
  } catch {
    return false;
  }
}

function methodNotAllowed() {
  return NextResponse.json({ error: "method_not_allowed" }, { status: 405, headers: METHOD_405_HEADERS });
}

export async function GET() {
  return methodNotAllowed();
}

export async function PUT() {
  return methodNotAllowed();
}

export async function PATCH() {
  return methodNotAllowed();
}

export async function DELETE() {
  return methodNotAllowed();
}

export async function POST(req: NextRequest) {
  const ipKey = extractTrustedClientIpKey(req.headers);
  if (!checkRateLimit(ipKey)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: NO_STORE });
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json({ error: "invalid_jfs_envelope" }, { status: 401, headers: NO_STORE });
  }
  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload_too_large" }, { status: 413, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "invalid_jfs_envelope" }, { status: 401, headers: NO_STORE });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "invalid_jfs_envelope" }, { status: 401, headers: NO_STORE });
  }
  const env = body as Record<string, unknown>;
  const headerB64 = typeof env.header === "string" ? env.header.trim() : "";
  const payloadB64 = typeof env.payload === "string" ? env.payload.trim() : "";
  const signatureB64 = typeof env.signature === "string" ? env.signature.trim() : "";
  if (
    !headerB64 ||
    !payloadB64 ||
    !signatureB64 ||
    !BASE64URL_RE.test(headerB64) ||
    !BASE64URL_RE.test(payloadB64) ||
    !BASE64URL_RE.test(signatureB64)
  ) {
    return NextResponse.json({ error: "invalid_jfs_envelope" }, { status: 401, headers: NO_STORE });
  }

  const hdrObj = decodeBase64UrlJson(headerB64);
  const fid = hdrObj?.fid;
  const hdrType = hdrObj?.type;
  const keyHex = typeof hdrObj?.key === "string" ? hdrObj.key.trim() : "";
  if (
    typeof fid !== "number" ||
    !Number.isInteger(fid) ||
    fid <= 0 ||
    hdrType !== "app_key" ||
    !ED25519_KEY_HEX_RE.test(keyHex)
  ) {
    return NextResponse.json({ error: "invalid_jfs_header" }, { status: 401, headers: NO_STORE });
  }

  if (!verifyEd25519Jfs(headerB64, payloadB64, signatureB64, keyHex)) {
    return NextResponse.json({ error: "invalid_jfs_signature" }, { status: 401, headers: NO_STORE });
  }

  const payloadObj = decodeBase64UrlJson(payloadB64);
  if (!payloadObj || typeof payloadObj.event !== "string" || !payloadObj.event.trim()) {
    return NextResponse.json({ error: "invalid_jfs_payload" }, { status: 401, headers: NO_STORE });
  }
  if (payloadObj.notificationDetails !== undefined) {
    const nd = payloadObj.notificationDetails;
    const rawUrl =
      nd && typeof nd === "object" && !Array.isArray(nd)
        ? (nd as Record<string, unknown>).url
        : null;
    if (typeof rawUrl !== "string") {
      return NextResponse.json({ error: "untrusted_notification_host" }, { status: 401, headers: NO_STORE });
    }
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return NextResponse.json({ error: "untrusted_notification_host" }, { status: 401, headers: NO_STORE });
    }
    if (
      parsedUrl.protocol !== "https:" ||
      !ALLOWED_NOTIFICATION_HOSTS.has(parsedUrl.hostname.toLowerCase())
    ) {
      return NextResponse.json({ error: "untrusted_notification_host" }, { status: 401, headers: NO_STORE });
    }
  }

  const registered = await isKeyRegisteredActive(fid, keyHex as Hex);
  if (!registered) {
    return NextResponse.json({ error: "unregistered_app_key" }, { status: 401, headers: NO_STORE });
  }

  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
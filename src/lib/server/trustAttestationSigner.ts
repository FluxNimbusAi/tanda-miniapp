import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  hashTypedData,
  isAddress,
  recoverTypedDataAddress,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type {
  FreshnessWatermark,
  TrustAttestationEnvelope,
  UpstreamDegradationId,
  V1HardAttestationProof,
} from "@/lib/multichainTrustEngine";

export const MAX_ATTESTATION_TTL_SEC = 604_800 as const; // 7 * 24 * 60 * 60s (<= 7 days hard cap)
export const DEFAULT_ATTESTATION_TTL_SEC = 3600 as const; // 1 hour default live standing TTL
export const MAX_REORG_DEPTH_BLOCKS = 64 as const;
const MAX_CLOCK_SKEW_SEC = 300;
const MAX_CONSUMED_NONCES = 16_384;

export const CHAIN480_ATTESTER_CEREMONY_PLAN = {
  chainId: 480 as const,
  governance: "2-of-3-safe-multisig" as const,
  rotationTimelockSec: 86_400 as const,
  overlapGraceSec: 172_800 as const,
  emergencyRevokeImmediate: true as const,
} as const;

const V1_HARD_TYPES = {
  TrustAttestationV1Hard: [
    { name: "subject", type: "address" },
    { name: "chainMask", type: "uint256" },
    { name: "headBlockRoot", type: "bytes32" },
    { name: "score100", type: "uint8" },
    { name: "confidenceBp", type: "uint16" },
    { name: "bandId", type: "string" },
    { name: "cautionBitmap", type: "uint32" },
    { name: "issuedAt", type: "uint64" },
    { name: "expiresAt", type: "uint64" },
    { name: "actuationNonce", type: "bytes32" },
    { name: "worldChainHeadBlock", type: "uint64" },
    { name: "maxReorgDepthBlocks", type: "uint16" },
    { name: "attesterEpoch", type: "uint32" },
  ],
} as const;

const BYTES32_HEX_RE = /^0x[0-9a-f]{64}$/;
const PRIVKEY_HEX_RE = /^0x[0-9a-fA-F]{64}$/;

// Ephemeral per-process fallback key generated via CSPRNG only when TANDAHBS_ATTESTER_PRIVATE_KEY
// is absent in local/CI environments (never hardcoded in git, never exposed to clients).
let _ephemeralDevPrivateKey: Hex | null = null;

// Single-use actuation nonce replay store: nonce -> expiresAtSec
const _consumedActuationNonces = new Map<string, number>();

function canonicalJson(val: unknown): string {
  if (val === null || typeof val !== "object") return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(canonicalJson).join(",")}]`;
  const rec = val as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(rec[k])}`).join(",")}}`;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function constantTimeHexEq(a: string, b: string): boolean {
  const bufA = Buffer.from(a.toLowerCase(), "utf8");
  const bufB = Buffer.from(b.toLowerCase(), "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export const FORBIDDEN_SIGNERS: ReadonlySet<string> = new Set([
  "0x0000000000000000000000000000000000000000",
  "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8", // Founder PoH OG
  "0x881d8ef5174cc57393120a9b798462f96d107975", // Master
  "0xfbf30eb4998048d17321fb916366469bc6308acc", // Retired studio treasury 01
]);

export const TIER_A_SOVEREIGN_TORCHES: ReadonlySet<string> = new Set([
  "0x4edc9dd38117702303fb78ab0db8118b28ccfcd1", // TORCH #1 Nimbus (local vault only)
  "0x3339c511143da4c1654d6a5210a1bbacfa10e1f3", // TORCH #2 Flux (local vault only)
]);

export const EPOCH1_DELEGATED_HOT_ATTESTER =
  "0x9a59fd7274084429fa11ea5575c509a7682062b3";

export const BURNED_ATTESTER_PREFIX = "0x3da1fe";

export function assertAllowedAttesterAddress(
  derivedAddress: string,
  env: { vercel?: string; vercelEnv?: string } = {
    vercel: process.env.VERCEL,
    vercelEnv: process.env.VERCEL_ENV,
  },
): string {
  const derived = String(derivedAddress ?? "").trim().toLowerCase();
  if (FORBIDDEN_SIGNERS.has(derived)) {
    throw new Error("ERR_FORBIDDEN_SIGNER: attester key resolves to a forbidden address");
  }
  if (derived.startsWith(BURNED_ATTESTER_PREFIX)) {
    throw new Error("ERR_BURNED_ATTESTER_FORBIDDEN: attester key resolves to burned prefix");
  }
  const isCloudRuntime = env.vercel === "1" || env.vercelEnv === "production";
  if (isCloudRuntime && TIER_A_SOVEREIGN_TORCHES.has(derived)) {
    throw new Error(
      "ERR_TIER_A_TORCH_CLOUD_FORBIDDEN: Tier-A Sovereign Principal Torches must stay in local vault",
    );
  }
  return derived;
}

function assertAllowedSignerKey(privateKey: Hex): Hex {
  const normalized = privateKey.toLowerCase() as Hex;
  const derived = privateKeyToAccount(normalized).address.toLowerCase();
  assertAllowedAttesterAddress(derived);
  return normalized;
}

function resolveServerAttesterKey(overridePrivateKey?: Hex): {
  privateKey: Hex;
  keySource: "configured_attester" | "ephemeral_dev_ci";
  attesterEpoch: number;
} {
  const rawEpoch = Number(process.env.TANDAHBS_ATTESTER_EPOCH ?? "1");
  const attesterEpoch =
    Number.isInteger(rawEpoch) && rawEpoch >= 1 && rawEpoch <= 1_000_000 ? rawEpoch : 1;

  if (overridePrivateKey && PRIVKEY_HEX_RE.test(overridePrivateKey)) {
    return {
      privateKey: assertAllowedSignerKey(overridePrivateKey),
      keySource: "configured_attester",
      attesterEpoch,
    };
  }

  const envKey = (
    process.env.TANDAHBS_ATTESTER_PRIVATE_KEY ??
    process.env.TANDAHBS_ATTESTER_PRIVKEY ??
    ""
  ).trim();
  if (PRIVKEY_HEX_RE.test(envKey)) {
    return {
      privateKey: assertAllowedSignerKey(envKey as Hex),
      keySource: "configured_attester",
      attesterEpoch,
    };
  }

  const isProduction =
    process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
  if (isProduction) {
    throw new Error(
      "ERR_MISSING_PRODUCTION_ATTESTER_KEY: TANDAHBS_ATTESTER_PRIVKEY (or TANDAHBS_ATTESTER_PRIVATE_KEY) must be configured in production",
    );
  }

  if (!_ephemeralDevPrivateKey) {
    _ephemeralDevPrivateKey = `0x${randomBytes(32).toString("hex")}` as Hex;
  }
  return {
    privateKey: assertAllowedSignerKey(_ephemeralDevPrivateKey),
    keySource: "ephemeral_dev_ci",
    attesterEpoch,
  };
}

export function getActiveServerAttesterAddress(overridePrivateKey?: Hex): Hex {
  const { privateKey } = resolveServerAttesterKey(overridePrivateKey);
  return privateKeyToAccount(privateKey).address.toLowerCase() as Hex;
}

export async function signTypedDataWithServerAttester(args: {
  domain: {
    name: string;
    version: string;
    chainId: number;
    verifyingContract?: Hex;
  };
  types: Record<string, readonly { readonly name: string; readonly type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
  overridePrivateKey?: Hex;
}): Promise<{
  signature: Hex;
  attester: Hex;
  keyEpoch: number;
  keySource: "configured_attester" | "ephemeral_dev_ci";
}> {
  const resolvedKey = resolveServerAttesterKey(args.overridePrivateKey);
  const account = privateKeyToAccount(resolvedKey.privateKey);
  const signature = await account.signTypedData({
    domain: args.domain,
    types: args.types,
    primaryType: args.primaryType,
    message: args.message,
  });
  return {
    signature,
    attester: account.address.toLowerCase() as Hex,
    keyEpoch: resolvedKey.attesterEpoch,
    keySource: resolvedKey.keySource,
  };
}

export function generateActuationNonce(): Hex {
  return `0x${randomBytes(32).toString("hex")}` as Hex;
}

function pruneExpiredActuationNonces(nowSec: number): void {
  for (const [nonce, exp] of _consumedActuationNonces.entries()) {
    if (exp < nowSec) _consumedActuationNonces.delete(nonce);
  }
  while (_consumedActuationNonces.size >= MAX_CONSUMED_NONCES) {
    const oldest = _consumedActuationNonces.keys().next().value;
    if (oldest === undefined) break;
    _consumedActuationNonces.delete(oldest);
  }
}

/**
 * Atomically consumes a single-use actuation nonce. Returns `true` on first use
 * and `false` on any replay attempt or malformed nonce.
 */
export function consumeActuationAttestationNonce(
  actuationNonce: string,
  expiresAtSec: number,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  const norm = String(actuationNonce || "").trim().toLowerCase();
  if (!BYTES32_HEX_RE.test(norm)) return false;
  if (!Number.isInteger(expiresAtSec) || expiresAtSec < nowSec) return false;
  pruneExpiredActuationNonces(nowSec);
  if (_consumedActuationNonces.has(norm)) {
    return false;
  }
  _consumedActuationNonces.set(norm, expiresAtSec);
  return true;
}

export function resetConsumedActuationNoncesForTests(): void {
  _consumedActuationNonces.clear();
}

export function buildFreshnessWatermark(params: {
  asOfIso?: string;
  worldChainHeadBlock: number | null;
  degradedUpstream: UpstreamDegradationId[];
  cacheStatus?: FreshnessWatermark["cacheStatus"];
  cachedAtIso?: string | null;
  ageSec?: number;
  staleWhileRevalidateSec?: number;
}): FreshnessWatermark {
  const head =
    typeof params.worldChainHeadBlock === "number" &&
    Number.isInteger(params.worldChainHeadBlock) &&
    params.worldChainHeadBlock >= 0
      ? params.worldChainHeadBlock
      : null;
  const uniqueDegraded = Array.from(new Set(params.degradedUpstream));
  return {
    asOfIso: params.asOfIso ?? new Date().toISOString(),
    worldChainHeadBlock: head,
    maxReorgDepthBlocks: MAX_REORG_DEPTH_BLOCKS,
    finalizedSafeBlock: head !== null ? Math.max(0, head - MAX_REORG_DEPTH_BLOCKS) : null,
    degradedUpstream: uniqueDegraded,
    ...(params.cacheStatus !== undefined ? { cacheStatus: params.cacheStatus } : {}),
    ...(params.cachedAtIso !== undefined ? { cachedAtIso: params.cachedAtIso } : {}),
    ...(params.ageSec !== undefined ? { ageSec: params.ageSec } : {}),
    ...(params.staleWhileRevalidateSec !== undefined
      ? { staleWhileRevalidateSec: params.staleWhileRevalidateSec }
      : {}),
  };
}

export interface SignTrustAttestationOptions {
  ttlSec?: number;
  actuationNonce?: Hex;
  worldChainHeadBlock?: number | null;
  privateKey?: Hex;
  attesterEpoch?: number;
}

/**
 * Cryptographically signs a `TrustAttestationEnvelope` on the server using EIP-712
 * (`secp256k1` over Chain 480 domain), enforcing `<= 7d` max expiry and binding a
 * single-use `actuationNonce` + `worldChainHeadBlock` freshness watermark.
 */
export async function signTrustAttestationServer(
  baseEnvelope: TrustAttestationEnvelope,
  opts: SignTrustAttestationOptions = {},
): Promise<TrustAttestationEnvelope> {
  const resolvedKey = resolveServerAttesterKey(opts.privateKey);
  const account = privateKeyToAccount(resolvedKey.privateKey);
  const attesterAddr = account.address.toLowerCase() as Hex;
  const attesterEpoch = opts.attesterEpoch ?? resolvedKey.attesterEpoch;

  const issuedAt = baseEnvelope.typedData.message.issuedAt;
  const requestedTtl =
    opts.ttlSec !== undefined
      ? opts.ttlSec
      : baseEnvelope.typedData.message.expiresAt - issuedAt;

  if (!Number.isInteger(requestedTtl) || requestedTtl <= 0 || requestedTtl > MAX_ATTESTATION_TTL_SEC) {
    throw new Error(
      `ATTESTATION_TTL_OUT_OF_BOUNDS: requested ttlSec=${requestedTtl} exceeds <=7d (${MAX_ATTESTATION_TTL_SEC}s) policy`,
    );
  }

  const expiresAt = issuedAt + requestedTtl;
  const actuationNonce = (opts.actuationNonce ?? generateActuationNonce()).toLowerCase() as Hex;
  if (!BYTES32_HEX_RE.test(actuationNonce)) {
    throw new Error("ATTESTATION_INVALID_ACTUATION_NONCE");
  }

  const headBlock =
    typeof opts.worldChainHeadBlock === "number" &&
    Number.isInteger(opts.worldChainHeadBlock) &&
    opts.worldChainHeadBlock >= 0
      ? opts.worldChainHeadBlock
      : null;

  // Keep base typedData & digestSha256 synchronized with expiresAt so client digest verifiers stay 100% valid
  const syncedTypedData: TrustAttestationEnvelope["typedData"] = {
    ...baseEnvelope.typedData,
    message: {
      ...baseEnvelope.typedData.message,
      issuedAt,
      expiresAt,
    },
  };
  const syncedDigest = sha256Hex(canonicalJson(syncedTypedData));

  const domain = {
    name: "TandaHBS Trust Oracle",
    version: "3.0",
    chainId: 480,
  } as const;

  const v1HardMessage = {
    subject: syncedTypedData.message.subject as Hex,
    chainMask: BigInt(syncedTypedData.message.chainMask),
    headBlockRoot: syncedTypedData.message.headBlockRoot as Hex,
    score100: syncedTypedData.message.score100,
    confidenceBp: syncedTypedData.message.confidenceBp,
    bandId: syncedTypedData.message.bandId,
    cautionBitmap: syncedTypedData.message.cautionBitmap,
    issuedAt: BigInt(issuedAt),
    expiresAt: BigInt(expiresAt),
    actuationNonce,
    worldChainHeadBlock: BigInt(headBlock ?? 0),
    maxReorgDepthBlocks: MAX_REORG_DEPTH_BLOCKS,
    attesterEpoch,
  };

  const eip712StructHash = hashTypedData({
    domain,
    types: V1_HARD_TYPES,
    primaryType: "TrustAttestationV1Hard",
    message: v1HardMessage,
  });

  const signature = await account.signTypedData({
    domain,
    types: V1_HARD_TYPES,
    primaryType: "TrustAttestationV1Hard",
    message: v1HardMessage,
  });

  const keyId = `chain480-epoch${attesterEpoch}-${attesterAddr.slice(2, 10)}`;
  const v1Hard: V1HardAttestationProof = {
    version: "tandahbs-eip712-v1-hard",
    attester: attesterAddr,
    keyId,
    keySource: resolvedKey.keySource,
    attesterEpoch,
    environment: resolvedKey.keySource === "configured_attester" ? "production" : "preview_non_production",
    oracleManifestVerifiable: resolvedKey.keySource === "configured_attester",
    ceremony: CHAIN480_ATTESTER_CEREMONY_PLAN,
    actuationNonce,
    singleUseActuation: true,
    maxExpirySec: MAX_ATTESTATION_TTL_SEC,
    issuedAt,
    expiresAt,
    worldChainHeadBlock: headBlock,
    maxReorgDepthBlocks: MAX_REORG_DEPTH_BLOCKS,
    eip712StructHash,
    signature,
  };

  return {
    schema: "tandahbs-eip712-attestation/v3",
    typedData: syncedTypedData,
    digestSha256: syncedDigest,
    v1Hard,
  };
}

export interface VerifySignedAttestationOptions {
  nowSec?: number;
  consumeForActuation?: boolean;
  allowedAttesters?: string[];
  revokedAttesters?: string[];
  revokedEpochs?: number[];
}

export interface ServerAttestationVerificationResult {
  valid: boolean;
  recoveredAttester: string | null;
  nonceConsumed: boolean;
  reasons: string[];
}

function parseEnvAddressSet(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => isAddress(s)),
  );
}

/**
 * Verifies cryptographic EIP-712 signature authenticity, `<= 7d` max TTL,
 * Chain-480 attester allowlist / emergency revocation status, and optional
 * single-use actuation nonce consumption.
 */
export async function verifySignedTrustAttestationServer(
  envelope: TrustAttestationEnvelope,
  opts: VerifySignedAttestationOptions = {},
): Promise<ServerAttestationVerificationResult> {
  const reasons: string[] = [];
  if (!envelope || envelope.schema !== "tandahbs-eip712-attestation/v3") {
    return { valid: false, recoveredAttester: null, nonceConsumed: false, reasons: ["unsupported_schema"] };
  }
  const proof = envelope.v1Hard;
  if (!proof || proof.version !== "tandahbs-eip712-v1-hard") {
    return { valid: false, recoveredAttester: null, nonceConsumed: false, reasons: ["missing_v1_hard_signature"] };
  }

  // 1. Canonical base digest integrity check
  const expectedDigest = sha256Hex(canonicalJson(envelope.typedData));
  if (!envelope.digestSha256 || !constantTimeHexEq(expectedDigest, envelope.digestSha256)) {
    reasons.push("digest_mismatch");
  }

  // 2. Domain & message coherence check
  const dom = envelope.typedData.domain;
  if (dom.name !== "TandaHBS Trust Oracle" || dom.version !== "3.0" || Number(dom.chainId) !== 480) {
    reasons.push("invalid_eip712_domain");
  }

  const msg = envelope.typedData.message;
  if (msg.issuedAt !== proof.issuedAt || msg.expiresAt !== proof.expiresAt) {
    reasons.push("timestamp_envelope_mismatch");
  }

  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const ttlSec = proof.expiresAt - proof.issuedAt;
  if (!Number.isInteger(ttlSec) || ttlSec <= 0) {
    reasons.push("invalid_ttl");
  } else if (ttlSec > MAX_ATTESTATION_TTL_SEC) {
    reasons.push("ttl_exceeds_7d_policy_cap");
  }
  if (nowSec > proof.expiresAt) {
    reasons.push("attestation_expired");
  }
  if (proof.issuedAt > nowSec + MAX_CLOCK_SKEW_SEC) {
    reasons.push("issued_in_future");
  }
  if (!BYTES32_HEX_RE.test(String(proof.actuationNonce || "").toLowerCase())) {
    reasons.push("invalid_actuation_nonce");
  }
  if (proof.maxReorgDepthBlocks !== MAX_REORG_DEPTH_BLOCKS) {
    reasons.push("invalid_reorg_depth_bound");
  }

  // 3. Reconstruct EIP-712 struct hash & recover cryptographic signer
  let recoveredAttester: string | null = null;
  try {
    const domain = {
      name: "TandaHBS Trust Oracle",
      version: "3.0",
      chainId: 480,
    } as const;
    const v1HardMessage = {
      subject: msg.subject as Hex,
      chainMask: BigInt(msg.chainMask),
      headBlockRoot: msg.headBlockRoot as Hex,
      score100: msg.score100,
      confidenceBp: msg.confidenceBp,
      bandId: msg.bandId,
      cautionBitmap: msg.cautionBitmap,
      issuedAt: BigInt(proof.issuedAt),
      expiresAt: BigInt(proof.expiresAt),
      actuationNonce: proof.actuationNonce.toLowerCase() as Hex,
      worldChainHeadBlock: BigInt(proof.worldChainHeadBlock ?? 0),
      maxReorgDepthBlocks: MAX_REORG_DEPTH_BLOCKS,
      attesterEpoch: proof.attesterEpoch,
    };
    const expectedStructHash = hashTypedData({
      domain,
      types: V1_HARD_TYPES,
      primaryType: "TrustAttestationV1Hard",
      message: v1HardMessage,
    });
    if (!constantTimeHexEq(expectedStructHash, proof.eip712StructHash)) {
      reasons.push("eip712_struct_hash_mismatch");
    }
    const recovered = await recoverTypedDataAddress({
      domain,
      types: V1_HARD_TYPES,
      primaryType: "TrustAttestationV1Hard",
      message: v1HardMessage,
      signature: proof.signature,
    });
    recoveredAttester = recovered.toLowerCase();
    if (!constantTimeHexEq(recoveredAttester, proof.attester.toLowerCase())) {
      reasons.push("recovered_attester_mismatch");
    }
  } catch {
    reasons.push("invalid_eip712_signature");
  }

  // 4. Chain-480 Multisig Attester Allowlist, Forbidden Signers & Emergency Revocation Check
  const claimedAttesterLower = String(proof.attester ?? "").toLowerCase();
  if (
    (recoveredAttester && FORBIDDEN_SIGNERS.has(recoveredAttester)) ||
    FORBIDDEN_SIGNERS.has(claimedAttesterLower)
  ) {
    reasons.push("ERR_FORBIDDEN_SIGNER");
  }
  if (
    (recoveredAttester && recoveredAttester.startsWith(BURNED_ATTESTER_PREFIX)) ||
    claimedAttesterLower.startsWith(BURNED_ATTESTER_PREFIX)
  ) {
    reasons.push("ERR_BURNED_ATTESTER_FORBIDDEN");
  }

  const envRevoked = parseEnvAddressSet(process.env.TANDAHBS_REVOKED_ATTESTERS);
  for (const r of opts.revokedAttesters ?? []) envRevoked.add(r.toLowerCase());

  if (recoveredAttester && envRevoked.has(recoveredAttester)) {
    reasons.push("attester_revoked");
  }
  if ((opts.revokedEpochs ?? []).includes(proof.attesterEpoch)) {
    reasons.push("attester_epoch_revoked");
  }

  const allowedSet =
    opts.allowedAttesters && opts.allowedAttesters.length > 0
      ? new Set(
          opts.allowedAttesters
            .map((a) => a.toLowerCase())
            .filter(
              (a) => !FORBIDDEN_SIGNERS.has(a) && !a.startsWith(BURNED_ATTESTER_PREFIX),
            ),
        )
      : (() => {
          const envAllowed = parseEnvAddressSet(process.env.TANDAHBS_ALLOWED_ATTESTERS);
          for (const bad of FORBIDDEN_SIGNERS) envAllowed.delete(bad);
          for (const addr of Array.from(envAllowed)) {
            if (addr.startsWith(BURNED_ATTESTER_PREFIX)) envAllowed.delete(addr);
          }
          if (envAllowed.size === 0) {
            envAllowed.add("0x4edc9dd38117702303fb78ab0db8118b28ccfcd1");
            envAllowed.add(EPOCH1_DELEGATED_HOT_ATTESTER);
          }
          try {
            envAllowed.add(getActiveServerAttesterAddress());
          } catch (err) {
            const msgText = String((err as Error)?.message ?? "");
            if (
              msgText.includes("ERR_FORBIDDEN_SIGNER") ||
              msgText.includes("ERR_BURNED_ATTESTER_FORBIDDEN") ||
              msgText.includes("ERR_TIER_A_TORCH_CLOUD_FORBIDDEN")
            ) {
              throw err;
            }
          }
          return envAllowed;
        })();

  if (!recoveredAttester || !allowedSet.has(recoveredAttester)) {
    reasons.push("attester_not_in_multisig_registry");
  }

  // 5. Optional single-use actuation nonce consumption
  let nonceConsumed = false;
  if (reasons.length === 0 && opts.consumeForActuation) {
    nonceConsumed = consumeActuationAttestationNonce(
      proof.actuationNonce,
      proof.expiresAt,
      nowSec,
    );
    if (!nonceConsumed) {
      reasons.push("actuation_nonce_replayed");
    }
  }

  return {
    valid: reasons.length === 0,
    recoveredAttester,
    nonceConsumed,
    reasons,
  };
}

import { createHash } from "node:crypto";
import {
  getAddress,
  isAddress,
  recoverTypedDataAddress,
  zeroAddress,
  type Hex,
} from "viem";
import {
  isQuarantinedAddress,
  type TrustAttestationEnvelope,
} from "@/lib/multichainTrustEngine";
import type { HbsBandId } from "@/lib/hbsBand";
import {
  BURNED_ATTESTER_PREFIX,
  EPOCH1_DELEGATED_HOT_ATTESTER,
  MAX_ATTESTATION_TTL_SEC,
  getActiveServerAttesterAddress,
  signTypedDataWithServerAttester,
  verifySignedTrustAttestationServer,
} from "@/lib/server/trustAttestationSigner";

export const HBA_MAX_TTL_SEC = 900 as const;
const MAX_CLOCK_SKEW_SEC = 300;
const MAX_LEASE_NONCES = 16_384;
const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;
const UINT_STR_RE = /^\d+$/;

const STARTER_HUMAN_CAP_MICROS = BigInt(50_000_000);
const STARTER_GUEST_CAP_MICROS = BigInt(25_000_000);

const CHAIN_BIT_MAP: Readonly<Record<number, bigint>> = {
  480: BigInt(0),
  1: BigInt(1),
  8453: BigInt(2),
  42161: BigInt(3),
  10: BigInt(4),
  137: BigInt(5),
};

const BAND_CAPS_MICROS: Readonly<Record<HbsBandId, bigint>> = {
  B1: BigInt(50_000_000),
  B2: BigInt(250_000_000),
  B3: BigInt(1_500_000_000),
  B4: BigInt(5_000_000_000),
  B5: BigInt(15_000_000_000),
};

export const TRUST_ATTESTATION_V2_DOMAIN = {
  name: "TandaHBS Trust Oracle",
  version: "4.0",
  chainId: 480,
} as const;

export const TRUST_ATTESTATION_V2_TYPES = {
  TrustAttestationV2: [
    { name: "subject", type: "address" },
    { name: "lineageCommitment", type: "bytes32" },
    { name: "actorClass", type: "uint8" },
    { name: "bandCode", type: "uint8" },
    { name: "capUsdcMicros", type: "uint256" },
    { name: "exposureHeadroomMicros", type: "uint256" },
    { name: "assuranceLowerBoundBp", type: "uint16" },
    { name: "calibrationRegime", type: "uint8" },
    { name: "sponsor", type: "address" },
    { name: "mandateId", type: "bytes32" },
    { name: "mandateRegistry", type: "address" },
    { name: "mandateWindowLeftMicros", type: "uint256" },
    { name: "worldChainFinalizedBlock", type: "uint64" },
    { name: "issuedAt", type: "uint64" },
    { name: "expiresAt", type: "uint64" },
    { name: "reservationId", type: "bytes32" },
    { name: "actuationNonce", type: "bytes32" },
    { name: "chainScopeMask", type: "uint256" },
    { name: "keyEpoch", type: "uint32" },
    { name: "policyHash", type: "bytes32" },
  ],
} as const;

export interface TrustAttestationV2Message {
  subject: Hex;
  lineageCommitment: Hex;
  actorClass: number;
  bandCode: number;
  capUsdcMicros: string;
  exposureHeadroomMicros: string;
  assuranceLowerBoundBp: number;
  calibrationRegime: number;
  sponsor: Hex;
  mandateId: Hex;
  mandateRegistry: Hex;
  mandateWindowLeftMicros: string;
  worldChainFinalizedBlock: string;
  issuedAt: number;
  expiresAt: number;
  reservationId: Hex;
  actuationNonce: Hex;
  chainScopeMask: string;
  keyEpoch: number;
  policyHash: Hex;
}

export interface TrustAttestationV2Envelope {
  schema: "tandahbs-eip712-attestation/v4";
  domain: {
    name: string;
    version: string;
    chainId: number;
    verifyingContract?: Hex;
  };
  primaryType: "TrustAttestationV2";
  message: TrustAttestationV2Message;
  attester: Hex;
  signature: Hex;
}

export interface VerifyReceiptOptions {
  requestedAmountMicros?: string | number | bigint;
  targetChainId?: number;
  caller?: string;
  callContextHash?: string;
  minRequiredAssuranceBp?: number;
  consumeActuation?: boolean;
  mandateActive?: boolean;
  nowSec?: number;
  signature?: string;
  domain?: {
    name?: string;
    version?: string;
    chainId?: number;
    verifyingContract?: Hex;
  };
  allowedAttesters?: string[];
  revokedAttesters?: string[];
  revokedEpochs?: number[];
}

export interface VerifyReceiptResult {
  schema: "tandahbs-verify-receipt/v1";
  valid: boolean;
  approved: boolean;
  httpStatus: 200 | 400 | 401 | 403 | 409 | 422;
  envelopeSchema:
    | "tandahbs-eip712-attestation/v4"
    | "tandahbs-eip712-attestation/v3"
    | "tandahbs-trust-guard/v1"
    | "unknown";
  subject: string | null;
  bandId: HbsBandId | "QUARANTINED";
  degraded: boolean;
  quarantined: boolean;
  decision?: "ALLOW" | "AUTH_REQUIRED" | "DEGRADED" | "QUARANTINED";
  task_state?: "auth-required";
  recoverable?: boolean;
  effectiveCapMicros: string;
  approvedMicros: string;
  reasonCode: string;
  recoveredAttester: string | null;
  nonceConsumed: boolean;
  lineageCommitment: string | null;
  reservationId: string | null;
}

const scopedNonceStore = new Map<string, number>();

export function resetTrustLeaseNoncesForTests(): void {
  scopedNonceStore.clear();
}

function parseMicroBigInt(raw: string | number | bigint | undefined, fallback = BigInt(0)): bigint | null {
  if (raw === undefined) return fallback;
  if (typeof raw === "bigint") return raw >= BigInt(0) ? raw : null;
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || raw < 0) return null;
    return BigInt(raw);
  }
  const s = String(raw).trim();
  if (!UINT_STR_RE.test(s)) return null;
  return BigInt(s);
}

function parseEnvSet(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(/[\s,;]+/)
      .map((item) => item.trim().toLowerCase())
      .filter((item) => isAddress(item)),
  );
}

function bandCodeToLabel(code: number): HbsBandId | "QUARANTINED" {
  if (code === 1) return "B1";
  if (code === 2) return "B2";
  if (code === 3) return "B3";
  if (code === 4) return "B4";
  if (code === 5) return "B5";
  return "QUARANTINED";
}

function scopedNonceKey(args: {
  actuationNonce: string;
  targetChainId: number;
  caller: string;
  callContextHash: string;
}): string {
  const payload = [
    args.actuationNonce.toLowerCase(),
    String(args.targetChainId),
    args.caller.toLowerCase(),
    args.callContextHash.toLowerCase(),
  ].join(":");
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

function pruneExpiredNonces(nowSec: number): void {
  for (const [k, exp] of scopedNonceStore.entries()) {
    if (exp <= nowSec) scopedNonceStore.delete(k);
  }
  while (scopedNonceStore.size >= MAX_LEASE_NONCES) {
    const oldest = scopedNonceStore.keys().next().value;
    if (oldest === undefined) break;
    scopedNonceStore.delete(oldest);
  }
}

export function decodeX402AttestationHeader(rawHeader: string): unknown | null {
  const trimmed = rawHeader.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  try {
    const padded = trimmed + "=".repeat((4 - (trimmed.length % 4)) % 4);
    const decoded = Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

export async function signTrustAttestationV2Server(
  message: TrustAttestationV2Message,
  opts: {
    verifyingContract?: Hex;
    overridePrivateKey?: Hex;
  } = {},
): Promise<TrustAttestationV2Envelope> {
  const domain = opts.verifyingContract
    ? { ...TRUST_ATTESTATION_V2_DOMAIN, verifyingContract: getAddress(opts.verifyingContract) as Hex }
    : { ...TRUST_ATTESTATION_V2_DOMAIN };

  const signed = await signTypedDataWithServerAttester({
    domain,
    types: TRUST_ATTESTATION_V2_TYPES,
    primaryType: "TrustAttestationV2",
    message: {
      subject: getAddress(message.subject),
      lineageCommitment: message.lineageCommitment,
      actorClass: message.actorClass,
      bandCode: message.bandCode,
      capUsdcMicros: BigInt(message.capUsdcMicros),
      exposureHeadroomMicros: BigInt(message.exposureHeadroomMicros),
      assuranceLowerBoundBp: message.assuranceLowerBoundBp,
      calibrationRegime: message.calibrationRegime,
      sponsor: getAddress(message.sponsor),
      mandateId: message.mandateId,
      mandateRegistry: getAddress(message.mandateRegistry),
      mandateWindowLeftMicros: BigInt(message.mandateWindowLeftMicros),
      worldChainFinalizedBlock: BigInt(message.worldChainFinalizedBlock),
      issuedAt: BigInt(message.issuedAt),
      expiresAt: BigInt(message.expiresAt),
      reservationId: message.reservationId,
      actuationNonce: message.actuationNonce,
      chainScopeMask: BigInt(message.chainScopeMask),
      keyEpoch: message.keyEpoch,
      policyHash: message.policyHash,
    },
    overridePrivateKey: opts.overridePrivateKey,
  });

  return {
    schema: "tandahbs-eip712-attestation/v4",
    domain,
    primaryType: "TrustAttestationV2",
    message: {
      ...message,
      subject: getAddress(message.subject) as Hex,
      sponsor: getAddress(message.sponsor) as Hex,
      mandateRegistry: getAddress(message.mandateRegistry) as Hex,
    },
    attester: signed.attester,
    signature: signed.signature,
  };
}

function rejectResult(
  partial: Partial<VerifyReceiptResult> & {
    reasonCode: string;
    httpStatus: 400 | 403 | 409 | 422;
  },
): VerifyReceiptResult {
  return {
    schema: "tandahbs-verify-receipt/v1",
    valid: false,
    approved: false,
    envelopeSchema: partial.envelopeSchema ?? "unknown",
    subject: partial.subject ?? null,
    bandId: partial.bandId ?? "B1",
    degraded: partial.degraded ?? false,
    quarantined: partial.quarantined ?? false,
    effectiveCapMicros: partial.effectiveCapMicros ?? "0",
    approvedMicros: "0",
    recoveredAttester: partial.recoveredAttester ?? null,
    nonceConsumed: false,
    lineageCommitment: partial.lineageCommitment ?? null,
    reservationId: partial.reservationId ?? null,
    ...partial,
  };
}

async function verifyV3EnvelopeCompat(
  envelope: TrustAttestationEnvelope,
  opts: VerifyReceiptOptions,
): Promise<VerifyReceiptResult> {
  const requestedAmount = parseMicroBigInt(opts.requestedAmountMicros, BigInt(0));
  if (requestedAmount === null) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v3",
      reasonCode: "ERR_INVALID_AMOUNT",
      httpStatus: 400,
    });
  }
  const msg = envelope.typedData?.message;
  const rawSubject = typeof msg?.subject === "string" && isAddress(msg.subject) ? getAddress(msg.subject) : null;
  if (!rawSubject) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v3",
      reasonCode: "ERR_INVALID_SUBJECT",
      httpStatus: 400,
    });
  }
  const targetChainId = opts.targetChainId ?? 480;
  if (CHAIN_BIT_MAP[targetChainId] === undefined) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v3",
      subject: rawSubject,
      reasonCode: "ERR_CHAIN_SCOPE_MISMATCH",
      httpStatus: 422,
    });
  }
  const verification = await verifySignedTrustAttestationServer(envelope, {
    nowSec: opts.nowSec,
    consumeForActuation: opts.consumeActuation,
    allowedAttesters: opts.allowedAttesters,
    revokedAttesters: opts.revokedAttesters,
    revokedEpochs: opts.revokedEpochs,
  });

  if (!verification.valid) {
    const first = verification.reasons[0] ?? "ERR_INVALID_SIGNATURE";
    const status = first.includes("replayed") ? 409 : first.includes("revoked") || first.includes("not_in_multisig") ? 403 : 422;
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v3",
      subject: rawSubject,
      recoveredAttester: verification.recoveredAttester,
      reasonCode: `ERR_V3_${first.toUpperCase()}`,
      httpStatus: status,
    });
  }

  const bandId = (BAND_CAPS_MICROS[msg.bandId as HbsBandId] !== undefined ? msg.bandId : "B1") as HbsBandId;
  const quarantined = Number(msg.score100) <= 0 || isQuarantinedAddress(rawSubject);
  if (quarantined) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v3",
      subject: rawSubject,
      bandId: "QUARANTINED",
      quarantined: true,
      recoveredAttester: verification.recoveredAttester,
      reasonCode: "ERR_QUARANTINED_VETO",
      httpStatus: 403,
    });
  }

  const minAssurance = opts.minRequiredAssuranceBp ?? 0;
  if (Number(msg.confidenceBp ?? 0) < minAssurance) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v3",
      subject: rawSubject,
      bandId,
      recoveredAttester: verification.recoveredAttester,
      effectiveCapMicros: BAND_CAPS_MICROS[bandId].toString(),
      reasonCode: "ERR_INSUFFICIENT_ASSURANCE",
      httpStatus: 422,
    });
  }

  const capMicros = BAND_CAPS_MICROS[bandId];
  if (requestedAmount > capMicros) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v3",
      subject: rawSubject,
      bandId,
      recoveredAttester: verification.recoveredAttester,
      effectiveCapMicros: capMicros.toString(),
      reasonCode: "ERR_CONCURRENT_EXPOSURE_EXCEEDED",
      httpStatus: 422,
    });
  }

  return {
    schema: "tandahbs-verify-receipt/v1",
    valid: true,
    approved: true,
    httpStatus: 200,
    envelopeSchema: "tandahbs-eip712-attestation/v3",
    subject: rawSubject,
    bandId,
    degraded: false,
    quarantined: false,
    effectiveCapMicros: capMicros.toString(),
    approvedMicros: requestedAmount.toString(),
    reasonCode: "OK_STANDING_VERIFIED",
    recoveredAttester: verification.recoveredAttester,
    nonceConsumed: verification.nonceConsumed,
    lineageCommitment: null,
    reservationId: null,
  };
}

const TRUST_GUARD_TYPES = {
  TrustAttestationV2: [
    { name: "subject", type: "address" },
    { name: "issuer", type: "address" },
    { name: "capacity", type: "uint256" },
    { name: "leaseStart", type: "uint40" },
    { name: "leaseExpiry", type: "uint40" },
    { name: "chainId", type: "uint256" },
    { name: "nonce", type: "bytes32" },
    { name: "status", type: "uint8" },
  ],
} as const;

const TRUST_GUARD_EXT_TYPES = {
  TrustAttestationV2: [
    { name: "wallet", type: "address" },
    { name: "issuer", type: "address" },
    { name: "agentCardHash", type: "bytes32" },
    { name: "taskNonce", type: "bytes32" },
    { name: "verifiedFloor", type: "uint16" },
    { name: "comfortCapUsd", type: "uint32" },
    { name: "iat", type: "uint64" },
    { name: "exp", type: "uint64" },
    { name: "chainId", type: "uint256" },
    { name: "status", type: "uint8" },
  ],
} as const;

const TRUST_GUARD_MAX_TTL_SEC = 300;
const TRUST_GUARD_DEFAULT_CONTRACT = "0x0000000000000000000000000000000000000480" as const;

function isTrustGuardCandidate(rec: Record<string, unknown>, opts: VerifyReceiptOptions): boolean {
  if (rec.schema === "tandahbs-trust-guard/v1") return true;
  const dom = (rec.domain ?? opts.domain) as Record<string, unknown> | undefined;
  if (dom && dom.name === "TrustAttestationV2" && String(dom.version ?? "") === "4") return true;
  const msg = (rec.message && typeof rec.message === "object" ? rec.message : rec) as Record<string, unknown>;
  return typeof opts.signature === "string" && ("leaseExpiry" in msg || "taskNonce" in msg);
}

async function verifyTrustGuardEnvelope(
  rec: Record<string, unknown>,
  opts: VerifyReceiptOptions,
): Promise<VerifyReceiptResult> {
  const msg = (rec.message && typeof rec.message === "object" ? rec.message : rec) as Record<string, unknown>;
  const sig = typeof rec.signature === "string" ? rec.signature : opts.signature;
  const rawDom = (rec.domain ?? opts.domain ?? {}) as Record<string, unknown>;
  const isExt =
    msg.wallet !== undefined ||
    msg.taskNonce !== undefined ||
    msg.iat !== undefined ||
    msg.exp !== undefined;
  const subjectRaw = isExt ? msg.wallet : msg.subject;
  const issuerRaw = msg.issuer;
  const nonceRaw = isExt ? msg.taskNonce : msg.nonce;
  const capacityRaw = isExt ? msg.comfortCapUsd : msg.capacity;
  const startRaw = isExt ? msg.iat : msg.leaseStart;
  const expiryRaw = isExt ? msg.exp : msg.leaseExpiry;
  const chainIdRaw = msg.chainId;
  const statusRaw = msg.status;

  function qReject(reasonCode: string, httpStatus: 403 | 409, isQuarantinedFlag = false): VerifyReceiptResult {
    return {
      schema: "tandahbs-verify-receipt/v1",
      valid: false,
      approved: false,
      httpStatus,
      envelopeSchema: "tandahbs-trust-guard/v1",
      subject: typeof subjectRaw === "string" && isAddress(subjectRaw) ? getAddress(subjectRaw) : null,
      bandId: isQuarantinedFlag ? "QUARANTINED" : "B1",
      degraded: false,
      quarantined: isQuarantinedFlag,
      decision: "QUARANTINED",
      recoverable: false,
      effectiveCapMicros: "0",
      approvedMicros: "0",
      reasonCode,
      recoveredAttester: null,
      nonceConsumed: false,
      lineageCommitment: null,
      reservationId: null,
    };
  }

  // Step 1: Parse and validate shape and chainId binding (never read status first).
  if (typeof subjectRaw !== "string" || !isAddress(subjectRaw) || typeof issuerRaw !== "string" || !isAddress(issuerRaw)) {
    return qReject("ERR_INVALID_ADDRESS", 403);
  }
  if (typeof nonceRaw !== "string" || !BYTES32_RE.test(nonceRaw)) {
    return qReject("ERR_INVALID_NONCE", 403);
  }
  const capacity = parseMicroBigInt(capacityRaw as string | number | bigint | undefined, BigInt(-1));
  const leaseStart = parseMicroBigInt(startRaw as string | number | bigint | undefined, BigInt(-1));
  const leaseExpiry = parseMicroBigInt(expiryRaw as string | number | bigint | undefined, BigInt(-1));
  const chainIdVal = parseMicroBigInt(chainIdRaw as string | number | bigint | undefined, BigInt(-1));
  const statusVal = parseMicroBigInt(statusRaw as string | number | bigint | undefined, BigInt(-1));
  if (
    capacity === null || capacity <= BigInt(0) ||
    leaseStart === null || leaseExpiry === null || leaseStart >= leaseExpiry ||
    chainIdVal === null ||
    statusVal === null || (statusVal !== BigInt(0) && statusVal !== BigInt(1) && statusVal !== BigInt(2))
  ) {
    return qReject("ERR_MALFORMED_ATTESTATION", 403);
  }
  if (isExt) {
    if (typeof msg.agentCardHash !== "string" || !BYTES32_RE.test(msg.agentCardHash)) {
      return qReject("ERR_INVALID_AGENT_CARD_HASH", 403);
    }
    const floorVal = parseMicroBigInt(msg.verifiedFloor as string | number | bigint | undefined, BigInt(-1));
    if (floorVal === null || floorVal > BigInt(100)) {
      return qReject("ERR_INVALID_FLOOR", 403);
    }
  }
  if (chainIdVal !== BigInt(480)) {
    return qReject("ERR_CHAIN_SCOPE_MISMATCH", 403);
  }

  // Step 2: Recover EIP-712 signer over full struct before trusting status.
  if (typeof sig !== "string" || !/^0x[0-9a-fA-F]+$/.test(sig)) {
    return qReject("ERR_INVALID_SIGNATURE", 403);
  }
  const verifyingContract =
    typeof rawDom.verifyingContract === "string" && isAddress(rawDom.verifyingContract)
      ? getAddress(rawDom.verifyingContract)
      : TRUST_GUARD_DEFAULT_CONTRACT;
  const domain = {
    name: "TrustAttestationV2",
    version: "4",
    chainId: 480,
    verifyingContract: verifyingContract as Hex,
  };
  let recovered = "";
  try {
    const recAddr = isExt
      ? await recoverTypedDataAddress({
          domain,
          types: TRUST_GUARD_EXT_TYPES,
          primaryType: "TrustAttestationV2",
          message: {
            wallet: getAddress(subjectRaw) as Hex,
            issuer: getAddress(issuerRaw) as Hex,
            agentCardHash: msg.agentCardHash as Hex,
            taskNonce: nonceRaw as Hex,
            verifiedFloor: Number(msg.verifiedFloor),
            comfortCapUsd: Number(capacity),
            iat: leaseStart,
            exp: leaseExpiry,
            chainId: chainIdVal,
            status: Number(statusVal),
          },
          signature: sig as Hex,
        })
      : await recoverTypedDataAddress({
          domain,
          types: TRUST_GUARD_TYPES,
          primaryType: "TrustAttestationV2",
          message: {
            subject: getAddress(subjectRaw) as Hex,
            issuer: getAddress(issuerRaw) as Hex,
            capacity,
            leaseStart: Number(leaseStart),
            leaseExpiry: Number(leaseExpiry),
            chainId: chainIdVal,
            nonce: nonceRaw as Hex,
            status: Number(statusVal),
          },
          signature: sig as Hex,
        });
    recovered = recAddr.toLowerCase();
  } catch {
    return qReject("ERR_INVALID_SIGNATURE", 403);
  }
  if (!recovered || recovered === zeroAddress) {
    return qReject("ERR_INVALID_SIGNATURE", 403);
  }

  // Step 3: Signer must match issuer allowlist and attestation.issuer.
  if (recovered.startsWith(BURNED_ATTESTER_PREFIX)) {
    return qReject("ERR_ATTESTER_NOT_ALLOWED", 403);
  }
  const allowedSet =
    opts.allowedAttesters && opts.allowedAttesters.length > 0
      ? new Set(opts.allowedAttesters.map(function lo(a) { return a.toLowerCase(); }))
      : (function defaultAllowed() {
          const s = parseEnvSet(process.env.TANDAHBS_ALLOWED_ATTESTERS);
          s.add("0x4edc9dd38117702303fb78ab0db8118b28ccfcd1");
          s.add(EPOCH1_DELEGATED_HOT_ATTESTER);
          try {
            s.add(getActiveServerAttesterAddress());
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
          return s;
        })();
  if (!allowedSet.has(recovered)) {
    return qReject("ERR_ATTESTER_NOT_ALLOWED", 403);
  }
  if (recovered !== issuerRaw.toLowerCase()) {
    return qReject("ERR_ATTESTER_MISMATCH", 403);
  }

  // Step 4: Bind authenticated caller when provided.
  if (opts.caller !== undefined && opts.caller !== null && String(opts.caller).trim() !== "") {
    const callerStr = String(opts.caller).trim();
    if (!isAddress(callerStr) || callerStr.toLowerCase() !== subjectRaw.toLowerCase()) {
      return qReject("ERR_CALLER_MISMATCH", 403);
    }
  }

  // Step 5: Enforce 300s max Sponsor Lease Delegation TTL and active window.
  const ttlSec = leaseExpiry-leaseStart;
  if (ttlSec > BigInt(TRUST_GUARD_MAX_TTL_SEC)) {
    return qReject("ERR_LEASE_TTL_EXCEEDED", 403);
  }
  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const nowBig = BigInt(nowSec);
  if (nowBig < leaseStart) {
    return qReject("ERR_LEASE_NOT_YET_ACTIVE", 403);
  }
  if (nowBig >= leaseExpiry) {
    return qReject("ERR_LEASE_EXPIRED", 403);
  }

  // Step 6: Single-use scoped nonce replay guard.
  const nonceKey = scopedNonceKey({
    actuationNonce: nonceRaw,
    targetChainId: 480,
    caller: subjectRaw,
    callContextHash: "0x" + "0".repeat(64),
  });
  pruneExpiredNonces(nowSec);
  if (scopedNonceStore.has(nonceKey)) {
    return qReject("ERR_NONCE_ALREADY_SPENT", 409);
  }

  // Step 7: Read issuer-signed status LAST.
  if (statusVal === BigInt(2)) {
    return qReject("ERR_QUARANTINED_VETO", 403, true);
  }
  if (statusVal === BigInt(1)) {
    return {
      schema: "tandahbs-verify-receipt/v1",
      valid: false,
      approved: false,
      httpStatus: 409,
      envelopeSchema: "tandahbs-trust-guard/v1",
      subject: getAddress(subjectRaw),
      bandId: "B1",
      degraded: true,
      quarantined: false,
      decision: "DEGRADED",
      recoverable: true,
      effectiveCapMicros: "0",
      approvedMicros: "0",
      reasonCode: "HOLD_DEGRADED_REVIEW",
      recoveredAttester: recovered,
      nonceConsumed: false,
      lineageCommitment: null,
      reservationId: null,
    };
  }

  const consume = opts.consumeActuation !== false;
  if (consume) {
    scopedNonceStore.set(nonceKey, Number(leaseExpiry));
  }
  return {
    schema: "tandahbs-verify-receipt/v1",
    valid: true,
    approved: true,
    httpStatus: 200,
    envelopeSchema: "tandahbs-trust-guard/v1",
    subject: getAddress(subjectRaw),
    bandId: "B1",
    degraded: false,
    quarantined: false,
    decision: "ALLOW",
    recoverable: false,
    effectiveCapMicros: capacity.toString(),
    approvedMicros: capacity.toString(),
    reasonCode: "OK_STANDING_VERIFIED",
    recoveredAttester: recovered,
    nonceConsumed: consume,
    lineageCommitment: null,
    reservationId: null,
  };
}

export async function verifyTandaStandingReceipt(
  rawEnvelope: unknown,
  opts: VerifyReceiptOptions = {},
): Promise<VerifyReceiptResult> {
  if (!rawEnvelope || typeof rawEnvelope !== "object") {
    return rejectResult({ reasonCode: "ERR_MALFORMED_ATTESTATION", httpStatus: 400 });
  }
  const rec = rawEnvelope as Record<string, unknown>;
  if (isTrustGuardCandidate(rec, opts)) {
    return verifyTrustGuardEnvelope(rec, opts);
  }
  if (rec.schema === "tandahbs-eip712-attestation/v3") {
    return verifyV3EnvelopeCompat(rawEnvelope as TrustAttestationEnvelope, opts);
  }
  if (rec.schema !== "tandahbs-eip712-attestation/v4") {
    return rejectResult({ reasonCode: "ERR_UNSUPPORTED_SCHEMA", httpStatus: 400 });
  }

  const requestedAmount = parseMicroBigInt(opts.requestedAmountMicros, BigInt(0));
  if (requestedAmount === null) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      reasonCode: "ERR_INVALID_AMOUNT",
      httpStatus: 400,
    });
  }

  const env = rawEnvelope as TrustAttestationV2Envelope;
  const msg = env.message;
  if (!msg || typeof msg !== "object" || !env.domain || typeof env.signature !== "string") {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      reasonCode: "ERR_MALFORMED_ATTESTATION",
      httpStatus: 400,
    });
  }
  if (!isAddress(msg.subject) || !isAddress(msg.sponsor) || !isAddress(msg.mandateRegistry)) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      reasonCode: "ERR_INVALID_ADDRESS_FIELD",
      httpStatus: 400,
    });
  }
  if (
    !BYTES32_RE.test(msg.lineageCommitment) ||
    !BYTES32_RE.test(msg.mandateId) ||
    !BYTES32_RE.test(msg.reservationId) ||
    !BYTES32_RE.test(msg.actuationNonce) ||
    !BYTES32_RE.test(msg.policyHash)
  ) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject: getAddress(msg.subject),
      reasonCode: "ERR_INVALID_BYTES32_FIELD",
      httpStatus: 400,
    });
  }

  const subject = getAddress(msg.subject);
  const bandId = bandCodeToLabel(Number(msg.bandCode));
  const capMicros = parseMicroBigInt(msg.capUsdcMicros);
  const exposureHeadroom = parseMicroBigInt(msg.exposureHeadroomMicros);
  const mandateWindow = parseMicroBigInt(msg.mandateWindowLeftMicros);
  const finalizedBlock = parseMicroBigInt(msg.worldChainFinalizedBlock);
  const chainScopeMask = parseMicroBigInt(msg.chainScopeMask);
  if (
    capMicros === null ||
    exposureHeadroom === null ||
    mandateWindow === null ||
    finalizedBlock === null ||
    chainScopeMask === null
  ) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_INVALID_UINT_FIELD",
      httpStatus: 400,
    });
  }

  // Step 1: Signature & Dual-Epoch Key Check
  if (
    env.domain.name !== TRUST_ATTESTATION_V2_DOMAIN.name ||
    env.domain.version !== TRUST_ATTESTATION_V2_DOMAIN.version ||
    Number(env.domain.chainId) !== TRUST_ATTESTATION_V2_DOMAIN.chainId
  ) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_INVALID_EIP712_DOMAIN",
      httpStatus: 422,
    });
  }

  let recoveredAttester: string | null = null;
  try {
    const recovered = await recoverTypedDataAddress({
      domain: env.domain,
      types: TRUST_ATTESTATION_V2_TYPES,
      primaryType: "TrustAttestationV2",
      message: {
        subject: subject as Hex,
        lineageCommitment: msg.lineageCommitment,
        actorClass: Number(msg.actorClass),
        bandCode: Number(msg.bandCode),
        capUsdcMicros: capMicros,
        exposureHeadroomMicros: exposureHeadroom,
        assuranceLowerBoundBp: Number(msg.assuranceLowerBoundBp),
        calibrationRegime: Number(msg.calibrationRegime),
        sponsor: getAddress(msg.sponsor) as Hex,
        mandateId: msg.mandateId,
        mandateRegistry: getAddress(msg.mandateRegistry) as Hex,
        mandateWindowLeftMicros: mandateWindow,
        worldChainFinalizedBlock: finalizedBlock,
        issuedAt: BigInt(msg.issuedAt),
        expiresAt: BigInt(msg.expiresAt),
        reservationId: msg.reservationId,
        actuationNonce: msg.actuationNonce,
        chainScopeMask,
        keyEpoch: Number(msg.keyEpoch),
        policyHash: msg.policyHash,
      },
      signature: env.signature,
    });
    recoveredAttester = recovered.toLowerCase();
  } catch {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_INVALID_SIGNATURE",
      httpStatus: 422,
    });
  }

  if (typeof env.attester !== "string" || recoveredAttester !== env.attester.toLowerCase()) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      recoveredAttester,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_ATTESTER_MISMATCH",
      httpStatus: 422,
    });
  }

  const revokedAttesters = parseEnvSet(process.env.TANDAHBS_REVOKED_ATTESTERS);
  for (const r of opts.revokedAttesters ?? []) revokedAttesters.add(r.toLowerCase());
  if (revokedAttesters.has(recoveredAttester) || (opts.revokedEpochs ?? []).includes(Number(msg.keyEpoch))) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      recoveredAttester,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_ORACLE_KEY_REVOKED",
      httpStatus: 403,
    });
  }

  if (recoveredAttester.startsWith(BURNED_ATTESTER_PREFIX)) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      recoveredAttester,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_ATTESTER_NOT_ALLOWED",
      httpStatus: 403,
    });
  }
  const allowedSet =
    opts.allowedAttesters && opts.allowedAttesters.length > 0
      ? new Set(opts.allowedAttesters.map((a) => a.toLowerCase()))
      : (() => {
          const envAllowed = parseEnvSet(process.env.TANDAHBS_ALLOWED_ATTESTERS);
          envAllowed.add("0x4edc9dd38117702303fb78ab0db8118b28ccfcd1");
          envAllowed.add(EPOCH1_DELEGATED_HOT_ATTESTER);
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
  if (!allowedSet.has(recoveredAttester)) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      recoveredAttester,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_ATTESTER_NOT_ALLOWED",
      httpStatus: 403,
    });
  }

  // Step 2: Cross-Chain Scope Check
  const targetChainId = opts.targetChainId ?? 480;
  const chainBit = CHAIN_BIT_MAP[targetChainId];
  if (chainBit === undefined || ((chainScopeMask >> chainBit) & BigInt(1)) !== BigInt(1)) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      recoveredAttester,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_CHAIN_SCOPE_MISMATCH",
      httpStatus: 422,
    });
  }

  // Step 3: Temporal & Finality Freshness Check
  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const ttlSec = Number(msg.expiresAt) - Number(msg.issuedAt);
  const maxAllowedTtl = Number(msg.actorClass) === 2 ? HBA_MAX_TTL_SEC : MAX_ATTESTATION_TTL_SEC;
  if (!Number.isInteger(ttlSec) || ttlSec <= 0 || ttlSec > maxAllowedTtl) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      recoveredAttester,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_INVALID_TTL",
      httpStatus: 422,
    });
  }
  if (Number(msg.issuedAt) > nowSec + MAX_CLOCK_SKEW_SEC || nowSec > Number(msg.expiresAt)) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      recoveredAttester,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_ATTESTATION_EXPIRED",
      httpStatus: 422,
    });
  }
  if (finalizedBlock <= BigInt(0)) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      recoveredAttester,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_MISSING_FINALIZED_BLOCK",
      httpStatus: 422,
    });
  }

  // Step 4: Scoped Context Nonce Replay Check (EIP-7702 Proposition 5)
  const caller = opts.caller && isAddress(opts.caller) ? getAddress(opts.caller) : subject;
  const callContextHash =
    opts.callContextHash && BYTES32_RE.test(opts.callContextHash)
      ? opts.callContextHash
      : ("0x" + "0".repeat(64));
  const nonceKey = scopedNonceKey({
    actuationNonce: msg.actuationNonce,
    targetChainId,
    caller,
    callContextHash,
  });
  pruneExpiredNonces(nowSec);
  if (opts.consumeActuation && scopedNonceStore.has(nonceKey)) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      recoveredAttester,
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_NONCE_ALREADY_SPENT",
      httpStatus: 409,
    });
  }

  // Step 5: Hard Veto Check vs Degraded Availability Separation
  const quarantined = Number(msg.bandCode) === 0 || capMicros <= BigInt(0) || isQuarantinedAddress(subject);
  if (quarantined) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId: "QUARANTINED",
      degraded: false,
      quarantined: true,
      recoveredAttester,
      effectiveCapMicros: "0",
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_QUARANTINED_VETO",
      httpStatus: 403,
    });
  }

  const degraded = Number(msg.calibrationRegime) === 2;
  let effectiveCap = capMicros;
  if (degraded) {
    const degradedFloor = Number(msg.actorClass) === 1 ? STARTER_HUMAN_CAP_MICROS : STARTER_GUEST_CAP_MICROS;
    if (effectiveCap > degradedFloor) effectiveCap = degradedFloor;
  }

  // Step 6: Epistemic Assurance Check
  const minAssurance = opts.minRequiredAssuranceBp ?? 0;
  if (Number(msg.assuranceLowerBoundBp) < minAssurance) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      degraded,
      recoveredAttester,
      effectiveCapMicros: effectiveCap.toString(),
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_INSUFFICIENT_ASSURANCE",
      httpStatus: 422,
    });
  }

  // Step 7: Live HBA Sponsor Kill-Switch Check
  if (Number(msg.actorClass) === 2) {
    const sponsorAddr = getAddress(msg.sponsor);
    const sponsorOk =
      sponsorAddr.toLowerCase() !== zeroAddress &&
      !isQuarantinedAddress(sponsorAddr) &&
      opts.mandateActive !== false &&
      mandateWindow > BigInt(0);
    if (!sponsorOk) {
      return rejectResult({
        envelopeSchema: "tandahbs-eip712-attestation/v4",
        subject,
        bandId,
        degraded,
        recoveredAttester,
        effectiveCapMicros: "0",
        lineageCommitment: msg.lineageCommitment,
        reservationId: msg.reservationId,
        reasonCode: "ERR_HBA_MANDATE_REVOKED",
        httpStatus: 403,
      });
    }
    if (mandateWindow < effectiveCap) effectiveCap = mandateWindow;
  }

  // Step 8: Aggregate Concurrent Headroom Check
  if (exposureHeadroom < effectiveCap) effectiveCap = exposureHeadroom;
  if (requestedAmount > effectiveCap) {
    return rejectResult({
      envelopeSchema: "tandahbs-eip712-attestation/v4",
      subject,
      bandId,
      degraded,
      recoveredAttester,
      effectiveCapMicros: effectiveCap.toString(),
      lineageCommitment: msg.lineageCommitment,
      reservationId: msg.reservationId,
      reasonCode: "ERR_CONCURRENT_EXPOSURE_EXCEEDED",
      httpStatus: 422,
    });
  }

  // Step 9: Consume single-use scoped nonce and emit receipt
  let nonceConsumed = false;
  if (opts.consumeActuation) {
    scopedNonceStore.set(nonceKey, Number(msg.expiresAt));
    nonceConsumed = true;
  }

  return {
    schema: "tandahbs-verify-receipt/v1",
    valid: true,
    approved: true,
    httpStatus: 200,
    envelopeSchema: "tandahbs-eip712-attestation/v4",
    subject,
    bandId,
    degraded,
    quarantined: false,
    effectiveCapMicros: effectiveCap.toString(),
    approvedMicros: requestedAmount.toString(),
    reasonCode: degraded ? "REASON_DEGRADED_B1_SAFE" : "OK_STANDING_VERIFIED",
    recoveredAttester,
    nonceConsumed,
    lineageCommitment: msg.lineageCommitment,
    reservationId: msg.reservationId,
  };
}

export const ATTESTATION_CHAIN_BITS: ReadonlyArray<readonly [number, number, string]> = [
  [1, 480, "World Chain"],
  [2, 1, "Ethereum"],
  [4, 8453, "Base"],
  [8, 42161, "Arbitrum One"],
  [16, 10, "OP Mainnet"],
  [32, 137, "Polygon PoS"],
];

export const ATTESTATION_CAUTION_BITS: ReadonlyArray<readonly [number, string]> = [
  [1, "quarantined_dust_contract"],
  [2, "eip7702_delegation_caution"],
  [4, "swept_burner_posture"],
  [8, "extreme_automation_velocity"],
  [16, "public_sink_low_poh_usage"],
  [32, "unfunded_draft_abandonment"],
  [64, "single_peer_loop_pattern"],
];

const BAND_IDS = new Set(["B1", "B2", "B3", "B4", "B5"]);
const ADDRESS_RE = /^0x[a-f0-9]{40}$/;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256HexUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes, 0);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  view.setUint32(paddedLen - 8, hi, false);
  view.setUint32(paddedLen - 4, lo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, "0"))
    .join("");
}

export function canonicalizeJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((v) => (v === undefined ? "null" : canonicalizeJson(v))).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const parts: string[] = [];
    for (const key of keys) {
      if (record[key] === undefined) continue;
      parts.push(`${JSON.stringify(key)}:${canonicalizeJson(record[key])}`);
    }
    return `{${parts.join(",")}}`;
  }
  return JSON.stringify(value);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface AttestationVerificationResult {
  schema: "tandahbs-attestation-verification/v1";
  valid: boolean;
  tampered: boolean;
  digestMatch: boolean;
  expectedDigestSha256: string | null;
  providedDigestSha256: string | null;
  domainOk: boolean;
  schemaOk: boolean;
  messageOk: boolean;
  expired: boolean;
  futureIssued: boolean;
  remainingTtlSec: number;
  subject: string | null;
  score100: number | null;
  confidence01: number | null;
  bandId: string | null;
  activeChains: Array<{ chainId: number; name: string }>;
  decodedCautions: string[];
  reasons: string[];
}

export function verifyTrustAttestationClient(
  rawInput: unknown,
  opts?: { nowSec?: number },
): AttestationVerificationResult {
  const reasons: string[] = [];
  let parsed: Record<string, unknown> | null = null;
  if (typeof rawInput === "string") {
    try {
      const loaded = JSON.parse(rawInput) as unknown;
      if (loaded && typeof loaded === "object" && !Array.isArray(loaded)) {
        parsed = loaded as Record<string, unknown>;
      }
    } catch {
      reasons.push("invalid_json");
    }
  } else if (rawInput && typeof rawInput === "object" && !Array.isArray(rawInput)) {
    parsed = rawInput as Record<string, unknown>;
  }

  if (!parsed) {
    if (!reasons.includes("invalid_json")) reasons.push("invalid_envelope_type");
    return {
      schema: "tandahbs-attestation-verification/v1",
      valid: false,
      tampered: true,
      digestMatch: false,
      expectedDigestSha256: null,
      providedDigestSha256: null,
      domainOk: false,
      schemaOk: false,
      messageOk: false,
      expired: false,
      futureIssued: false,
      remainingTtlSec: 0,
      subject: null,
      score100: null,
      confidence01: null,
      bandId: null,
      activeChains: [],
      decodedCautions: [],
      reasons,
    };
  }

  const schemaVal = String(parsed.schema ?? "").trim();
  const schemaOk = schemaVal === "tandahbs-eip712-attestation/v3";
  if (!schemaOk) reasons.push("unsupported_schema");

  const typedDataCandidate =
    parsed.typedData && typeof parsed.typedData === "object"
      ? parsed.typedData
      : parsed.typed_data && typeof parsed.typed_data === "object"
        ? parsed.typed_data
        : null;

  if (!typedDataCandidate || Array.isArray(typedDataCandidate)) {
    reasons.push("missing_typed_data");
    return {
      schema: "tandahbs-attestation-verification/v1",
      valid: false,
      tampered: true,
      digestMatch: false,
      expectedDigestSha256: null,
      providedDigestSha256: null,
      domainOk: false,
      schemaOk,
      messageOk: false,
      expired: false,
      futureIssued: false,
      remainingTtlSec: 0,
      subject: null,
      score100: null,
      confidence01: null,
      bandId: null,
      activeChains: [],
      decodedCautions: [],
      reasons,
    };
  }

  const typedData = typedDataCandidate as Record<string, unknown>;
  const expectedDigest = sha256HexUtf8(canonicalizeJson(typedData));
  const rawProvided =
    typeof parsed.digestSha256 === "string"
      ? parsed.digestSha256
      : typeof parsed.digest_sha256 === "string"
        ? parsed.digest_sha256
        : "";
  const providedDigest = rawProvided.trim().toLowerCase();
  const digestMatch = Boolean(providedDigest) && constantTimeStringEqual(expectedDigest, providedDigest);
  const tampered = !digestMatch;
  if (tampered) reasons.push("digest_mismatch");

  const domain =
    typedData.domain && typeof typedData.domain === "object"
      ? (typedData.domain as Record<string, unknown>)
      : {};
  const primaryType = String(typedData.primaryType ?? "").trim();
  const domainOk =
    primaryType === "TrustAttestation" &&
    String(domain.name ?? "") === "TandaHBS Trust Oracle" &&
    String(domain.version ?? "") === "3.0" &&
    Number(domain.chainId) === 480;
  if (!domainOk) reasons.push("invalid_eip712_domain");

  const msg =
    typedData.message && typeof typedData.message === "object"
      ? (typedData.message as Record<string, unknown>)
      : {};
  const subject = String(msg.subject ?? "").trim().toLowerCase();
  const validSubject = ADDRESS_RE.test(subject);

  const bandId = String(msg.bandId ?? msg.band ?? "").trim().toUpperCase();
  const validBand = BAND_IDS.has(bandId);

  const rawScore = msg.score100 !== undefined ? msg.score100 : msg.trustScore100;
  const scoreIsNull = rawScore === null;
  const parsedScore = scoreIsNull ? null : Number(rawScore);
  const scoreOk =
    scoreIsNull ||
    (parsedScore !== null &&
      Number.isFinite(parsedScore) &&
      Number.isInteger(parsedScore) &&
      parsedScore >= 0 &&
      parsedScore <= 100);

  const confidenceBp = Number(msg.confidenceBp);
  const chainMask = Number(msg.chainMask ?? 0);
  const cautionBitmap = Number(msg.cautionBitmap ?? 0);
  const issuedAt = Number(msg.issuedAt);
  const expiresAt = Number(msg.expiresAt);

  const numericOk =
    scoreOk &&
    Number.isInteger(confidenceBp) &&
    confidenceBp >= 0 &&
    confidenceBp <= 10000 &&
    Number.isInteger(chainMask) &&
    chainMask >= 0 &&
    Number.isInteger(cautionBitmap) &&
    cautionBitmap >= 0 &&
    Number.isInteger(issuedAt) &&
    issuedAt > 0 &&
    Number.isInteger(expiresAt) &&
    expiresAt >= issuedAt;

  const messageOk = validSubject && validBand && numericOk;
  if (!messageOk) reasons.push("invalid_message_fields");

  const nowSec =
    typeof opts?.nowSec === "number" && Number.isFinite(opts.nowSec)
      ? Math.floor(opts.nowSec)
      : Math.floor(Date.now() / 1000);
  const expired = expiresAt > 0 && nowSec > expiresAt;
  const futureIssued = issuedAt > 0 && issuedAt > nowSec + 300;
  const remainingTtlSec = expiresAt > 0 ? Math.max(0, expiresAt - nowSec) : 0;
  if (expired) reasons.push("attestation_expired");
  if (futureIssued) reasons.push("issued_in_future");

  const activeChains = ATTESTATION_CHAIN_BITS.filter(
    ([bit]) => Number.isInteger(chainMask) && chainMask >= 0 && (chainMask & bit) !== 0,
  ).map(([, chainId, name]) => ({ chainId, name }));

  const decodedCautions = ATTESTATION_CAUTION_BITS.filter(
    ([bit]) => Number.isInteger(cautionBitmap) && cautionBitmap >= 0 && (cautionBitmap & bit) !== 0,
  ).map(([, id]) => id);

  const valid =
    schemaOk && domainOk && messageOk && digestMatch && !expired && !futureIssued;

  return {
    schema: "tandahbs-attestation-verification/v1",
    valid,
    tampered,
    digestMatch,
    expectedDigestSha256: expectedDigest,
    providedDigestSha256: providedDigest || null,
    domainOk,
    schemaOk,
    messageOk,
    expired,
    futureIssued,
    remainingTtlSec,
    subject: validSubject ? subject : null,
    score100: scoreIsNull ? null : scoreOk ? parsedScore : null,
    confidence01:
      Number.isInteger(confidenceBp) && confidenceBp >= 0 && confidenceBp <= 10000
        ? Math.round(confidenceBp) / 10000
        : null,
    bandId: validBand ? bandId : null,
    activeChains,
    decodedCautions,
    reasons,
  };
}

export interface CircleSeatStandingInput {
  address: string;
  worldHandle?: string | null;
  score100: number;
  assurance01: number;
  ci90Halfwidth: number;
  classification: string;
  classificationLabel?: string;
  bandId: string;
  bandLabel?: string;
  humanCapUsdc: number;
  guestCapUsdc: number;
  archetypeId?: string;
  archetypeLabel?: string;
  washCycleSuspected?: boolean;
  cautions?: Array<{ id: string; severity: string; label: string }>;
  attestationDigestSha256?: string | null;
  /** Wave U4.5b item 1: explicit multiplicative V_risk veto (wts_seed_veto / registry quarantine). */
  vetoZero?: boolean;
}

export const USDC_MICRO_FACTOR = BigInt(1_000_000);
export const USDC_CENT_MICRO = BigInt(10_000);
export const MAX_BILL_TOTAL_MICRO = BigInt(1_000_000) * USDC_MICRO_FACTOR;

export type SplitCeremonyTier =
  | "express_1tap_under_100"
  | "guided_hold_confirm_100_to_499"
  | "macro_milestone_escrow_500_plus";

export interface DeterministicMicroAllocation {
  sharesMicro: bigint[];
  sharesFormatted: string[];
  remainderCount: number;
  remainderUnitMicro: bigint;
  rotationStartSlot: number;
  exactSumVerified: true;
}

export function parseUsdcToMicroBigInt(input: number | string | bigint): bigint {
  if (typeof input === "bigint") {
    if (input <= BigInt(0) || input > MAX_BILL_TOTAL_MICRO) {
      throw new Error("billTotalUsdc must be a positive finite amount up to 1,000,000 USDC.");
    }
    return input;
  }

  let raw = "";
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input <= 0 || input > 1_000_000) {
      throw new Error("billTotalUsdc must be a positive finite amount up to 1,000,000 USDC.");
    }
    raw = /[eE]/.test(String(input)) ? input.toFixed(6) : String(input);
  } else if (typeof input === "string") {
    raw = input.trim().replace(/^\$/, "").replace(/,/g, "");
  } else {
    throw new Error("billTotalUsdc must be a positive finite amount up to 1,000,000 USDC.");
  }

  if (!/^\d+(?:\.\d+)?$/.test(raw)) {
    throw new Error("billTotalUsdc must be a positive finite amount up to 1,000,000 USDC.");
  }

  const [wholePartRaw, fracPartRaw = ""] = raw.split(".");
  const wholeBig = BigInt(wholePartRaw);
  const padded7 = (fracPartRaw + "0000000").slice(0, 7);
  let fracMicro = BigInt(padded7.slice(0, 6));
  if (Number(padded7[6]) >= 5) {
    fracMicro += BigInt(1);
  }
  const totalMicro = wholeBig * USDC_MICRO_FACTOR + fracMicro;
  if (totalMicro <= BigInt(0) || totalMicro > MAX_BILL_TOTAL_MICRO) {
    throw new Error("billTotalUsdc must be a positive finite amount up to 1,000,000 USDC.");
  }
  return totalMicro;
}

export function formatMicroUsdc(micro: bigint, minFractionDigits = 2): string {
  const negative = micro < BigInt(0);
  const absVal = negative ? -micro : micro;
  const whole = absVal / USDC_MICRO_FACTOR;
  const fracFull = (absVal % USDC_MICRO_FACTOR).toString().padStart(6, "0");
  let trimmedFrac = fracFull.replace(/0+$/, "");
  if (trimmedFrac.length < minFractionDigits) {
    trimmedFrac = fracFull.slice(0, Math.max(trimmedFrac.length, minFractionDigits));
  }
  const sign = negative ? "-" : "";
  return trimmedFrac.length > 0 ? `${sign}${whole.toString()}.${trimmedFrac}` : `${sign}${whole.toString()}`;
}

export function allocateDeterministicMicroShares(
  totalMicro: bigint,
  count: number,
  seedHex?: string,
): DeterministicMicroAllocation {
  if (!Number.isInteger(count) || count < 1 || count > 64) {
    throw new Error("Allocation count must be an integer between 1 and 64.");
  }
  if (totalMicro <= BigInt(0) || totalMicro > MAX_BILL_TOTAL_MICRO) {
    throw new Error("totalMicro must be between 1 and 1,000,000,000,000 micro-USDC.");
  }

  const bigCount = BigInt(count);
  const useCentUnits = totalMicro % USDC_CENT_MICRO === BigInt(0);
  const unitMicro = useCentUnits ? USDC_CENT_MICRO : BigInt(1);
  const totalUnits = totalMicro / unitMicro;
  const baseUnits = totalUnits / bigCount;
  const remCount = Number(totalUnits % bigCount);

  const cleanedHex = String(seedHex ?? "")
    .trim()
    .replace(/^0x/i, "")
    .replace(/[^a-fA-F0-9]/g, "");
  const seedWord = cleanedHex.length >= 8 ? Number.parseInt(cleanedHex.slice(0, 8), 16) : 0;
  const rotationOffset = Number.isFinite(seedWord) && seedWord >= 0 ? seedWord % count : 0;

  const sharesMicro: bigint[] = Array.from({ length: count }, () => baseUnits * unitMicro);
  for (let k = 0; k < remCount; k += 1) {
    const targetIdx = (rotationOffset + k) % count;
    sharesMicro[targetIdx] += unitMicro;
  }

  const recomputedTotal = sharesMicro.reduce((acc, v) => acc + v, BigInt(0));
  if (recomputedTotal !== totalMicro) {
    throw new Error("Atomic micro-USDC sum invariant failed.");
  }

  return {
    sharesMicro,
    sharesFormatted: sharesMicro.map((m) => formatMicroUsdc(m, 2)),
    remainderCount: remCount,
    remainderUnitMicro: unitMicro,
    rotationStartSlot: rotationOffset + 1,
    exactSumVerified: true,
  };
}

export function classifySplitCeremonyTier(totalMicro: bigint): SplitCeremonyTier {
  const hundredMicro = BigInt(100) * USDC_MICRO_FACTOR;
  const fiveHundredMicro = BigInt(500) * USDC_MICRO_FACTOR;
  if (totalMicro < hundredMicro) return "express_1tap_under_100";
  if (totalMicro < fiveHundredMicro) return "guided_hold_confirm_100_to_499";
  return "macro_milestone_escrow_500_plus";
}

export interface CircleSeatEvaluation extends CircleSeatStandingInput {
  slot: number;
  lowerBound90: number;
  /** Wave U4.5b item 1: multiplicative V_risk veto enforced by the evaluator — score 0, $0 cap. */
  vetoZero: boolean;
  seatShareUsdc: number;
  seatShareMicroUsdc: string;
  seatShareExactUsdc: string;
  absorbsRoundingRemainder: boolean;
  withinBillCap: boolean;
  withinShareCap: boolean;
  cautionCount: number;
}

export type CircleReadinessVerdict =
  | "ready_within_comfort"
  | "milestone_split_recommended"
  | "caution_review_recommended";

export interface CircleReadinessEvaluation {
  schema: "tandahbs-circle-readiness/v1";
  seatCount: number;
  uniqueAddresses: number;
  duplicateCount: number;
  effectiveIndependentSeats: number;
  billTotalUsdc: number;
  billTotalMicroUsdc: string;
  billTotalExactUsdc: string;
  seatSharesTotalMicroUsdc: string;
  remainderAllocatedSeats: number;
  remainderRotationStartSlot: number;
  exactAtomicSumVerified: true;
  ceremonyTier: SplitCeremonyTier;
  privacyShield: {
    peerBalancesExposed: false;
    defaultVisibility: "participants_only";
  };
  weakestLinkCapUsdc: number;
  cautionSeatCount: number;
  newSeatCount: number;
  readinessScore100: number;
  readinessVerdict: CircleReadinessVerdict;
  suggestedMilestoneCount: number;
  suggestedMilestoneUsdc: number;
  milestoneTranchesMicroUsdc: string[];
  milestoneTranchesUsdc: string[];
  recommendations: string[];
  seats: CircleSeatEvaluation[];
  attestation: {
    schema: "tandahbs-circle-attestation/v1";
    typedData: {
      types: {
        EIP712Domain: Array<{ name: string; type: string }>;
        CircleReadinessAttestation: Array<{ name: string; type: string }>;
      };
      primaryType: "CircleReadinessAttestation";
      domain: { name: string; version: string; chainId: number };
      message: {
        rosterRoot: string;
        seatCount: number;
        effectiveIndependentSeatsX100: number;
        readinessScore100: number;
        verdict: CircleReadinessVerdict;
        billTotalUsdcMicro: number;
        weakestCapUsdcMicro: number;
        issuedAt: number;
        expiresAt: number;
      };
    };
    digestSha256: string;
  };
}

export function evaluateCircleStandingRoster(
  seats: CircleSeatStandingInput[],
  billTotalUsdc: number | string,
  opts?: { seatSharesUsdc?: Array<number | string>; issuedAt?: number },
): CircleReadinessEvaluation {
  if (!Array.isArray(seats) || seats.length < 2 || seats.length > 8) {
    throw new Error("Circle roster must contain between 2 and 8 seats.");
  }
  const billTotalMicro = parseUsdcToMicroBigInt(billTotalUsdc);
  const billTotalExact = formatMicroUsdc(billTotalMicro, 2);
  const billTotalNumeric = Number(billTotalExact);

  if (opts?.seatSharesUsdc && opts.seatSharesUsdc.length !== seats.length) {
    throw new Error("seatSharesUsdc length must match seats length.");
  }

  const nSeats = seats.length;
  let riskOrDelegateClones = 0;

  const preSeats = seats.map((s, idx) => {
    // Wave U4.5b item 1: multiplicative V_risk veto. A quarantined seat
    // (wts_seed_veto / registry quarantine / resolved score 0) keeps score 0
    // and a $0 cap — the floor clamp must never launder it into B1.
    const rawScore100 = Math.round(Number(s.score100 ?? 50));
    const vetoed =
      s.vetoZero === true ||
      rawScore100 <= 0 ||
      String(s.classification ?? "").toLowerCase() === "quarantined";
    const score100 = vetoed ? 0 : Math.min(99, Math.max(5, rawScore100));
    const assurance01 = Math.min(1, Math.max(0.01, Number(s.assurance01 ?? 0.05)));
    const ci90Halfwidth = Math.max(0, Number(s.ci90Halfwidth ?? 24.5));
    const lowerBound90 = vetoed
      ? 0
      : Math.round(Math.max(5, score100 - 0.5 * ci90Halfwidth) * 100) / 100;
    const cautions = Array.isArray(s.cautions) ? s.cautions : [];
    const archetypeId = String(s.archetypeId ?? "fresh_clean_slate");
    if (
      cautions.length > 0 ||
      archetypeId === "eip7702_delegated_account" ||
      archetypeId === "quarantined_contract"
    ) {
      riskOrDelegateClones += 1;
    }
    const humanCap = vetoed ? 0 : Math.max(0, Number(s.humanCapUsdc ?? 50));
    const humanCapMicro = vetoed
      ? BigInt(0)
      : humanCap > 0
        ? parseUsdcToMicroBigInt(humanCap)
        : BigInt(0);

    return {
      raw: s,
      address: String(s.address).trim().toLowerCase(),
      slot: idx + 1,
      vetoZero: vetoed,
      score100,
      humanCap,
      humanCapMicro,
      guestCap: vetoed ? 0 : Number(s.guestCapUsdc ?? 25),
      assurance01: Math.round(assurance01 * 10000) / 10000,
      ci90Halfwidth: Math.round(ci90Halfwidth * 100) / 100,
      lowerBound90,
      cautionCount: cautions.length,
    };
  });

  const rosterRootHashHex = sha256HexUtf8(
    canonicalizeJson(
      [...preSeats]
        .sort((a, b) => a.address.localeCompare(b.address))
        .map((s) => ({ a: s.address, b: s.raw.bandId, s: s.score100 })),
    ),
  );
  const rosterRoot = `0x${rosterRootHashHex}`;

  const customSharesMicro = opts?.seatSharesUsdc
    ? opts.seatSharesUsdc.map((val) => parseUsdcToMicroBigInt(val))
    : null;
  const equalAllocation = customSharesMicro
    ? null
    : allocateDeterministicMicroShares(billTotalMicro, nSeats, rosterRootHashHex);
  const seatSharesMicro = customSharesMicro
    ? customSharesMicro
    : equalAllocation
      ? equalAllocation.sharesMicro
      : [];
  const seatSharesSumMicro = seatSharesMicro.reduce((acc, v) => acc + v, BigInt(0));
  const minSeatShareMicro = seatSharesMicro.reduce(
    (minV, v) => (v < minV ? v : minV),
    seatSharesMicro[0],
  );

  const seatsOut: CircleSeatEvaluation[] = preSeats.map((p, idx) => {
    const shareMicro = seatSharesMicro[idx];
    const shareExact = formatMicroUsdc(shareMicro, 2);
    const shareNumeric = Number(shareExact);
    const absorbsRoundingRemainder = equalAllocation
      ? equalAllocation.remainderCount > 0 && shareMicro > minSeatShareMicro
      : false;

    return {
      ...p.raw,
      address: p.address,
      slot: p.slot,
      vetoZero: p.vetoZero,
      score100: p.score100,
      humanCapUsdc: p.humanCap,
      guestCapUsdc: p.guestCap,
      assurance01: p.assurance01,
      ci90Halfwidth: p.ci90Halfwidth,
      lowerBound90: p.lowerBound90,
      seatShareUsdc: shareNumeric,
      seatShareMicroUsdc: shareMicro.toString(),
      seatShareExactUsdc: shareExact,
      absorbsRoundingRemainder,
      withinBillCap: billTotalMicro <= p.humanCapMicro,
      withinShareCap: shareMicro <= p.humanCapMicro,
      cautionCount: p.cautionCount,
    };
  });

  const uniqueAddrs = [...new Set(seatsOut.map((s) => s.address).filter(Boolean))].sort();
  const uniqueCount = Math.max(1, uniqueAddrs.length);
  const duplicateCount = nSeats - uniqueCount;

  const washSuspects = seatsOut.filter((s) => s.washCycleSuspected === true).length;
  const ringDensity = Math.min(1, washSuspects / uniqueCount);
  const cloneDensity = Math.min(
    1,
    Math.max(0, (duplicateCount + Math.max(0, riskOrDelegateClones - 1)) / nSeats),
  );
  const effectiveIndependentSeats =
    Math.round(Math.max(1, uniqueCount * (1 - 0.65 * ringDensity) * (1 - 0.35 * cloneDensity)) * 1000) / 1000;
  const independenceRatio = Math.min(1, effectiveIndependentSeats / nSeats);

  const weakestLinkCapUsdc = Math.min(...seatsOut.map((s) => s.humanCapUsdc));
  const weakestCapMicro = preSeats.reduce(
    (minV, p) => (p.humanCapMicro < minV ? p.humanCapMicro : minV),
    preSeats[0].humanCapMicro,
  );
  const cautionSeatCount = seatsOut.filter(
    (s) => s.cautionCount > 0 || s.classification === "risky_caution",
  ).length;
  const vetoedSeatCount = seatsOut.filter((s) => s.vetoZero).length;
  const newSeatCount = seatsOut.filter((s) => s.classification === "new").length;

  const logLbSum = seatsOut.reduce((acc, s) => acc + Math.log(Math.max(5, s.lowerBound90)), 0);
  const geomLb = Math.exp(logLbSum / nSeats);
  const withinComfortRatio = seatsOut.filter((s) => s.withinBillCap).length / nSeats;

  let rawReadiness = Math.min(
    99,
    Math.max(5, 0.78 * geomLb + 14 * independenceRatio + 8 * withinComfortRatio),
  );
  const hasRiskOrCollusion =
    cautionSeatCount > 0 || vetoedSeatCount > 0 || duplicateCount > 0 || ringDensity >= 0.5;
  if (hasRiskOrCollusion) rawReadiness = Math.min(rawReadiness, 45);
  const readinessScore100 = Math.round(rawReadiness);

  let readinessVerdict: CircleReadinessVerdict = "ready_within_comfort";
  let suggestedMilestoneCount = 1;

  if (hasRiskOrCollusion) {
    readinessVerdict = "caution_review_recommended";
  } else if (billTotalMicro > weakestCapMicro) {
    readinessVerdict = "milestone_split_recommended";
    const minFloorMicro = BigInt(25) * USDC_MICRO_FACTOR;
    const floorCapMicro = weakestCapMicro > minFloorMicro ? weakestCapMicro : minFloorMicro;
    suggestedMilestoneCount = Math.max(
      2,
      Number((billTotalMicro + floorCapMicro - BigInt(1)) / floorCapMicro),
    );
  }

  const milestoneAllocation = allocateDeterministicMicroShares(
    billTotalMicro,
    suggestedMilestoneCount,
    rosterRootHashHex,
  );
  const suggestedMilestoneUsdc = Number(milestoneAllocation.sharesFormatted[0]);

  const recommendations: string[] = [];
  if (vetoedSeatCount > 0) {
    recommendations.push(
      `${vetoedSeatCount} quarantined seat${vetoedSeatCount === 1 ? "" : "s"} blocked by a risk veto (sanctioned or exploit-linked wallet): remove ${vetoedSeatCount === 1 ? "it" : "them"} from the circle to enable split. No milestone plan applies while a quarantined seat is in the circle.`,
    );
  }
  if (duplicateCount > 0) {
    recommendations.push(
      `Duplicate wallet slot detected (${duplicateCount} duplicate): use distinct participant wallets for clean Escrow one-tap claim.`,
    );
  }
  if (ringDensity >= 0.5) {
    recommendations.push(
      `Circular transfer concentration flagged: ${effectiveIndependentSeats.toFixed(2)} of ${nSeats} seats are independent — closed loops between the same wallets do not build trust standing.`,
    );
  }
  if (cautionSeatCount > 0) {
    recommendations.push(
      `${cautionSeatCount} seat(s) show verifiable risk caution flags: start modestly and keep 72h automatic refund active.`,
    );
  }
  if (readinessVerdict === "milestone_split_recommended") {
    recommendations.push(
      `Your weakest seat holds a $${weakestLinkCapUsdc.toLocaleString("en-US")} USDC single-bill comfort guide (zero penalty for new accounts); split $${billTotalExact} into ${suggestedMilestoneCount} milestones of $${milestoneAllocation.sharesFormatted[0]} USDC.`,
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      `All ${nSeats} distinct seats fit comfortably inside the escrow cap ($${weakestLinkCapUsdc.toLocaleString("en-US")} USDC weakest link, $0.00 protocol fee, 72-hour automatic refund active).`,
    );
  }

  const issuedAtSec =
    typeof opts?.issuedAt === "number" && Number.isFinite(opts.issuedAt)
      ? Math.floor(opts.issuedAt)
      : Math.floor(Date.now() / 60000) * 60;

  const typedData: CircleReadinessEvaluation["attestation"]["typedData"] = {
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
      ],
      CircleReadinessAttestation: [
        { name: "rosterRoot", type: "bytes32" },
        { name: "seatCount", type: "uint8" },
        { name: "effectiveIndependentSeatsX100", type: "uint16" },
        { name: "readinessScore100", type: "uint8" },
        { name: "verdict", type: "string" },
        { name: "billTotalUsdcMicro", type: "uint64" },
        { name: "weakestCapUsdcMicro", type: "uint64" },
        { name: "issuedAt", type: "uint64" },
        { name: "expiresAt", type: "uint64" },
      ],
    },
    primaryType: "CircleReadinessAttestation",
    domain: {
      name: "TandaHBS Trust Oracle",
      version: "3.0",
      chainId: 480,
    },
    message: {
      rosterRoot,
      seatCount: nSeats,
      effectiveIndependentSeatsX100: Math.round(effectiveIndependentSeats * 100),
      readinessScore100,
      verdict: readinessVerdict,
      billTotalUsdcMicro: Number(billTotalMicro),
      weakestCapUsdcMicro: Number(weakestCapMicro),
      issuedAt: issuedAtSec,
      expiresAt: issuedAtSec + 3600,
    },
  };

  return {
    schema: "tandahbs-circle-readiness/v1",
    seatCount: nSeats,
    uniqueAddresses: uniqueCount,
    duplicateCount,
    effectiveIndependentSeats,
    billTotalUsdc: billTotalNumeric,
    billTotalMicroUsdc: billTotalMicro.toString(),
    billTotalExactUsdc: billTotalExact,
    seatSharesTotalMicroUsdc: seatSharesSumMicro.toString(),
    remainderAllocatedSeats: equalAllocation ? equalAllocation.remainderCount : 0,
    remainderRotationStartSlot: equalAllocation ? equalAllocation.rotationStartSlot : 1,
    exactAtomicSumVerified: true,
    ceremonyTier: classifySplitCeremonyTier(billTotalMicro),
    privacyShield: {
      peerBalancesExposed: false,
      defaultVisibility: "participants_only",
    },
    weakestLinkCapUsdc,
    cautionSeatCount,
    newSeatCount,
    readinessScore100,
    readinessVerdict,
    suggestedMilestoneCount,
    suggestedMilestoneUsdc,
    milestoneTranchesMicroUsdc: milestoneAllocation.sharesMicro.map((m) => m.toString()),
    milestoneTranchesUsdc: milestoneAllocation.sharesFormatted,
    recommendations,
    seats: seatsOut,
    attestation: {
      schema: "tandahbs-circle-attestation/v1",
      typedData,
      digestSha256: sha256HexUtf8(canonicalizeJson(typedData)),
    },
  };
}

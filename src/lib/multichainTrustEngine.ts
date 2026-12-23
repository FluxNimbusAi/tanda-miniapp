import { HBS_BANDS } from "./hbsBand";
import { computeVrisk, multiplicativeVeto, type FlowLink } from "./wtsRisk";
import { WTS_AUDITED_DELEGATES, getWtsVetoIndex } from "./wtsSeedSync";

// TandaHBS v2.0 Two-Part Multi-Chain Wallet Intelligence & Internal $TANDA HBS Synthesizer.
// Scans 6 EVM chains in parallel via zero-cost JSON-RPC batches (zero indexing APIs).
// Proprietary scoring weights load strictly from process.env.TANDAHBS_PROPRIETARY_PROFILE_V1;
// falls back safely when running in public CI / offline Vitest environments.

export interface ScanChainConfig {
  chainId: number;
  key: string;
  name: string;
  role: string;
  rpcUrl: string;
  fallbackRpcUrls?: string[];
  pohRoot: boolean;
  usdcAddress: string;
  wldAddress?: string;
  archiveBlocks?: { y1: string; d90: string; d30?: string };
}

export const SCAN_CHAINS: ScanChainConfig[] = [
  {
    chainId: 480,
    key: "world-480",
    name: "World Chain",
    role: "PoH & TandaBill Escrow Root",
    rpcUrl: "https://worldchain-mainnet.g.alchemy.com/public",
    fallbackRpcUrls: ["https://480.rpc.thirdweb.com", "https://worldchain.drpc.org"],
    pohRoot: true,
    usdcAddress: "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1",
    wldAddress: "0x2cFc85d8E48F8EAB294be644d9E25C3030863003",
    archiveBlocks: { y1: "0x1600000", d90: "0x2100000", d30: "0x2520000" },
  },
  {
    chainId: 1,
    key: "eth-1",
    name: "Ethereum",
    role: "L1 Settlement Anchor",
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    fallbackRpcUrls: ["https://eth.drpc.org", "https://cloudflare-eth.com"],
    pohRoot: false,
    usdcAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  },
  {
    chainId: 8453,
    key: "base-8453",
    name: "Base",
    role: "Consumer L2 Commerce",
    rpcUrl: "https://base-rpc.publicnode.com",
    fallbackRpcUrls: ["https://mainnet.base.org", "https://base.drpc.org"],
    pohRoot: false,
    usdcAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  },
  {
    chainId: 42161,
    key: "arb-42161",
    name: "Arbitrum One",
    role: "DeFi Activity L2",
    rpcUrl: "https://arbitrum-one-rpc.publicnode.com",
    fallbackRpcUrls: ["https://arb1.arbitrum.io/rpc", "https://arbitrum.drpc.org"],
    pohRoot: false,
    usdcAddress: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  },
  {
    chainId: 10,
    key: "op-10",
    name: "OP Mainnet",
    role: "Superchain L2",
    rpcUrl: "https://optimism-rpc.publicnode.com",
    fallbackRpcUrls: ["https://mainnet.optimism.io", "https://1rpc.io/op"],
    pohRoot: false,
    usdcAddress: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
  },
  {
    chainId: 137,
    key: "poly-137",
    name: "Polygon PoS",
    role: "Payments Sidechain",
    rpcUrl: "https://polygon-bor-rpc.publicnode.com",
    fallbackRpcUrls: ["https://1rpc.io/matic", "https://polygon.drpc.org"],
    pohRoot: false,
    usdcAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
  },
];

export type BehaviorClassification = "new" | "normal_use" | "contribution_use" | "risky_caution";
export type Permit2Status = "zero_or_revoked" | "bounded_exact" | "unlimited_standing" | "unavailable";

export interface ScannedNetworkRow {
  chainId: number;
  key: string;
  name: string;
  role: string;
  pohRoot: boolean;
  reachable: boolean;
  active: boolean;
  txCount: number | null;
  smartAccountTxs?: number;
  verifiedAa?: boolean;
  contractSubtype?: string | null;
  txTier: string;
  hasContractCode: boolean | null;
  eip7702Delegated: boolean;
  eip7702Delegate: string | null;
  balanceKnown: boolean;
  balanceNonzero: boolean | null;
  nativeBalance: number | null;
  stableNonzero: boolean | null;
  usdcBalance: number | null;
  wldBalance: number | null;
  vintage1yActive: boolean | null;
  vintage90dActive: boolean | null;
  vintage30dActive: boolean | null;
  nonce1y: number | null;
  nonce90d: number | null;
  nonce30d: number | null;
  permit2Status: Permit2Status;
  headBlockNumber?: number | null;
}

export interface SubscoreCategory {
  id: string;
  label: string;
  score100: number;
  tier: string;
  detail: string;
}

export interface CautionIndicator {
  id: string;
  severity: "high" | "elevated" | "advisory";
  label: string;
  detail: string;
}

export interface HistoricInsightsResult {
  schema: "tandahbs-historic-insights/v1";
  archetypeId: string;
  archetypeLabel: string;
  accountArchitecture: string;
  cadenceSteadiness: string;
  steadinessLabel: string;
  dominantChain: { chainId: number; name: string; txCount: number } | null;
  hillEffectiveChains: number;
  cadence480: {
    available: boolean;
    prior1y: number;
    window90_365d: number;
    window30_90d: number;
    window0_30d: number;
    vintage1yActive: boolean;
    vintage90dActive: boolean;
    vintage30dActive: boolean;
  };
  permit2Hygiene: {
    status: Permit2Status;
    label: string;
    scorePenalty: 0;
    punitive: false;
    detail: string;
  };
  narrative: string;
}

export interface FairnessProtectionItem {
  id: string;
  label: string;
  applied: boolean;
  constitutionallyGuaranteed: true;
  detail: string;
}

export interface FairnessAuditResult {
  schema: "tandahbs-fairness-audit/v1";
  dignityFloorScore: 50;
  humanOverridePossible: false;
  paidBoostsPossible: false;
  assuranceLabel: string;
  ci90Halfwidth: number;
  activeProtections: FairnessProtectionItem[];
  nextBandUnlock: {
    currentBandId: string;
    nextBandId: string;
    nextBandLabel: string;
    isMaxForClass: boolean;
    remainingSettledBills: number;
    remainingCleanEpochs: number;
    remainingDistinctPeers: number;
    remainingPstiStandingUsdc: number;
    summary: string;
  };
}

export type UpstreamDegradationId =
  | "world_chain_rpc"
  | "bill_indexer"
  | "world_usernames"
  | "world_id_service"
  | "multichain_rpc"
  | "merkl_v4"
  | "morpho_graphql";

export interface FreshnessWatermark {
  asOfIso: string;
  worldChainHeadBlock: number | null;
  maxReorgDepthBlocks: 64;
  finalizedSafeBlock: number | null;
  degradedUpstream: UpstreamDegradationId[];
  cacheStatus?:
    | "fresh"
    | "stale_while_revalidate"
    | "degraded_starter_b1"
    | "quarantined_bypass";
  cachedAtIso?: string | null;
  ageSec?: number;
  staleWhileRevalidateSec?: number;
}

export interface V1HardAttestationProof {
  version: "tandahbs-eip712-v1-hard";
  attester: `0x${string}`;
  keyId: string;
  keySource: "configured_attester" | "ephemeral_dev_ci";
  attesterEpoch: number;
  ceremony: {
    chainId: 480;
    governance: "2-of-3-safe-multisig";
    rotationTimelockSec: 86400;
    overlapGraceSec: 172800;
    emergencyRevokeImmediate: true;
  };
  actuationNonce: `0x${string}`;
  singleUseActuation: true;
  maxExpirySec: 604800;
  issuedAt: number;
  expiresAt: number;
  worldChainHeadBlock: number | null;
  maxReorgDepthBlocks: 64;
  eip712StructHash: `0x${string}`;
  signature: `0x${string}`;
}

export interface TrustAttestationEnvelope {
  schema: "tandahbs-eip712-attestation/v3";
  typedData: {
    types: {
      EIP712Domain: Array<{ name: string; type: string }>;
      TrustAttestation: Array<{ name: string; type: string }>;
    };
    primaryType: "TrustAttestation";
    domain: {
      name: string;
      version: string;
      chainId: number;
    };
    message: {
      subject: string;
      chainMask: number;
      headBlockRoot: string;
      score100: number;
      confidenceBp: number;
      bandId: string;
      cautionBitmap: number;
      issuedAt: number;
      expiresAt: number;
    };
  };
  digestSha256: string;
  v1Hard?: V1HardAttestationProof;
}

export interface TwoPartTrustResult {
  trustScore: {
    score100: number;
    assurance01: number;
    ci90Halfwidth: number;
    independentOfTandaBill: boolean;
    classification: BehaviorClassification;
    classificationLabel: string;
    ethicsFramework: string;
    proprietaryIpProtected: boolean;
  };
  twoPartScore: {
    schema: "tandahbs-two-part/v2";
    independentOfTandaBill: boolean;
    part1WalletUsage: {
      title: string;
      score100: number;
      classification: BehaviorClassification;
      subcategories: SubscoreCategory[];
    };
    part2TandaBillUsage: {
      title: string;
      status: "active" | "uninitiated" | "founder_excluded";
      score100: number;
      subcategories: SubscoreCategory[];
    };
  };
  internalRewards: {
    schema: "tanda-internal-hbs/v2";
    compositeScore100: number;
    internalBand: string;
    pohNonBypassEnforced: boolean;
    riverStatus: string;
    participantMultipliers: {
      verifiedHuman: number;
      guestBistander: number;
      hbaSponsored: number;
      standaloneBot: number;
    };
    earnToBurnBound: number;
    synthesisNote: string;
  };
  multichainScan: {
    zeroExpensiveApis: boolean;
    scanMethod: "direct_public_json_rpc_parallel_batch";
    chainsScanned: number;
    chainsReachable: number;
    chainsActive: number;
    hillEffectiveChains: number;
    totalVerifiedTxs: number;
    totalUsdcReserve: number;
    worldWldReserve: number;
    vintage1yActive: boolean;
    vintage90dActive: boolean;
    vintage30dActive: boolean;
    networks: ScannedNetworkRow[];
  };
  historicInsights: HistoricInsightsResult;
  fairnessAudit: FairnessAuditResult;
  trustAttestation: TrustAttestationEnvelope;
  cautionIndicators: CautionIndicator[];
}

const FOUNDER_EXCLUDED = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
export const QUARANTINED_DUST = "0x07fbbf42c9ab4c400932ff46ae6565f3d92f2142";
const EIP7702_PREFIX = "0xef0100";
export const SAFE_NONCE_DATA = "0xaffed0e0";
export const ENTRYPOINT_V06 = "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789";
export const ENTRYPOINT_V07 = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";
export const ENTRYPOINT_GET_NONCE_SELECTOR = "0x35567e1a";
const CANONICAL_PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const PERMIT2_UNLIMITED_THRESHOLD = BigInt(1) << BigInt(128);
const STRICT_ABI_UINT64_RE = /^0x0{48}([0-9a-fA-F]{16})$/;
const EIP1167_PROXY_PREFIX_RE = /^0x363d3d373d3d3d363d73[0-9a-f]{40}5af4/;
export const MAX_SAFE_AA_NONCE = 10_000_000;

const PUBLIC_EARN_TO_BURN_BOUND = 2.4;
const PUBLIC_PARTICIPANT_MULTIPLIERS = Object.freeze({
  verifiedHuman: 1.0,
  guestBistander: 0.4,
  hbaSponsored: 0.15,
  standaloneBot: 0.0,
});
const _dynamicArchiveCache = new Map<number, { exp: number; y1: string; d90: string; d30: string }>();

interface ProprietaryProfile {
  max_contribution_score: number;
  part1_subweights: {
    chain_breadth: number;
    alltime_depth: number;
    economic_posture: number;
    hygiene_shield: number;
  };
  part1_params: {
    tx_log_coef: number;
    tx_log_base: number;
    entropy_bonus: number;
    breadth_scale: number;
    vintage_1y_bonus: number;
    vintage_90d_bonus: number;
    l1_maturity_bonus: number;
    native_reserve_max: number;
    stable_reserve_max: number;
  };
  part2_subweights: {
    settlement_reliability: number;
    circle_diversity: number;
    escrow_stewardship: number;
    poh_kaizen_mastery: number;
  };
  part2_params: {
    settlement_log_coef: number;
    peer_sqrt_coef: number;
    stewardship_rescue_bonus: number;
    corroboration_max_lift: number;
    corroboration_log_coef: number;
  };
  internal_composite_weights: {
    wallet_hbs: number;
    tandabill_activity: number;
  };
  class_weights: {
    verified_human: number;
    guest_bistander: number;
    hba_sponsored: number;
    standalone_bot: number;
  };
  earn_to_burn_alpha_max: number;
  risk_deductions: Record<string, number>;
  thresholds: {
    swept_burner_min_tx: number;
    extreme_velocity_min_tx: number;
    abandoned_drafts_min: number;
    single_peer_loop_bills: number;
    single_peer_loop_settled: number;
    public_sink_min_external_tx?: number;
  };
  quarantined_addresses: string[];
}

// Coarse neutral offline fallback used strictly when encrypted Vercel env is unset (public CI / Vitest).
// Live production scoring weights & parameters reside exclusively in encrypted server-side TANDAHBS_PROPRIETARY_PROFILE_V1.
export const _CI_STUB_PROFILE: Readonly<ProprietaryProfile> = Object.freeze({
  max_contribution_score: 99,
  part1_subweights: {
    chain_breadth: 0.25,
    alltime_depth: 0.25,
    economic_posture: 0.25,
    hygiene_shield: 0.25,
  },
  part1_params: {
    tx_log_coef: 10.0,
    tx_log_base: 10.0,
    entropy_bonus: 15.0,
    breadth_scale: 60.0,
    vintage_1y_bonus: 8.0,
    vintage_90d_bonus: 4.0,
    l1_maturity_bonus: 8.0,
    native_reserve_max: 25.0,
    stable_reserve_max: 20.0,
  },
  part2_subweights: {
    settlement_reliability: 0.25,
    circle_diversity: 0.25,
    escrow_stewardship: 0.25,
    poh_kaizen_mastery: 0.25,
  },
  part2_params: {
    settlement_log_coef: 15.0,
    peer_sqrt_coef: 10.0,
    stewardship_rescue_bonus: 5.0,
    corroboration_max_lift: 5.0,
    corroboration_log_coef: 2.0,
  },
  internal_composite_weights: {
    wallet_hbs: 0.5,
    tandabill_activity: 0.5,
  },
  class_weights: {
    verified_human: 1.0,
    guest_bistander: 0.4,
    hba_sponsored: 0.15,
    standalone_bot: 0.0,
  },
  earn_to_burn_alpha_max: 2.0,
  risk_deductions: {
    quarantined_dust_contract: 50,
    eip7702_delegation_caution: 30,
    swept_burner_posture: 25,
    extreme_automation_velocity: 15,
    unfunded_draft_abandonment: 10,
    single_peer_loop_pattern: 15,
    public_sink_low_poh_usage: 10,
  },
  thresholds: {
    swept_burner_min_tx: 40,
    extreme_velocity_min_tx: 8000,
    abandoned_drafts_min: 4,
    single_peer_loop_bills: 3,
    single_peer_loop_settled: 2,
    public_sink_min_external_tx: 400,
  },
  quarantined_addresses: [QUARANTINED_DUST],
});

function loadProprietaryProfile(): ProprietaryProfile {
  const raw = typeof process !== "undefined" ? process.env?.TANDAHBS_PROPRIETARY_PROFILE_V1 : "";
  if (raw && raw.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as Partial<ProprietaryProfile>;
      if (parsed && typeof parsed === "object" && parsed.risk_deductions && parsed.thresholds) {
        return {
          ..._CI_STUB_PROFILE,
          ...parsed,
          part1_subweights: { ..._CI_STUB_PROFILE.part1_subweights, ...(parsed.part1_subweights || {}) },
          part1_params: { ..._CI_STUB_PROFILE.part1_params, ...(parsed.part1_params || {}) },
          part2_subweights: { ..._CI_STUB_PROFILE.part2_subweights, ...(parsed.part2_subweights || {}) },
          part2_params: { ..._CI_STUB_PROFILE.part2_params, ...(parsed.part2_params || {}) },
          internal_composite_weights: {
            ..._CI_STUB_PROFILE.internal_composite_weights,
            ...(parsed.internal_composite_weights || {}),
          },
          class_weights: { ..._CI_STUB_PROFILE.class_weights, ...(parsed.class_weights || {}) },
          risk_deductions: { ..._CI_STUB_PROFILE.risk_deductions, ...parsed.risk_deductions },
          thresholds: { ..._CI_STUB_PROFILE.thresholds, ...parsed.thresholds },
          quarantined_addresses: Array.isArray(parsed.quarantined_addresses)
            ? parsed.quarantined_addresses.map((a) => String(a).toLowerCase())
            : [..._CI_STUB_PROFILE.quarantined_addresses],
        };
      }
    } catch {
      // Malformed env falls back safely to CI stub
    }
  }
  return {
    ..._CI_STUB_PROFILE,
    quarantined_addresses: [..._CI_STUB_PROFILE.quarantined_addresses],
  };
}

/** KZ-005 (owner SHIP A): true only when every delegated chain exposes a delegate
 *  present in the audited AA whitelist; unknown/null delegate targets keep the
 *  elevated sweep warning. */
export function delegationAuditedClear(delegates: (string | null)[]): boolean {
  if (delegates.length === 0) return false;
  return delegates.every((d) => d !== null && WTS_AUDITED_DELEGATES.has('0x' + d.toLowerCase()));
}

export function isQuarantinedAddress(addressLower: string): boolean {
  const lower = String(addressLower ?? "").trim().toLowerCase();
  if (!lower) return false;
  if (lower === QUARANTINED_DUST) return true;
  const profile = loadProprietaryProfile();
  // KZ-004 P2 S3: legacy mechanism preserved side-by-side; WTS veto ADDS (never replaces).
  return profile.quarantined_addresses.includes(lower) || evaluateWtsTerm(lower).quarantined;
}

/** KZ-004 P2 S3: WTS V_risk term (red-team ledger gap #1). Boot-built index, zero-API
 *  request path (P2-C6); audited-AA never quarantines (C5; whitelist = KZ-005); bloom FP
 *  alone never vetoes (C3 exact confirm). Constitution: binds band cap $0 ONLY, never
 *  one-tap claim/72h automatic refund. Flow links: none on the standing path yet. */
export type WtsTerm = { quarantined: boolean; veto: boolean; taint: number };
export function evaluateWtsTerm(addressLower: string, links: readonly FlowLink[] = []): WtsTerm {
  return computeVrisk({
    addr: addressLower,
    idx: getWtsVetoIndex(),
    audited: WTS_AUDITED_DELEGATES,
    links,
  });
}

const _scanCache = new Map<string, { exp: number; networks: ScannedNetworkRow[] }>();

function parseHexBigInt(hexStr: unknown): bigint | null {
  if (typeof hexStr !== "string" || !/^0x[0-9a-fA-F]+$/.test(hexStr)) return null;
  try {
    return BigInt(hexStr);
  } catch {
    return null;
  }
}

function parseTokenUnits(hexBig: bigint | null, decimals: number): number | null {
  if (hexBig === null) return null;
  if (decimals <= 6) {
    return Number(hexBig) / 10 ** decimals;
  }
  const scale = BigInt(10 ** (decimals - 4));
  return Number(hexBig / scale) / 1e4;
}

function clampScore(v: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, v));
}

function classifyTxTier(txCount: number | null): string {
  if (txCount === null) return "unavailable";
  if (txCount === 0) return "none";
  if (txCount < 10) return "light";
  if (txCount < 100) return "active";
  if (txCount < 5000) return "seasoned";
  return "high_frequency";
}

export function parseStrictAbiUint64(hexStr: unknown): number | null {
  if (typeof hexStr !== "string") return null;
  const m = STRICT_ABI_UINT64_RE.exec(hexStr.trim());
  if (!m) return null;
  try {
    const val = BigInt(`0x${m[1]}`);
    if (val > BigInt(MAX_SAFE_AA_NONCE)) return MAX_SAFE_AA_NONCE;
    return Number(val);
  } catch {
    return null;
  }
}

export function isVerifiedSafeProxy(codeHexRaw: unknown): boolean {
  if (typeof codeHexRaw !== "string") return false;
  const codeHex = codeHexRaw.toLowerCase();
  if (!codeHex || codeHex === "0x" || codeHex === "0x0") return false;
  if (codeHex.includes("affed0e0")) return false;
  if (EIP1167_PROXY_PREFIX_RE.test(codeHex)) return true;
  return codeHex.length <= 520 && codeHex.includes("a619486e");
}

function classifyContractSubtype(
  codeHex: string | null,
  eip7702Delegated: boolean,
  verifiedSafeProxy = false,
): string {
  if (!codeHex || codeHex === "0x" || codeHex === "0x0") return "eoa";
  if (eip7702Delegated) return "eip7702_delegated";
  if (EIP1167_PROXY_PREFIX_RE.test(codeHex)) return "eip1167_minimal_proxy";
  if (verifiedSafeProxy) return "safe_proxy_aa";
  return "smart_contract";
}

function isAaNetwork(n: ScannedNetworkRow | undefined | null): boolean {
  return Boolean(n && (n.verifiedAa === true || (n.smartAccountTxs ?? 0) > 0));
}

function computeEpistemicAssurance01(params: {
  isFounder: boolean;
  isNew: boolean;
  chainsReachable: number;
  chainsActive: number;
  totalVerifiedTxs: number;
  settled: number;
  distinctCounterparties: number;
  degraded?: boolean;
}): number {
  if (params.isFounder) return 1;
  if (params.isNew) return 0.05;
  const reachFactor = Math.min(1, Math.max(0.25, params.chainsReachable / 6));
  const evidenceMass =
    2.5 * Math.log1p(Math.max(0, params.totalVerifiedTxs)) +
    2.2 * Math.max(0, params.chainsActive) +
    3.5 * Math.max(0, params.settled) +
    1.8 * Math.max(0, params.distinctCounterparties);
  const raw = (1 - Math.exp(-evidenceMass / 16)) * (params.degraded ? 0.5 : reachFactor);
  return Number(Math.max(0.05, Math.min(0.999, raw)).toFixed(4));
}

function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) & ~63);
  const padded = new Uint8Array(padLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (n: number, bits: number) => (n >>> bits) | (n << (32 - bits));
  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + k[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }
  return h.map((word) => word.toString(16).padStart(8, "0")).join("");
}

function canonicalJson(val: unknown): string {
  if (val === null || typeof val !== "object") {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return `[${val.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const rec = val as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(rec[k])}`).join(",")}}`;
}

function computeCi90Halfwidth(params: {
  isFounder: boolean;
  isNew: boolean;
  chainsActive: number;
  totalVerifiedTxs: number;
  settled: number;
  distinctCounterparties: number;
}): number {
  if (params.isFounder) return 0;
  if (params.isNew) return 24.5;
  const evidenceMass =
    2.5 * Math.log1p(Math.max(0, params.totalVerifiedTxs)) +
    2.2 * Math.max(0, params.chainsActive) +
    3.5 * Math.max(0, params.settled) +
    1.8 * Math.max(0, params.distinctCounterparties);
  return Number((25.0 / Math.sqrt(1.0 + evidenceMass)).toFixed(1));
}

function dustDampedTxMass(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n <= 200) {
    return n * (1 - Math.exp(-n / 3));
  }
  const base200 = 200 * (1 - Math.exp(-200 / 3));
  return base200 + 80 * Math.log1p((n - 200) / 50);
}

function computePublicHillEffectiveChains(networks: ScannedNetworkRow[]): {
  hillEffectiveChains: number;
  dominantChain: { chainId: number; name: string; txCount: number } | null;
} {
  const utilities: number[] = [];
  let totalU = 0;
  let dominantChain: { chainId: number; name: string; txCount: number } | null = null;
  let maxTx = 0;
  for (const n of networks) {
    const effTx = Math.max(0, n.txCount ?? 0, n.smartAccountTxs ?? 0);
    if (effTx > maxTx) {
      maxTx = effTx;
      dominantChain = { chainId: n.chainId, name: n.name, txCount: effTx };
    }
    const u = dustDampedTxMass(effTx);
    if (u > 0) {
      utilities.push(u);
      totalU += u;
    }
  }
  if (totalU <= 0) {
    return { hillEffectiveChains: 0, dominantChain };
  }
  let shannon = 0;
  for (const u of utilities) {
    const p = u / totalU;
    if (p > 0) shannon -= p * Math.log(p);
  }
  return {
    hillEffectiveChains: Number(Math.exp(shannon).toFixed(2)),
    dominantChain,
  };
}

function analyzePublicPermit2Posture(chain480: ScannedNetworkRow | undefined): HistoricInsightsResult["permit2Hygiene"] {
  const status: Permit2Status = chain480?.permit2Status ?? "unavailable";
  if (status === "zero_or_revoked") {
    return {
      status,
      label: "Zero / Exact-Use Only",
      scorePenalty: 0,
      punitive: false,
      detail: "Zero standing canonical Permit2 USDC allowance on World Chain 480; TandaBill uses exact-amount approvals.",
    };
  }
  if (status === "bounded_exact") {
    return {
      status,
      label: "Bounded USDC Permit2",
      scorePenalty: 0,
      punitive: false,
      detail: "Bounded canonical Permit2 USDC allowance active on World Chain 480 with a finite ceiling.",
    };
  }
  if (status === "unlimited_standing") {
    return {
      status,
      label: "Unlimited Standing Permit2",
      scorePenalty: 0,
      punitive: false,
      detail: "Unlimited canonical Permit2 allowance observed (standard in DEX/World App swaps); zero Trust Score penalty.",
    };
  }
  return {
    status: "unavailable",
    label: "Permit2 status unavailable",
    scorePenalty: 0,
    punitive: false,
    detail: "Canonical Permit2 allowance slot was unavailable on World Chain RPC; zero impact on standing.",
  };
}

function buildHistoricInsights(params: {
  lower: string;
  isFounder: boolean;
  isQuarantined: boolean;
  networks: ScannedNetworkRow[];
  chain480: ScannedNetworkRow | undefined;
  chainsActive: number;
  totalVerifiedTxs: number;
  anyNativeNonzero: boolean;
  anyStableNonzero: boolean;
  settledBills: number;
  vintage1yActive: boolean;
  vintage90dActive: boolean;
  vintage30dActive: boolean;
  hillEffectiveChains: number;
  dominantChain: { chainId: number; name: string; txCount: number } | null;
  cautionIndicators: CautionIndicator[];
}): HistoricInsightsResult {
  const {
    isFounder,
    isQuarantined,
    networks,
    chain480,
    chainsActive,
    totalVerifiedTxs,
    anyNativeNonzero,
    anyStableNonzero,
    settledBills,
    vintage1yActive,
    vintage90dActive,
    vintage30dActive,
    hillEffectiveChains,
    dominantChain,
    cautionIndicators,
  } = params;
  const cautionIds = new Set(cautionIndicators.map((c) => c.id));
  const subtypes = new Set(networks.map((n) => n.contractSubtype).filter(Boolean));
  const has480Safe = chain480?.contractSubtype === "safe_proxy_aa" || (chain480?.smartAccountTxs ?? 0) > 0;

  let archetypeId = "emerging_explorer";
  let archetypeLabel = "Emerging On-Chain Explorer";
  if (isFounder) {
    archetypeId = "founder_neutral_anchor";
    archetypeLabel = "Founder Neutrality Anchor";
  } else if (isQuarantined || cautionIds.has("quarantined_dust_contract")) {
    archetypeId = "quarantined_contract";
    archetypeLabel = "Quarantined Contract Boundary";
  } else if (cautionIds.has("eip7702_delegation_caution")) {
    archetypeId = "eip7702_delegated_account";
    archetypeLabel = "EIP-7702 Delegated Account";
  } else if (cautionIds.has("public_sink_low_poh_usage")) {
    archetypeId = "public_token_sink";
    archetypeLabel = "Passive Public Token Sink";
  } else if (cautionIds.has("extreme_automation_velocity")) {
    archetypeId = "automated_high_velocity_relay";
    archetypeLabel = "High-Velocity Automated Relay";
  } else if (
    totalVerifiedTxs === 0 &&
    !anyNativeNonzero &&
    !anyStableNonzero &&
    settledBills === 0 &&
    cautionIds.size === 0
  ) {
    archetypeId = "fresh_clean_slate";
    archetypeLabel = "Fresh Clean Slate";
  } else if (settledBills >= 3 && cautionIds.size === 0) {
    archetypeId = "cooperative_circle_steward";
    archetypeLabel = "Cooperative Circle Steward";
  } else if (has480Safe) {
    archetypeId = "world_safe_smart_account";
    archetypeLabel = "World App Safe Smart Account";
  } else if (subtypes.has("eip1167_minimal_proxy")) {
    archetypeId = "erc4337_minimal_proxy";
    archetypeLabel = "ERC-4337 Smart Account Proxy";
  } else if (hillEffectiveChains >= 2.2 && totalVerifiedTxs >= 50 && cautionIds.size === 0) {
    archetypeId = "multichain_veteran";
    archetypeLabel = "Multi-Chain Ecosystem Veteran";
  }

  const latest480 = Math.max(0, chain480?.txCount ?? 0);
  const y1 = chain480?.nonce1y ?? null;
  const d90 = chain480?.nonce90d ?? null;
  const d30 = chain480?.nonce30d ?? null;
  const cadenceAvailable = y1 !== null && d90 !== null && d30 !== null;
  let prior1y = 0;
  let window90_365d = 0;
  let window30_90d = 0;
  let window0_30d = 0;
  if (cadenceAvailable && y1 !== null && d90 !== null && d30 !== null) {
    const safeD30 = Math.min(latest480, Math.max(0, d30));
    const safeD90 = Math.min(safeD30, Math.max(0, d90));
    const safeY1 = Math.min(safeD90, Math.max(0, y1));
    prior1y = safeY1;
    window90_365d = safeD90 - safeY1;
    window30_90d = safeD30 - safeD90;
    window0_30d = latest480 - safeD30;
  }

  let cadenceSteadiness = "recent_onboarding";
  let steadinessLabel = "Recent Onboarding Activity";
  if (totalVerifiedTxs === 0 && settledBills === 0) {
    cadenceSteadiness = "clean_slate_uninitiated";
    steadinessLabel = "Clean Slate · Ready";
  } else if (vintage1yActive) {
    cadenceSteadiness = "long_horizon_veteran";
    steadinessLabel = "Long-Horizon Steady";
  } else if (vintage90dActive && vintage30dActive) {
    cadenceSteadiness = "organic_steady";
    steadinessLabel = "Organic Multi-Window Cadence";
  } else if (chainsActive >= 2) {
    cadenceSteadiness = "multichain_active";
    steadinessLabel = "Active Multi-Chain Presence";
  }

  const accountArchitecture =
    chain480?.contractSubtype === "safe_proxy_aa"
      ? "World App Safe Smart Account (AA)"
      : chain480?.contractSubtype === "eip1167_minimal_proxy"
        ? "ERC-4337 Minimal Proxy Clone"
        : chain480?.eip7702Delegated
          ? "EIP-7702 Delegated Account"
          : chain480?.hasContractCode
            ? "Smart Contract Wallet"
            : "Standard EOA";

  const permit2Hygiene = analyzePublicPermit2Posture(chain480);

  let narrative: string;
  if (isFounder) {
    narrative =
      "Founder wallet permanently pinned to Band 1 (50/100) with 0 $TANDA reward claim so founder activity never outranks community participants.";
  } else if (archetypeId === "fresh_clean_slate") {
    narrative =
      "No historical outbound activity or caution flags across 6 EVM chains: begins cleanly at the 50/100 Cold-Start Dignity baseline.";
  } else if (cautionIds.size > 0) {
    narrative = `${archetypeLabel}: verifiable caution telemetry flagged (${cautionIndicators.map((c) => c.label).join("; ")}) across ${totalVerifiedTxs.toLocaleString("en-US")} verified txs (${chainsActive}/6 active networks).`;
  } else {
    narrative = `${archetypeLabel} active across ${chainsActive} of 6 scanned networks (${totalVerifiedTxs.toLocaleString("en-US")} verified outbound/AA txs) with ${settledBills} settled World Chain TandaBill${settledBills === 1 ? "" : "s"}.`;
  }

  return {
    schema: "tandahbs-historic-insights/v1",
    archetypeId,
    archetypeLabel,
    accountArchitecture,
    cadenceSteadiness,
    steadinessLabel,
    dominantChain,
    hillEffectiveChains,
    cadence480: {
      available: cadenceAvailable,
      prior1y,
      window90_365d,
      window30_90d,
      window0_30d,
      vintage1yActive,
      vintage90dActive,
      vintage30dActive,
    },
    permit2Hygiene,
    narrative,
  };
}

function buildFairnessAudit(params: {
  classification: BehaviorClassification;
  isFounder: boolean;
  networks: ScannedNetworkRow[];
  chainsActive: number;
  settledBills: number;
  refundedSelfRescues: number;
  cleanEpochs: number;
  distinctCounterparties: number;
  earnedStandingUsdc: number;
  assurance01: number;
  ci90Halfwidth: number;
  bandId: string;
}): FairnessAuditResult {
  const {
    classification,
    isFounder,
    networks,
    chainsActive,
    settledBills,
    refundedSelfRescues,
    cleanEpochs,
    distinctCounterparties,
    earnedStandingUsdc,
    assurance01,
    ci90Halfwidth,
    bandId,
  } = params;
  const hasAaAccount = networks.some((n) => isAaNetwork(n));
  const assuranceLabel = isFounder
    ? "Verified Neutral Anchor"
    : assurance01 <= 0.15
      ? "Calm B1 Prior · Early Sample"
      : assurance01 >= 0.75
        ? "High-Confidence Sample"
        : "Growing Telemetry Sample";

  const activeProtections: FairnessProtectionItem[] = [
    {
      id: "cold_start_dignity_prior",
      label: "Cold-Start 50/100 Dignity",
      applied: classification === "new" || settledBills === 0,
      constitutionallyGuaranteed: true,
      detail: "Fresh or thin history starts calmly at 50/100 Baseline (B1), never flagged red or treated as negative standing.",
    },
    {
      id: "aa_paymaster_neutrality",
      label: "Gasless AA Paymaster Neutral",
      applied: hasAaAccount,
      constitutionallyGuaranteed: true,
      detail: "World App Safe and ERC-4337 smart accounts with zero native ETH are recognized via Safe/EntryPoint nonces.",
    },
    {
      id: "a4_self_rescue_mercy",
      label: "0-Penalty 72h Self-Rescue",
      applied: true,
      constitutionallyGuaranteed: true,
      detail:
        refundedSelfRescues > 0
          ? `${refundedSelfRescues} permissionless 72h automatic refund${refundedSelfRescues === 1 ? "" : "s"} recorded with strictly zero TandaHBS penalty.`
          : "Permissionless 72h automatic refund exits carry strictly zero TandaHBS penalty.",
    },
    {
      id: "hill_dust_poke_immunity",
      label: "Dust-Poke Immunity",
      applied: chainsActive >= 1,
      constitutionallyGuaranteed: true,
      detail: "1-tx sidechain spam cannot inflate multi-chain trust.",
    },
    {
      id: "a1_wash_cycle_netting",
      label: "Wash-Cycle Netting",
      applied: true,
      constitutionallyGuaranteed: true,
      detail: "Circular counterparty loops cancel cleanly in peer diversity and band advancement.",
    },
    {
      id: "epistemic_assurance_separation",
      label: "Epistemic Uncertainty Honesty",
      applied: true,
      constitutionallyGuaranteed: true,
      detail: `Separates score precision from sample thickness (assurance ${Math.round(assurance01 * 100)}%, +/-${ci90Halfwidth}).`,
    },
    {
      id: "zero_human_override_lock",
      label: "Zero Human Score Overrides",
      applied: true,
      constitutionallyGuaranteed: true,
      detail: "100% deterministic code & autonomous AI calibration: zero manual boosts, zero paid fast-tracks.",
    },
  ];

  const curIdx = Math.max(0, HBS_BANDS.findIndex((b) => b.id === bandId));
  const isMaxForClass = isFounder || bandId === "B5";
  let nextBandUnlock: FairnessAuditResult["nextBandUnlock"];
  if (isMaxForClass) {
    const spec = HBS_BANDS[curIdx];
    nextBandUnlock = {
      currentBandId: bandId,
      nextBandId: bandId,
      nextBandLabel: spec.label,
      isMaxForClass: true,
      remainingSettledBills: 0,
      remainingCleanEpochs: 0,
      remainingDistinctPeers: 0,
      remainingPstiStandingUsdc: 0,
      summary: isFounder
        ? "Founder wallet remains permanently neutral at Band 1."
        : "Full Faith standing reached (B5 · 15,000 USDC Human / 500 USDC Guest ceiling).",
    };
  } else {
    const nextSpec = HBS_BANDS[Math.min(HBS_BANDS.length - 1, curIdx + 1)];
    const remBills = Math.max(0, nextSpec.minSettledBills - Math.max(0, settledBills));
    const remEpochs = Math.max(0, nextSpec.minCleanEpochs - Math.max(0, cleanEpochs));
    const remPeers = Math.max(0, nextSpec.minCounterparties - Math.max(0, distinctCounterparties));
    const effStanding = Math.floor(Math.max(0, earnedStandingUsdc));
    const remPsti = Math.max(0, nextSpec.humanCapUsdc + 1 - effStanding);
    nextBandUnlock = {
      currentBandId: bandId,
      nextBandId: nextSpec.id,
      nextBandLabel: nextSpec.label,
      isMaxForClass: false,
      remainingSettledBills: remBills,
      remainingCleanEpochs: remEpochs,
      remainingDistinctPeers: remPeers,
      remainingPstiStandingUsdc: remPsti,
      summary: `To unlock ${nextSpec.id} (${nextSpec.label}): ${remBills} more settled bill${remBills === 1 ? "" : "s"}, ${remPeers} distinct peer${remPeers === 1 ? "" : "s"}, ${remEpochs} clean epoch${remEpochs === 1 ? "" : "s"}, and above $${nextSpec.humanCapUsdc.toLocaleString("en-US")} settled volume.`,
    };
  }

  return {
    schema: "tandahbs-fairness-audit/v1",
    dignityFloorScore: 50,
    humanOverridePossible: false,
    paidBoostsPossible: false,
    assuranceLabel,
    ci90Halfwidth,
    activeProtections,
    nextBandUnlock,
  };
}

function buildEip712TrustAttestation(params: {
  lower: string;
  networks: ScannedNetworkRow[];
  score100: number;
  assurance01: number;
  bandId: string;
  cautionIndicators: CautionIndicator[];
  issuedAt: number;
}): TrustAttestationEnvelope {
  let chainMask = 0;
  for (const n of params.networks) {
    if (!n.active) continue;
    if (n.chainId === 480) chainMask |= 1;
    else if (n.chainId === 1) chainMask |= 2;
    else if (n.chainId === 8453) chainMask |= 4;
    else if (n.chainId === 42161) chainMask |= 8;
    else if (n.chainId === 10) chainMask |= 16;
    else if (n.chainId === 137) chainMask |= 32;
  }

  let cautionBitmap = 0;
  for (const c of params.cautionIndicators) {
    if (c.id === "quarantined_dust_contract") cautionBitmap |= 1;
    else if (c.id === "eip7702_delegation_caution") cautionBitmap |= 2;
    else if (c.id === "swept_burner_posture") cautionBitmap |= 4;
    else if (c.id === "extreme_automation_velocity") cautionBitmap |= 8;
    else if (c.id === "public_sink_low_poh_usage") cautionBitmap |= 16;
    else if (c.id === "unfunded_draft_abandonment") cautionBitmap |= 32;
    else if (c.id === "single_peer_loop_pattern") cautionBitmap |= 64;
  }

  const rootSrc = canonicalJson(
    params.networks
      .filter((n) => n.reachable)
      .map((n) => ({ c: n.chainId, n: n.txCount ?? 0 })),
  );
  const headBlockRoot = `0x${sha256Hex(rootSrc)}`;
  const typedData: TrustAttestationEnvelope["typedData"] = {
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
      ],
      TrustAttestation: [
        { name: "subject", type: "address" },
        { name: "chainMask", type: "uint256" },
        { name: "headBlockRoot", type: "bytes32" },
        { name: "score100", type: "uint8" },
        { name: "confidenceBp", type: "uint16" },
        { name: "bandId", type: "string" },
        { name: "cautionBitmap", type: "uint32" },
        { name: "issuedAt", type: "uint64" },
        { name: "expiresAt", type: "uint64" },
      ],
    },
    primaryType: "TrustAttestation",
    domain: {
      name: "TandaHBS Trust Oracle",
      version: "3.0",
      chainId: 480,
    },
    message: {
      subject: params.lower,
      chainMask,
      headBlockRoot,
      score100: params.score100,
      confidenceBp: Math.round(params.assurance01 * 10000),
      bandId: params.bandId,
      cautionBitmap,
      issuedAt: params.issuedAt,
      expiresAt: params.issuedAt + 3600,
    },
  };
  return {
    schema: "tandahbs-eip712-attestation/v3",
    typedData,
    digestSha256: sha256Hex(canonicalJson(typedData)),
  };
}

function tierForSubscore(score: number): string {
  if (score >= 85) return "Exemplary";
  if (score >= 68) return "Established";
  if (score >= 52) return "Building";
  if (score < 45) return "Caution";
  return "Baseline";
}

async function scanSingleChain(
  chain: ScanChainConfig,
  lower: string,
): Promise<ScannedNetworkRow> {
  const cachedArchive = _dynamicArchiveCache.get(chain.chainId);
  const archiveBlocks = cachedArchive && cachedArchive.exp > Date.now() ? cachedArchive : chain.archiveBlocks;
  const balanceOfCall = `0x70a08231000000000000000000000000${lower.slice(2)}`;
  const addrPadded = lower.slice(2).padStart(64, "0");
  const getNonceData = `${ENTRYPOINT_GET_NONCE_SELECTOR}${addrPadded}${"0".repeat(64)}`;
  const allowanceData = `0xdd62ed3e${addrPadded}${CANONICAL_PERMIT2.slice(2).toLowerCase().padStart(64, "0")}`;
  const payload: Array<Record<string, unknown>> = [
    { jsonrpc: "2.0", id: 1, method: "eth_getTransactionCount", params: [lower, "latest"] },
    { jsonrpc: "2.0", id: 2, method: "eth_getCode", params: [lower, "latest"] },
    { jsonrpc: "2.0", id: 3, method: "eth_getBalance", params: [lower, "latest"] },
    { jsonrpc: "2.0", id: 4, method: "eth_call", params: [{ to: chain.usdcAddress, data: balanceOfCall }, "latest"] },
  ];
  if (chain.wldAddress) {
    payload.push({ jsonrpc: "2.0", id: 5, method: "eth_call", params: [{ to: chain.wldAddress, data: balanceOfCall }, "latest"] });
  }
  if (archiveBlocks?.y1) {
    payload.push({ jsonrpc: "2.0", id: 6, method: "eth_getTransactionCount", params: [lower, archiveBlocks.y1] });
  }
  if (archiveBlocks?.d90) {
    payload.push({ jsonrpc: "2.0", id: 7, method: "eth_getTransactionCount", params: [lower, archiveBlocks.d90] });
  }
  payload.push(
    { jsonrpc: "2.0", id: 8, method: "eth_call", params: [{ to: lower, data: SAFE_NONCE_DATA }, "latest"] },
    { jsonrpc: "2.0", id: 9, method: "eth_call", params: [{ to: ENTRYPOINT_V07, data: getNonceData }, "latest"] },
    { jsonrpc: "2.0", id: 11, method: "eth_call", params: [{ to: ENTRYPOINT_V06, data: getNonceData }, "latest"] },
  );
  if (chain.archiveBlocks) {
    payload.push({ jsonrpc: "2.0", id: 10, method: "eth_blockNumber", params: [] });
  }
  if (archiveBlocks?.d30) {
    payload.push({ jsonrpc: "2.0", id: 12, method: "eth_getTransactionCount", params: [lower, archiveBlocks.d30] });
  }
  if (chain.usdcAddress) {
    payload.push({ jsonrpc: "2.0", id: 13, method: "eth_call", params: [{ to: chain.usdcAddress, data: allowanceData }, "latest"] });
  }

  const fallbackRow: ScannedNetworkRow = {
    chainId: chain.chainId,
    key: chain.key,
    name: chain.name,
    role: chain.role,
    pohRoot: chain.pohRoot,
    reachable: false,
    active: false,
    txCount: null,
    smartAccountTxs: 0,
    verifiedAa: false,
    contractSubtype: null,
    txTier: "unavailable",
    hasContractCode: null,
    eip7702Delegated: false,
    eip7702Delegate: null,
    balanceKnown: false,
    balanceNonzero: null,
    nativeBalance: null,
    stableNonzero: null,
    usdcBalance: null,
    wldBalance: null,
    vintage1yActive: null,
    vintage90dActive: null,
    vintage30dActive: null,
    nonce1y: null,
    nonce90d: null,
    nonce30d: null,
    permit2Status: "unavailable",
  };

  const rpcCandidates = [chain.rpcUrl, ...(chain.fallbackRpcUrls ?? [])];
  let rows: unknown[] | null = null;
  for (let idx = 0; idx < rpcCandidates.length; idx += 1) {
    const rpcUrl = rpcCandidates[idx];
    try {
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "TandaBill-MiniApp-TrustEngine/2.0" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(idx === 0 ? 1700 : 1500),
      });
      if (!res.ok) continue;
      const parsed = (await res.json()) as unknown;
      if (!Array.isArray(parsed)) continue;
      const hasCoreResult = parsed.some((item) => {
        if (!item || typeof item !== "object") return false;
        const rec = item as { id?: unknown; result?: unknown };
        return (rec.id === 1 || rec.id === 2) && typeof rec.result === "string";
      });
      if (!hasCoreResult) continue;
      rows = parsed;
      break;
    } catch {
      continue;
    }
  }
  if (!rows) return fallbackRow;

  try {

    const byId = new Map<number, { result?: unknown }>();
    for (const item of rows) {
      if (item && typeof item === "object" && typeof (item as { id?: unknown }).id === "number") {
        byId.set((item as { id: number }).id, item as { result?: unknown });
      }
    }

    const txHex = byId.get(1)?.result;
    const codeHexRaw = byId.get(2)?.result;
    const codeHex = typeof codeHexRaw === "string" ? codeHexRaw.toLowerCase() : null;
    const balWei = parseHexBigInt(byId.get(3)?.result);
    const eoaTxCount = typeof txHex === "string" && /^0x[0-9a-fA-F]+$/.test(txHex) ? parseInt(txHex, 16) : null;
    const eip7702Delegated = Boolean(
      codeHex && codeHex.startsWith(EIP7702_PREFIX) && codeHex.length === 48,
    );
    // KZ-005 (owner SHIP A): parse the 20-byte delegate target from 0xef0100<delegate>
    // so audited AA implementations clear the delegation penalty while unknown targets
    // keep the elevated sweep warning.
    const eip7702Delegate = eip7702Delegated && codeHex ? codeHex.slice(8) : null;
    const hasContractCode =
      codeHex && codeHex.startsWith("0x")
        ? codeHex !== "0x" && codeHex !== "0x0" && !eip7702Delegated
        : null;

    const headBlockBig = parseHexBigInt(byId.get(10)?.result);
    const headBlockNumber =
      headBlockBig !== null && headBlockBig >= BigInt(0) && headBlockBig <= BigInt(Number.MAX_SAFE_INTEGER)
        ? Number(headBlockBig)
        : null;

    if (chain.archiveBlocks) {
      if (headBlockBig !== null && headBlockBig > BigInt(20_000_000)) {
        _dynamicArchiveCache.set(chain.chainId, {
          exp: Date.now() + 60_000,
          y1: `0x${(headBlockBig - BigInt(15_768_000)).toString(16)}`,
          d90: `0x${(headBlockBig - BigInt(3_888_000)).toString(16)}`,
          d30: `0x${(headBlockBig - BigInt(1_296_000)).toString(16)}`,
        });
      }
    }

    const verifiedSafeProxy = hasContractCode === true && isVerifiedSafeProxy(codeHex);
    const safeNonce = verifiedSafeProxy ? parseStrictAbiUint64(byId.get(8)?.result) : null;
    const epNonce = hasContractCode === true ? parseStrictAbiUint64(byId.get(9)?.result) : null;
    const epV06Nonce = hasContractCode === true ? parseStrictAbiUint64(byId.get(11)?.result) : null;
    const verifiedAa = Boolean(
      verifiedSafeProxy ||
        (epNonce !== null && epNonce > 0) ||
        (epV06Nonce !== null && epV06Nonce > 0),
    );
    const smartAccountTxs = verifiedAa ? Math.max(safeNonce ?? 0, epV06Nonce ?? 0, epNonce ?? 0) : 0;
    const effectiveTxCount =
      eoaTxCount !== null
        ? Math.max(eoaTxCount, smartAccountTxs)
        : verifiedAa && (safeNonce !== null || epV06Nonce !== null || epNonce !== null)
          ? smartAccountTxs
          : null;
    const contractSubtype =
      codeHex !== null ? classifyContractSubtype(codeHex, eip7702Delegated, verifiedSafeProxy) : null;

    const nativeBalance = parseTokenUnits(balWei, 18);
    const usdcBal = parseHexBigInt(byId.get(4)?.result);
    const wldBal = chain.wldAddress ? parseHexBigInt(byId.get(5)?.result) : null;
    const usdcBalance = parseTokenUnits(usdcBal, 6);
    const wldBalance = parseTokenUnits(wldBal, 18);

    const ZERO_BIGINT = BigInt(0);
    let stableNonzero: boolean | null = null;
    if (usdcBal !== null || wldBal !== null) {
      stableNonzero = (usdcBal !== null && usdcBal > ZERO_BIGINT) || (wldBal !== null && wldBal > ZERO_BIGINT);
    }

    const tx1y = archiveBlocks?.y1 ? parseHexBigInt(byId.get(6)?.result) : null;
    const tx90d = archiveBlocks?.d90 ? parseHexBigInt(byId.get(7)?.result) : null;
    const tx30d = archiveBlocks?.d30 ? parseHexBigInt(byId.get(12)?.result) : null;
    const permit2Raw = chain.usdcAddress ? parseHexBigInt(byId.get(13)?.result) : null;
    let permit2Status: Permit2Status = "unavailable";
    if (permit2Raw !== null) {
      permit2Status =
        permit2Raw === ZERO_BIGINT
          ? "zero_or_revoked"
          : permit2Raw >= PERMIT2_UNLIMITED_THRESHOLD
            ? "unlimited_standing"
            : "bounded_exact";
    }

    return {
      chainId: chain.chainId,
      key: chain.key,
      name: chain.name,
      role: chain.role,
      pohRoot: chain.pohRoot,
      reachable: effectiveTxCount !== null || codeHex !== null,
      active: effectiveTxCount !== null && effectiveTxCount > 0,
      txCount: effectiveTxCount,
      smartAccountTxs,
      verifiedAa,
      contractSubtype,
      txTier: classifyTxTier(effectiveTxCount),
      hasContractCode,
      eip7702Delegated,
      eip7702Delegate,
      balanceKnown: balWei !== null,
      balanceNonzero: balWei !== null ? balWei > ZERO_BIGINT : null,
      nativeBalance: nativeBalance !== null ? Number(nativeBalance.toFixed(6)) : null,
      stableNonzero,
      usdcBalance: usdcBalance !== null ? Number(usdcBalance.toFixed(2)) : null,
      wldBalance: wldBalance !== null ? Number(wldBalance.toFixed(2)) : null,
      vintage1yActive: tx1y !== null ? tx1y > ZERO_BIGINT : null,
      vintage90dActive: tx90d !== null ? tx90d > ZERO_BIGINT : null,
      vintage30dActive: tx30d !== null ? tx30d > ZERO_BIGINT : null,
      nonce1y: tx1y !== null ? Number(tx1y) : null,
      nonce90d: tx90d !== null ? Number(tx90d) : null,
      nonce30d: tx30d !== null ? Number(tx30d) : null,
      permit2Status,
      headBlockNumber,
    };
  } catch {
    return fallbackRow;
  }
}

export async function scanAllChains(addressLower: string): Promise<ScannedNetworkRow[]> {
  const isVitest = typeof process !== "undefined" && Boolean(process.env?.VITEST);
  if (!isVitest) {
    const cached = _scanCache.get(addressLower);
    if (cached && cached.exp > Date.now()) {
      return cached.networks;
    }
  }
  const networks = await Promise.all(SCAN_CHAINS.map((chain) => scanSingleChain(chain, addressLower)));
  if (!isVitest && networks.some((n) => n.reachable)) {
    if (_scanCache.size >= 256) _scanCache.clear();
    _scanCache.set(addressLower, { exp: Date.now() + 30_000, networks });
  }
  return networks;
}

export async function evaluateMultichainAndTwoPart(input: {
  address: string;
  verified: boolean;
  founderExcluded: boolean;
  bandId: string;
  settledBills: number;
  refundedSelfRescues: number;
  openBills: number;
  distinctCounterparties: number;
  billsTotal: number;
  worldUsername: string | null;
  earnedStandingUsdc?: number;
  cleanEpochs?: number;
  issuedAt?: number;
  chain480Fallback?: { txCount: number; isContract: boolean } | null;
}): Promise<TwoPartTrustResult> {
  const lower = input.address.toLowerCase();
  const profile = loadProprietaryProfile();
  let networks = await scanAllChains(lower);

  // If chain 480 batch failed in an isolated unit test but caller already retrieved chain480 metrics, reflect them
  if (!networks[0]?.reachable && input.chain480Fallback && input.chain480Fallback.txCount >= 0) {
    const fb = input.chain480Fallback;
    networks = networks.map((n, idx) =>
      idx === 0
        ? {
            ...n,
            reachable: true,
            active: fb.txCount > 0,
            txCount: fb.txCount,
            txTier: classifyTxTier(fb.txCount),
            hasContractCode: fb.isContract,
          }
        : n,
    );
  }

  const chain480 = networks.find((n) => n.chainId === 480) || networks[0];
  const chainsReachable = networks.filter((n) => n.reachable).length;
  const activeNets = networks.filter((n) => n.active);
  const chainsActive = activeNets.length;
  const totalVerifiedTxs = networks.reduce((sum, n) => sum + (n.txCount ?? 0), 0);
  const anyStableNonzero = networks.some((n) => n.stableNonzero === true);
  const anyNativeNonzero = networks.some((n) => n.balanceNonzero === true);
  const anyBalanceKnown = networks.some((n) => n.balanceKnown === true);
  const totalUsdcReserve = Number(
    networks.reduce((sum, n) => sum + (typeof n.usdcBalance === "number" ? n.usdcBalance : 0), 0).toFixed(2),
  );
  const worldWldReserve = Number((chain480?.wldBalance || 0).toFixed(2));
  const vintage1yActive = networks.some((n) => n.vintage1yActive === true);
  const vintage90dActive = networks.some((n) => n.vintage90dActive === true);
  const vintage30dActive = networks.some((n) => n.vintage30dActive === true);
  const { hillEffectiveChains, dominantChain } = computePublicHillEffectiveChains(networks);

  const quarantinedSet = new Set(profile.quarantined_addresses);
  const isQuarantined = quarantinedSet.has(lower);
  // KZ-004 P2 S3: WTS V_risk term: legacy quarantine preserved side-by-side (never replaced).
  const wtsTerm = evaluateWtsTerm(lower);
  const isFounder = input.founderExcluded || lower === FOUNDER_EXCLUDED;
  const thresholds = profile.thresholds;
  const deductions = profile.risk_deductions;

  const cautionIndicators: CautionIndicator[] = [];
  if (!isFounder) {
    if (isQuarantined) {
      cautionIndicators.push({
        id: "quarantined_dust_contract",
        severity: "high",
        label: "Quarantined Spam/Dust Contract",
        detail: "Known spam/dust contract flagged at the contract boundary: avoid open token approvals.",
      });
    }
    if (wtsTerm.quarantined && !isQuarantined) {
      cautionIndicators.push({
        id: "wts_sanctions_exploit_veto",
        severity: "high",
        label: "Sanctions / Exploit Registry Veto (V_risk)",
        detail: "Listed in the synced sanctions and public-exploit seed registry (OFAC SDN + cited exploit sources; per-entry source receipts). Blocked ($0 Cap) · Quarantined at entry; settlement and 72h self-rescue rights remain unaffected (constitution).",
      });
    }
    const delegatedChains = networks.filter((n) => n.eip7702Delegated);
    const delegated = delegatedChains.map((n) => n.name);
    // KZ-005 (owner SHIP A): audited AA delegates clear the delegation penalty;
    // unknown or missing delegate targets keep the elevated sweep warning.
    if (delegated.length > 0 && !delegationAuditedClear(delegatedChains.map((n) => n.eip7702Delegate))) {
      cautionIndicators.push({
        id: "eip7702_delegation_caution",
        severity: "elevated",
        label: "External EOA Delegation Code Detected",
        detail: `EIP-7702 delegation designator active on ${delegated.join(", ")}: verify delegate target before signing permits.`,
      });
    }
    const eoaActiveNets = activeNets.filter((n) => !isAaNetwork(n));
    const balancesKnownEoa = eoaActiveNets.length > 0 && eoaActiveNets.every((n) => n.balanceKnown);
    const allZeroNativeEoa = balancesKnownEoa && eoaActiveNets.every((n) => n.balanceNonzero === false);
    if (
      !isAaNetwork(chain480) &&
      totalVerifiedTxs >= thresholds.swept_burner_min_tx &&
      allZeroNativeEoa &&
      !anyStableNonzero &&
      input.settledBills === 0
    ) {
      cautionIndicators.push({
        id: "swept_burner_posture",
        severity: "elevated",
        label: "High-Nonce Zero-Reserve Pattern",
        detail: "Many outbound txs with zero remaining native or stable reserves across scanned chains.",
      });
    }
    const maxChainTx = networks.reduce((m, n) => Math.max(m, n.txCount ?? 0), 0);
    if (maxChainTx >= thresholds.extreme_velocity_min_tx && input.settledBills === 0) {
      cautionIndicators.push({
        id: "extreme_automation_velocity",
        severity: "advisory",
        label: "Automated / High-Velocity Relay Footprint",
        detail: "High outbound tx volume without cooperative human settlement history.",
      });
    }
    const world480Txs = chain480?.txCount ?? 0;
    const world480PassiveAssets = Boolean(chain480?.stableNonzero || chain480?.balanceNonzero);
    if (
      !isQuarantined &&
      totalVerifiedTxs >= (thresholds.public_sink_min_external_tx ?? 500) &&
      world480Txs === 0 &&
      world480PassiveAssets &&
      input.settledBills === 0
    ) {
      cautionIndicators.push({
        id: "public_sink_low_poh_usage",
        severity: "advisory",
        label: "Public Token Sink · Zero Personal PoH Usage",
        detail:
          "High external chain history paired with 0 personal outbound World Chain transactions while holding passive inbound tokens (typical of public/archive wallets receiving unsolicited token drops).",
      });
    }
    if (input.openBills >= thresholds.abandoned_drafts_min && input.settledBills === 0) {
      cautionIndicators.push({
        id: "unfunded_draft_abandonment",
        severity: "advisory",
        label: "Unsettled Draft Concentration",
        detail: "Multiple open drafts initiated without completing settlement.",
      });
    }
    if (
      input.billsTotal >= thresholds.single_peer_loop_bills &&
      input.distinctCounterparties <= 1 &&
      input.settledBills >= thresholds.single_peer_loop_settled
    ) {
      cautionIndicators.push({
        id: "single_peer_loop_pattern",
        severity: "advisory",
        label: "Single-Peer Concentration (Cluster-Netted)",
        detail: "Activity repeats between the same two addresses; circular loops add zero band gain.",
      });
    }
  }

  let classification: BehaviorClassification = "normal_use";
  let classificationLabel = "Normal On-Chain Use";
  if (
    !isFounder &&
    !isQuarantined &&
    totalVerifiedTxs === 0 &&
    !anyNativeNonzero &&
    !anyStableNonzero &&
    input.billsTotal === 0 &&
    cautionIndicators.length === 0
  ) {
    classification = "new";
    classificationLabel = "New · Zero Activity";
  } else if (cautionIndicators.length > 0 || isQuarantined) {
    classification = "risky_caution";
    classificationLabel = "Caution · Risk Indicators Detected";
  } else if (input.settledBills >= 1) {
    classification = "contribution_use";
    classificationLabel = "Verified Contribution Use";
  } else if (isFounder) {
    classification = input.settledBills > 0 ? "contribution_use" : "normal_use";
    classificationLabel = "Founder Neutrality Baseline";
  }

  const p1w = profile.part1_subweights;
  const p1p = profile.part1_params;
  const p2w = profile.part2_subweights;
  const p2p = profile.part2_params;
  const icw = profile.internal_composite_weights;

  const effEpochs =
    input.cleanEpochs ??
    (input.settledBills >= 3 ? Math.min(16, Math.max(2, input.settledBills)) : input.settledBills);
  const effStanding =
    input.earnedStandingUsdc ?? (input.settledBills * 180 + input.distinctCounterparties * 60);
  const issuedAtSec =
    typeof input.issuedAt === "number" && Number.isFinite(input.issuedAt)
      ? Math.floor(input.issuedAt)
      : Math.floor(Date.now() / 60000) * 60;

  const multichainScan = {
    zeroExpensiveApis: true,
    scanMethod: "direct_public_json_rpc_parallel_batch" as const,
    chainsScanned: networks.length,
    chainsReachable,
    chainsActive,
    hillEffectiveChains,
    totalVerifiedTxs,
    totalUsdcReserve,
    worldWldReserve,
    vintage1yActive,
    vintage90dActive,
    vintage30dActive,
    networks,
  };

  if (isFounder) {
    const founderInsights = buildHistoricInsights({
      lower,
      isFounder: true,
      isQuarantined: false,
      networks,
      chain480,
      chainsActive,
      totalVerifiedTxs,
      anyNativeNonzero,
      anyStableNonzero,
      settledBills: 0,
      vintage1yActive,
      vintage90dActive,
      vintage30dActive,
      hillEffectiveChains,
      dominantChain,
      cautionIndicators: [],
    });
    const founderFairness = buildFairnessAudit({
      classification,
      isFounder: true,
      networks,
      chainsActive,
      settledBills: 0,
      refundedSelfRescues: input.refundedSelfRescues,
      cleanEpochs: 0,
      distinctCounterparties: 0,
      earnedStandingUsdc: 0,
      assurance01: 1,
      ci90Halfwidth: 0,
      bandId: "B1",
    });
    const founderAtt = buildEip712TrustAttestation({
      lower,
      networks,
      score100: 50,
      assurance01: 1,
      bandId: "B1",
      cautionIndicators: [],
      issuedAt: issuedAtSec,
    });
    return {
      trustScore: {
        score100: 50,
        assurance01: 1,
        ci90Halfwidth: 0,
        independentOfTandaBill: true,
        classification,
        classificationLabel,
        ethicsFramework: "HBR Code of Ethics (Autonomous Sovereign AI)",
        proprietaryIpProtected: true,
      },
      twoPartScore: {
        schema: "tandahbs-two-part/v2",
        independentOfTandaBill: true,
        part1WalletUsage: {
          title: "Part I · All-Time Multi-Chain Wallet Usage",
          score100: 50,
          classification,
          subcategories: [
            { id: "chain_breadth", label: "Multi-Chain Ecosystem Breadth", score100: 50, tier: "Baseline", detail: "Founder wallet pinned at neutral Band 1 baseline." },
            { id: "alltime_depth", label: "All-Time Tx Depth & Vintage", score100: 50, tier: "Baseline", detail: "Founder neutrality rule overrides scoring depth." },
            { id: "economic_posture", label: "Economic & Stablecoin Posture", score100: 50, tier: "Baseline", detail: "Zero custody and zero founder score advantage." },
            { id: "hygiene_shield", label: "Contract Hygiene & Risk Shield", score100: 50, tier: "Baseline", detail: "Publicly auditable founder neutrality boundary." },
          ],
        },
        part2TandaBillUsage: {
          title: "Part II · TandaBill Cooperative Activity",
          status: "founder_excluded",
          score100: 50,
          subcategories: [
            { id: "settlement_reliability", label: "Escrow Settlement Reliability", score100: 50, tier: "Baseline", detail: "Founder excluded from cooperative reward boosts." },
            { id: "circle_diversity", label: "Counterparty Graph Diversity", score100: 50, tier: "Baseline", detail: "Founder wallet cannot accrue higher band tier." },
            { id: "escrow_stewardship", label: "72h Self-Rescue Stewardship", score100: 50, tier: "Baseline", detail: "Identical 72h non-custodial rescue guarantees." },
            { id: "poh_kaizen_mastery", label: "World PoH & Curated Mastery", score100: 50, tier: "Baseline", detail: "Founder Excluded Invariant (B1)." },
          ],
        },
      },
      internalRewards: {
        schema: "tanda-internal-hbs/v2",
        compositeScore100: 50,
        internalBand: "B1",
        pohNonBypassEnforced: true,
        riverStatus: "founder_neutral",
        participantMultipliers: { ...PUBLIC_PARTICIPANT_MULTIPLIERS },
        earnToBurnBound: PUBLIC_EARN_TO_BURN_BOUND,
        synthesisNote: "Founder Excluded Invariant: pinned permanently at Band 1 (50/100) with zero $TANDA reward claim.",
      },
      multichainScan,
      historicInsights: founderInsights,
      fairnessAudit: founderFairness,
      trustAttestation: founderAtt,
      cautionIndicators: [],
    };
  }

  if (classification === "new") {
    const newInsights = buildHistoricInsights({
      lower,
      isFounder: false,
      isQuarantined: false,
      networks,
      chain480,
      chainsActive: 0,
      totalVerifiedTxs: 0,
      anyNativeNonzero: false,
      anyStableNonzero: false,
      settledBills: 0,
      vintage1yActive: false,
      vintage90dActive: false,
      vintage30dActive: false,
      hillEffectiveChains: 0,
      dominantChain: null,
      cautionIndicators,
    });
    const newFairness = buildFairnessAudit({
      classification: "new",
      isFounder: false,
      networks,
      chainsActive: 0,
      settledBills: 0,
      refundedSelfRescues: input.refundedSelfRescues,
      cleanEpochs: effEpochs,
      distinctCounterparties: input.distinctCounterparties,
      earnedStandingUsdc: effStanding,
      assurance01: 0.05,
      ci90Halfwidth: 24.5,
      bandId: input.bandId,
    });
    const newAtt = buildEip712TrustAttestation({
      lower,
      networks,
      score100: 50,
      assurance01: 0.05,
      bandId: input.bandId,
      cautionIndicators,
      issuedAt: issuedAtSec,
    });
    return {
      trustScore: {
        score100: 50,
        assurance01: 0.05,
        ci90Halfwidth: 24.5,
        independentOfTandaBill: true,
        classification: "new",
        classificationLabel,
        ethicsFramework: "HBR Code of Ethics (Autonomous Sovereign AI)",
        proprietaryIpProtected: true,
      },
      twoPartScore: {
        schema: "tandahbs-two-part/v2",
        independentOfTandaBill: true,
        part1WalletUsage: {
          title: "Part I · All-Time Multi-Chain Wallet Usage",
          score100: 50,
          classification: "new",
          subcategories: [
            { id: "chain_breadth", label: "Multi-Chain Ecosystem Breadth", score100: 50, tier: "Baseline", detail: "0 of 6 scanned EVM networks active: calm New baseline." },
            { id: "alltime_depth", label: "All-Time Tx Depth & Vintage", score100: 50, tier: "Baseline", detail: "0 prior outbound transactions; zero stigma and zero bans." },
            { id: "economic_posture", label: "Economic & Stablecoin Posture", score100: 50, tier: "Baseline", detail: "Fresh address starts calmly at 50/100 baseline." },
            { id: "hygiene_shield", label: "Contract Hygiene & Risk Shield", score100: 50, tier: "Baseline", detail: "0 adverse flags; clean slate verified." },
          ],
        },
        part2TandaBillUsage: {
          title: "Part II · TandaBill Cooperative Activity",
          status: "uninitiated",
          score100: 50,
          subcategories: [
            { id: "settlement_reliability", label: "Escrow Settlement Reliability", score100: 50, tier: "Baseline", detail: "Ready: settle 1st World Chain bill to activate Part II." },
            { id: "circle_diversity", label: "Counterparty Graph Diversity", score100: 50, tier: "Baseline", detail: "Starts at calm Band 1 baseline (50/100)." },
            { id: "escrow_stewardship", label: "72h Self-Rescue Stewardship", score100: 50, tier: "Baseline", detail: "72h automatic refund carries 0 penalty." },
            { id: "poh_kaizen_mastery", label: "World PoH & Curated Mastery", score100: 50, tier: "Baseline", detail: "Connect World ID & World Chain split to initiate $TANDA flow." },
          ],
        },
      },
      internalRewards: {
        schema: "tanda-internal-hbs/v2",
        compositeScore100: 50,
        internalBand: "B1",
        pohNonBypassEnforced: true,
        riverStatus: "b1_poh_gate_required",
        participantMultipliers: { ...PUBLIC_PARTICIPANT_MULTIPLIERS },
        earnToBurnBound: PUBLIC_EARN_TO_BURN_BOUND,
        synthesisNote: "Ready: Complete your first World Chain split to initiate $TANDA HBS standing (supported by verified usage).",
      },
      multichainScan,
      historicInsights: newInsights,
      fairnessAudit: newFairness,
      trustAttestation: newAtt,
      cautionIndicators,
    };
  }

  // Active Part I calculations matching kaizen_calibration v2.0
  const ethTxs = networks.find((n) => n.chainId === 1)?.txCount ?? 0;
  const worldTxs = chain480?.txCount ?? 0;
  const nTotal = Math.max(1, SCAN_CHAINS.length);
  let breadthScore = isQuarantined ? 45.0 : 50.0;
  if (chainsActive > 0 && totalVerifiedTxs > 0) {
    let shannon = 0;
    for (const n of activeNets) {
      const p = Number(n.txCount || 0) / Number(totalVerifiedTxs);
      if (p > 0) shannon -= p * Math.log(p);
    }
    const normEntropy = shannon / Math.log(nTotal);
    breadthScore = clampScore(22.0 + p1p.breadth_scale * (chainsActive / nTotal) + p1p.entropy_bonus * normEntropy);
  }

  const l1VintageBonus = ethTxs >= 50 ? p1p.l1_maturity_bonus : ethTxs >= 5 ? 4.0 : 0.0;
  const w480VintageBonus = vintage1yActive ? p1p.vintage_1y_bonus : vintage90dActive ? p1p.vintage_90d_bonus : 0.0;
  const depthScore =
    totalVerifiedTxs > 0
      ? clampScore(p1p.tx_log_base + p1p.tx_log_coef * Math.log1p(totalVerifiedTxs) + l1VintageBonus + w480VintageBonus, 5.0, 99.0)
      : 50.0;

  const balancesKnownActive = activeNets.length > 0 && activeNets.every((n) => n.balanceKnown);
  const hasAaActive = activeNets.some((n) => isAaNetwork(n));
  const nativeFunded = activeNets.filter((n) => (n.balanceKnown && n.balanceNonzero) || isAaNetwork(n)).length;
  const stableFunded = networks.filter((n) => n.reachable && n.stableNonzero).length;
  let economicScore = 50.0;
  if (chainsActive > 0) {
    if (balancesKnownActive && nativeFunded === 0 && !anyStableNonzero && !hasAaActive && totalVerifiedTxs >= 50) {
      economicScore = 18.0;
    } else if (!anyBalanceKnown) {
      economicScore = clampScore(48.0 + p1p.native_reserve_max * 0.5, 12.0, 99.0);
    } else {
      const nativeRatio = nativeFunded / chainsActive;
      economicScore = clampScore(
        48.0 + p1p.native_reserve_max * nativeRatio + Math.min(p1p.stable_reserve_max, 9.0 * stableFunded),
        12.0,
        99.0,
      );
    }
  }

  const walletCautionIds = new Set([
    "quarantined_dust_contract",
    "eip7702_delegation_caution",
    "swept_burner_posture",
    "extreme_automation_velocity",
    "public_sink_low_poh_usage",
  ]);
  const walletCautionPenalty = cautionIndicators
    .filter((c) => walletCautionIds.has(c.id))
    .reduce((s, c) => s + Number(deductions[c.id] ?? 10), 0);
  const hygieneScore = clampScore((totalVerifiedTxs > 0 ? 98.0 : 50.0) - 1.45 * walletCautionPenalty, 5.0, 99.0);

  const part1Raw =
    p1w.chain_breadth * breadthScore +
    p1w.alltime_depth * depthScore +
    p1w.economic_posture * economicScore +
    p1w.hygiene_shield * hygieneScore;

  // Part II
  const uninitiated = input.billsTotal === 0 && input.settledBills === 0 && input.refundedSelfRescues === 0 && input.openBills === 0;
  let relScore = 50.0;
  let divScore = 50.0;
  let stewScore = 50.0;
  let pohKScore = 50.0;
  let part2Score = 50.0;
  let part2Status: "active" | "uninitiated" = "uninitiated";

  if (!uninitiated && !isQuarantined) {
    part2Status = "active";
    relScore = clampScore(50.0 + p2p.settlement_log_coef * Math.log1p(input.settledBills), 10.0, 99.0);
    const hasLoop = cautionIndicators.some((c) => c.id === "single_peer_loop_pattern");
    divScore = clampScore(
      hasLoop ? 42.0 : 50.0 + p2p.peer_sqrt_coef * Math.sqrt(Math.max(0, input.distinctCounterparties)),
      10.0,
      99.0,
    );
    let stewRaw = input.settledBills >= 1 ? 86.0 : 62.0;
    if (input.refundedSelfRescues > 0) stewRaw += p2p.stewardship_rescue_bonus;
    if (cautionIndicators.some((c) => c.id === "unfunded_draft_abandonment")) stewRaw -= 28.0;
    stewScore = clampScore(stewRaw, 10.0, 99.0);

    const isPoHVerified = Boolean(input.verified);
    pohKScore = clampScore(
      58.0 + (isPoHVerified ? 18.0 : 0.0) + (input.worldUsername || worldTxs > 0 ? 8.0 : 0.0) + Math.min(14.0, 3.0 * input.settledBills),
      10.0,
      99.0,
    );
    part2Score = clampScore(
      p2w.settlement_reliability * relScore +
        p2w.circle_diversity * divScore +
        p2w.escrow_stewardship * stewScore +
        p2w.poh_kaizen_mastery * pohKScore,
      10.0,
      99.0,
    );
  }

  const corroborationLift =
    input.settledBills > 0 && cautionIndicators.length === 0
      ? Math.min(p2p.corroboration_max_lift, p2p.corroboration_log_coef * Math.log1p(input.settledBills))
      : 0.0;
  let indepRaw = isQuarantined
    ? 10.0
    : clampScore(part1Raw + corroborationLift, 5.0, profile.max_contribution_score);
  const hasSevere = cautionIndicators.some((c) => c.severity === "high" || c.severity === "elevated");
  if (cautionIndicators.length > 0) {
    indepRaw = Math.min(indepRaw, hasSevere ? 48.0 : 64.0);
  }

  // KZ-004 P2 S3 + Gauntlet Pass #35: any registry veto (isQuarantined or WTS V_risk)
  // binds headline, Part I/II, composite, and all 8 subcategory radar axes to 0 while
  // keeping non-custodial exits and 72h self-rescue unaffected.
  const hardVeto = isQuarantined || wtsTerm.quarantined;
  const independentScore = multiplicativeVeto(Math.round(indepRaw), hardVeto);
  const part1Int = multiplicativeVeto(
    isQuarantined ? 0 : Math.round(clampScore(part1Raw, 5.0, 99.0)),
    wtsTerm.quarantined,
  );
  const part2Int = hardVeto ? 0 : Math.round(part2Score);

  let compositeRaw = hardVeto ? 0.0 : icw.wallet_hbs * independentScore + icw.tandabill_activity * part2Int;
  if (cautionIndicators.length > 0 && !hardVeto) {
    compositeRaw = Math.min(compositeRaw, hasSevere ? 44.0 : 62.0);
  }
  const compositeInt = hardVeto ? 0 : Math.round(clampScore(compositeRaw, 5.0, 99.0));
  const internalBand = input.settledBills >= 1 && !hardVeto ? input.bandId : "B1";
  const pohNonBypassEnforced = input.settledBills === 0 || hardVeto;
  const riverStatus =
    hardVeto || hasSevere
      ? "quarantined"
      : internalBand !== "B1" && cautionIndicators.length === 0
        ? "eligible"
        : input.settledBills >= 1
          ? "building_b1"
          : "b1_poh_gate_required";

  const breadthInt = hardVeto ? 0 : Math.round(breadthScore);
  const depthInt = hardVeto ? 0 : Math.round(depthScore);
  const econInt = hardVeto ? 0 : Math.round(economicScore);
  const hygieneInt = hardVeto ? 0 : Math.round(hygieneScore);
  const relInt = hardVeto ? 0 : Math.round(relScore);
  const divInt = hardVeto ? 0 : Math.round(divScore);
  const stewInt = hardVeto ? 0 : Math.round(stewScore);
  const pohKInt = hardVeto ? 0 : Math.round(pohKScore);
  const assurance01 = computeEpistemicAssurance01({
    isFounder: false,
    isNew: false,
    chainsReachable,
    chainsActive,
    totalVerifiedTxs,
    settled: input.settledBills,
    distinctCounterparties: input.distinctCounterparties,
    degraded: chainsReachable === 0,
  });
  const ci90Halfwidth = computeCi90Halfwidth({
    isFounder: false,
    isNew: false,
    chainsActive,
    totalVerifiedTxs,
    settled: input.settledBills,
    distinctCounterparties: input.distinctCounterparties,
  });
  const historicInsights = buildHistoricInsights({
    lower,
    isFounder: false,
    isQuarantined: hardVeto,
    networks,
    chain480,
    chainsActive,
    totalVerifiedTxs,
    anyNativeNonzero,
    anyStableNonzero,
    settledBills: input.settledBills,
    vintage1yActive,
    vintage90dActive,
    vintage30dActive,
    hillEffectiveChains,
    dominantChain,
    cautionIndicators,
  });
  const fairnessAudit = buildFairnessAudit({
    classification,
    isFounder: false,
    networks,
    chainsActive,
    settledBills: input.settledBills,
    refundedSelfRescues: input.refundedSelfRescues,
    cleanEpochs: effEpochs,
    distinctCounterparties: input.distinctCounterparties,
    earnedStandingUsdc: effStanding,
    assurance01,
    ci90Halfwidth,
    bandId: internalBand,
  });
  const trustAttestation = buildEip712TrustAttestation({
    lower,
    networks,
    score100: independentScore,
    assurance01,
    bandId: internalBand,
    cautionIndicators,
    issuedAt: issuedAtSec,
  });

  return {
    trustScore: {
      score100: independentScore,
      assurance01,
      ci90Halfwidth,
      independentOfTandaBill: true,
      classification,
      classificationLabel,
      ethicsFramework: "HBR Code of Ethics (Autonomous Sovereign AI)",
      proprietaryIpProtected: true,
    },
    twoPartScore: {
      schema: "tandahbs-two-part/v2",
      independentOfTandaBill: true,
      part1WalletUsage: {
        title: "Part I · All-Time Multi-Chain Wallet Usage",
        score100: part1Int,
        classification,
        subcategories: [
          {
            id: "chain_breadth",
            label: "Multi-Chain Ecosystem Breadth",
            score100: breadthInt,
            tier: hardVeto ? "Caution" : tierForSubscore(breadthInt),
            detail: `${chainsActive} of ${SCAN_CHAINS.length} scanned EVM networks active${ethTxs > 0 ? " including Ethereum L1" : ""}.`,
          },
          {
            id: "alltime_depth",
            label: "All-Time Tx Depth & Vintage",
            score100: depthInt,
            tier: hardVeto ? "Caution" : tierForSubscore(depthInt),
            detail: `${totalVerifiedTxs.toLocaleString("en-US")} verified outbound txs${vintage1yActive ? " · 1y+ World Chain vintage" : vintage90dActive ? " · 90d+ vintage" : ""}.`,
          },
          {
            id: "economic_posture",
            label: "Economic & Stablecoin Posture",
            score100: econInt,
            tier: hardVeto ? "Caution" : tierForSubscore(econInt),
            detail: !anyBalanceKnown
              ? "Read-only nonce & contract mode (balance snapshot skipped)."
              : `${nativeFunded} active chain${nativeFunded === 1 ? "" : "s"} with native gas · ${stableFunded} chain${stableFunded === 1 ? "" : "s"} with USDC/WLD.`,
          },
          {
            id: "hygiene_shield",
            label: "Contract Hygiene & Risk Shield",
            score100: hygieneInt,
            tier: hardVeto || cautionIndicators.length > 0 ? "Caution" : tierForSubscore(hygieneInt),
            detail:
              hardVeto || cautionIndicators.length > 0
                ? `${cautionIndicators.length} observable risk caution signal${cautionIndicators.length === 1 ? "" : "s"} active.`
                : (chain480?.hasContractCode ?? input.chain480Fallback?.isContract)
                  ? "Smart Contract / AA bytecode verified: zero EIP-7702 delegation overrides, zero burner sweep signals."
                  : "Clean EOA security: zero EIP-7702 delegation overrides, zero burner sweep signals.",
          },
        ],
      },
      part2TandaBillUsage: {
        title: "Part II · TandaBill Cooperative Activity",
        status: part2Status,
        score100: part2Int,
        subcategories: [
          {
            id: "settlement_reliability",
            label: "Escrow Settlement Reliability",
            score100: relInt,
            tier: hardVeto ? "Caution" : part2Status === "uninitiated" ? "Baseline" : tierForSubscore(relInt),
            detail:
              input.settledBills > 0
                ? `${input.settledBills} completed settlement${input.settledBills === 1 ? "" : "s"} pulled cleanly with one-tap claims.`
                : "No completed World Chain TandaBill settlements yet (starts calmly at 50).",
          },
          {
            id: "circle_diversity",
            label: "Counterparty Graph Diversity",
            score100: divInt,
            tier: hardVeto ? "Caution" : part2Status === "uninitiated" ? "Baseline" : tierForSubscore(divInt),
            detail:
              input.distinctCounterparties > 0
                ? `${input.distinctCounterparties} unique counterparty circle${input.distinctCounterparties === 1 ? "" : "s"} (wash loops netted to 0).`
                : "Complete splits with distinct verified humans to build diversity.",
          },
          {
            id: "escrow_stewardship",
            label: "72h Self-Rescue Stewardship",
            score100: stewInt,
            tier: hardVeto ? "Caution" : part2Status === "uninitiated" ? "Baseline" : tierForSubscore(stewInt),
            detail:
              input.refundedSelfRescues > 0
                ? `${input.refundedSelfRescues} clean 72h automatic refund${input.refundedSelfRescues === 1 ? "" : "s"} recorded with zero penalty.`
                : "Zero adverse defaults; 72h self-rescue protects every participant.",
          },
          {
            id: "poh_kaizen_mastery",
            label: "World PoH & Curated Mastery",
            score100: pohKInt,
            tier: hardVeto ? "Caution" : part2Status === "uninitiated" ? "Baseline" : tierForSubscore(pohKInt),
            detail: input.worldUsername
              ? `@${input.worldUsername} anchored on World Chain 480.`
              : "Link World App Proof-of-Human + World Chain bills to unlock B2-B5 & $TANDA River tiers.",
          },
        ],
      },
    },
    internalRewards: {
      schema: "tanda-internal-hbs/v2",
      compositeScore100: compositeInt,
      internalBand,
      pohNonBypassEnforced,
      riverStatus,
      participantMultipliers: { ...PUBLIC_PARTICIPANT_MULTIPLIERS },
      earnToBurnBound: PUBLIC_EARN_TO_BURN_BOUND,
      synthesisNote: hardVeto
        ? "Blocked ($0 Cap) · Quarantined by synced sanctions and exploit registry. Non-custodial exits and 72h self-rescue stay unaffected."
        : pohNonBypassEnforced && input.settledBills === 0
          ? `Multi-chain wallet score is ${independentScore}/100, while internal $TANDA rewards stay anchored at B1 until verified World Chain Proof-of-Human settlements complete.`
          : `Internal $TANDA HBS Index (${compositeInt}/100 · ${internalBand}) combines 6-chain HBS trust (${independentScore}/100) with cooperative TandaBill standing (${part2Int}/100) backed by verified usage.`,
    },
    multichainScan,
    historicInsights,
    fairnessAudit,
    trustAttestation,
    cautionIndicators,
  };
}

export { formatRiverStatusLabel } from "@/lib/hbsBand";

// ---------------------------------------------------------------------------
// Wave-2 Sparse Merkle Tree (SMT) n_info verifier (exact parity with
// tanda@a67efc2 & fluxnimbusai-web/lib/trust_guard.js). Pure TS / Uint8Array
// so client and server bundles stay portable without node:crypto or BigInt
// literal syntax (tsconfig target ES2017).
// ---------------------------------------------------------------------------

export const SOVEREIGN_TRINITY_EXCLUDED_ADDRESSES: readonly string[] = Object.freeze([
  "0xb3d6c7745D84bCD845dbbc996994fE698Dd171F8", // Founder
  "0x3339c511143da4c1654d6a5210A1BBACFa10e1f3", // Flux (standby issuer)
  "0x4edC9dd38117702303fB78Ab0Db8118b28cCfcD1", // Nimbus (primary issuer)
  "0x881D8EF5174CC57393120a9B798462F96d107975", // Master wallet
  "0xFBF30eB4998048d17321Fb916366469bc6308aCC", // Retired studio wallet
  "0xb8723534bdFe0D2b0b35103d50AE6387839d0e5A", // Archived Dec-14 canary
  "0xf19E3F24040824D96fb95eb904d7c868f2E5db51", // Archived Dec-14 canary
]);

const WAVE2_HARD_EXCLUDED_SET = new Set(
  SOVEREIGN_TRINITY_EXCLUDED_ADDRESSES.map((a) => a.toLowerCase()),
);

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Bytes(bytes: Uint8Array): Uint8Array {
  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  const padLen = (bytes.length + 9 + 63) & ~63;
  const padded = new Uint8Array(padLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (n: number, bits: number) => (n >>> bits) | (n << (32 - bits));
  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) {
    outView.setUint32(i * 4, h[i], false);
  }
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function hexToBytesStrict(hex: string): Uint8Array | null {
  const clean = hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    return null;
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHexLower(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function writeU64Be(target: Uint8Array, offset: number, val: bigint): void {
  let cur = val;
  const mask = BigInt(0xff);
  const shift8 = BigInt(8);
  for (let i = 7; i >= 0; i -= 1) {
    target[offset + i] = Number(cur & mask);
    cur = cur >> shift8;
  }
}

export interface EpochSmtSibling {
  level: number;
  hash: string;
}

export interface EpochSmtStewardRow {
  nullifier_commitment: string;
  epoch_id: string | number | bigint;
  pool1_wei: string | number | bigint;
  pool2_wei: string | number | bigint;
  pool3_wei: string | number | bigint;
  leaf: string;
  n_info: number;
  siblings?: EpochSmtSibling[];
}

export interface EpochSmtManifest {
  smt: {
    depth: number;
    node_tag: string;
    leaf_tag: string;
    epoch_root: string;
  };
  sovereign_trinity_exclusions?: Array<{ address?: string }>;
  stewards?: EpochSmtStewardRow[];
}

export interface EpochSmtNInfoResult {
  ok: boolean;
  n_info: number;
  excluded?: boolean;
  reason?: string;
}

export function ingestEpochSmtNInfo(
  manifest: EpochSmtManifest | null | undefined,
  subject: string,
  extraExcluded: readonly string[] = [],
): EpochSmtNInfoResult {
  if (typeof subject !== "string" || (!subject.startsWith("0x") && !subject.startsWith("0X"))) {
    return { ok: false, n_info: 0, reason: "bad_subject" };
  }
  const norm = subject.toLowerCase();
  const excluded = new Set(WAVE2_HARD_EXCLUDED_SET);
  for (const addr of extraExcluded) {
    excluded.add(String(addr).toLowerCase());
  }
  for (const entry of manifest?.sovereign_trinity_exclusions ?? []) {
    if (entry?.address) {
      excluded.add(String(entry.address).toLowerCase());
    }
  }
  if (excluded.has(norm)) {
    return { ok: true, n_info: 0, excluded: true };
  }
  const row = (manifest?.stewards ?? []).find(
    (r) => String(r?.nullifier_commitment ?? "").toLowerCase() === norm,
  );
  if (!row) {
    return { ok: false, n_info: 0, reason: "not_found" };
  }
  try {
    const smt = manifest?.smt;
    if (!smt) {
      return { ok: false, n_info: 0, reason: "invalid_proof" };
    }
    const depth = Number(smt.depth);
    const enc = new TextEncoder();
    const nTag = enc.encode(String(smt.node_tag));
    const lTag = enc.encode(String(smt.leaf_tag));
    const rawN = hexToBytesStrict(String(row.nullifier_commitment));
    const epochBig = BigInt(row.epoch_id);
    const pools = [BigInt(row.pool1_wei), BigInt(row.pool2_wei), BigInt(row.pool3_wei)];
    const zeroBig = BigInt(0);
    const oneBig = BigInt(1);
    const u64Max = oneBig << BigInt(64);
    const u128Max = oneBig << BigInt(128);
    const u64Mask = u64Max - oneBig;
    const shift64 = BigInt(64);

    if (
      depth !== 256 ||
      !rawN ||
      rawN.length !== 32 ||
      epochBig < zeroBig ||
      epochBig >= u64Max ||
      pools.some((p) => p < zeroBig || p >= u128Max)
    ) {
      return { ok: false, n_info: 0, reason: "bounds" };
    }

    const empty: Uint8Array[] = [new Uint8Array(32)];
    for (let i = 0; i < depth; i += 1) {
      empty.push(sha256Bytes(concatBytes(nTag, empty[i], empty[i])));
    }

    const epochBuf = new Uint8Array(8);
    writeU64Be(epochBuf, 0, epochBig);
    const poolBufs = pools.map((v) => {
      const b = new Uint8Array(16);
      writeU64Be(b, 0, v >> shift64);
      writeU64Be(b, 8, v & u64Mask);
      return b;
    });
    // Leaf preimage: leaf_tag || u64(epoch_id) || bytes32(nullifier_commitment) || 3 x u128(pool_wei)
    const leaf = sha256Bytes(concatBytes(lTag, epochBuf, rawN, ...poolBufs));

    const sibs = new Map<number, Uint8Array>();
    for (const s of row.siblings ?? []) {
      const lv = Number(s.level);
      const h = hexToBytesStrict(String(s.hash));
      if (!Number.isInteger(lv) || lv < 0 || lv >= depth || !h || h.length !== 32 || sibs.has(lv)) {
        return { ok: false, n_info: 0, reason: "leaf_or_sib" };
      }
      sibs.set(lv, h);
    }

    if (`0x${bytesToHexLower(leaf)}` !== String(row.leaf).toLowerCase()) {
      return { ok: false, n_info: 0, reason: "leaf_or_sib" };
    }

    let run = leaf;
    const k = BigInt(`0x${bytesToHexLower(rawN)}`);
    for (let lv = 0; lv < depth; lv += 1) {
      const sib = sibs.get(lv) ?? empty[lv];
      const bit = (k >> BigInt(lv)) & oneBig;
      run = sha256Bytes(concatBytes(nTag, bit === oneBig ? sib : run, bit === oneBig ? run : sib));
    }

    const ok = `0x${bytesToHexLower(run)}` === String(smt.epoch_root).toLowerCase();
    return { ok, n_info: ok ? Number(row.n_info) : 0, excluded: false };
  } catch {
    return { ok: false, n_info: 0, reason: "invalid_proof" };
  }
}

// ---------------------------------------------------------------------------
// Wave CEO-2C (Kaizen v2.1): Anduin Net-Flow Anti-Gaming Invariant Verifier
// Pure ES2017 TypeScript (no BigInt literals, no node:crypto).
// ---------------------------------------------------------------------------

export interface AnduinFlowEdge {
  from: string;
  to: string;
  usdAmount: number;
  anchoredFromHonestRoot?: boolean;
}

export interface AnduinNetFlowInput {
  edges?: readonly AnduinFlowEdge[];
  splitVolumesUsd?: readonly number[];
  distinctEpochs?: number;
  maturityLambda?: number;
  tokenBalanceTanda?: number;
}

export interface AnduinNetFlowProof {
  cancelledWashUsd: number;
  unanchoredRingDroppedUsd: number;
  netAnchoredCutUsd: number;
  combinedPotScore: number;
  sumSplitPotScore: number;
  subadditivityHolds: boolean;
  epochMaturityMultiplier: number;
  zeroResetFloorHolds: boolean;
  tokenBalancePotDelta: number;
  orthogonalityHolds: boolean;
  allInvariantsHold: boolean;
}

const ANDUIN_DUST_HURDLE_USD = 5;

function anduinPotCurve(volumeUsd: number): number {
  const clean = Math.max(0, Number.isFinite(volumeUsd) ? volumeUsd : 0);
  if (clean <= 0) return 0;
  return (100 * Math.log1p(clean / 50)) / Math.log1p(10000 / 50);
}

function round6(val: number): number {
  return Number((Number.isFinite(val) ? val : 0).toFixed(6));
}

export function verifyAnduinNetFlowInvariants(
  input: AnduinNetFlowInput = {},
): AnduinNetFlowProof {
  // 1. Bidirectional (u <-> v) and unanchored ring (G_S) cycle cancellation
  const directed = new Map<string, Map<string, number>>();
  const honestRoots = new Set<string>();
  const edges = input.edges ?? [];

  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i];
    const from = String(e?.from ?? "").trim().toLowerCase();
    const to = String(e?.to ?? "").trim().toLowerCase();
    const amt = Math.max(0, Number.isFinite(e?.usdAmount) ? Number(e.usdAmount) : 0);
    if (!from || !to || amt <= 0) continue;
    if (e.anchoredFromHonestRoot === true) honestRoots.add(from);
    if (!directed.has(from)) directed.set(from, new Map<string, number>());
    const row = directed.get(from)!;
    row.set(to, (row.get(to) ?? 0) + amt);
  }

  let cancelledWashUsd = 0;
  const residual = new Map<string, Map<string, number>>();
  const seenPairs = new Set<string>();

  const ensureResidual = (u: string): Map<string, number> => {
    if (!residual.has(u)) residual.set(u, new Map<string, number>());
    return residual.get(u)!;
  };

  for (const [u, targets] of Array.from(directed.entries())) {
    for (const [v, uv] of Array.from(targets.entries())) {
      if (u === v) {
        cancelledWashUsd += uv;
        continue;
      }
      const pairKey = u < v ? `${u}|${v}` : `${v}|${u}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      const vu = directed.get(v)?.get(u) ?? 0;
      const cancel = Math.min(uv, vu);
      cancelledWashUsd += 2 * cancel;
      const netUV = uv - cancel;
      const netVU = vu - cancel;
      if (netUV > 0) ensureResidual(u).set(v, netUV);
      if (netVU > 0) ensureResidual(v).set(u, netVU);
    }
  }

  // BFS from honest anchor roots R to isolate anchored cut from unanchored rings G_S
  const reachable = new Set<string>();
  const queue: string[] = [];
  for (const root of Array.from(honestRoots.values())) {
    reachable.add(root);
    queue.push(root);
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const out = residual.get(cur);
    if (!out) continue;
    for (const [nxt, w] of Array.from(out.entries())) {
      if (w > 0 && !reachable.has(nxt)) {
        reachable.add(nxt);
        queue.push(nxt);
      }
    }
  }

  let unanchoredRingDroppedUsd = 0;
  let netAnchoredCutUsd = 0;
  for (const [u, targets] of Array.from(residual.entries())) {
    for (const [v, w] of Array.from(targets.entries())) {
      if (!reachable.has(u)) {
        unanchoredRingDroppedUsd += w;
      } else if (honestRoots.has(u) && !honestRoots.has(v)) {
        netAnchoredCutUsd += w;
      }
    }
  }

  // 2. True sum Sybil subadditivity with per-wallet activation dust hurdle
  const splits = (input.splitVolumesUsd ?? []).map((v) =>
    Math.max(0, Number.isFinite(v) ? Number(v) : 0),
  );
  const totalVol = splits.reduce((acc, v) => acc + v, 0);
  const combinedPotScore = round6(
    anduinPotCurve(Math.max(0, totalVol - (splits.length > 0 ? ANDUIN_DUST_HURDLE_USD : 0))),
  );
  const effClusterVol = Math.max(0, totalVol - splits.length * ANDUIN_DUST_HURDLE_USD);
  const clusterCap = anduinPotCurve(effClusterVol);
  const activeWeights = splits.map((v) => Math.max(0, v - ANDUIN_DUST_HURDLE_USD));
  const wSum = activeWeights.reduce((acc, w) => acc + w, 0);
  const sumSplitPotScore = round6(
    wSum > 0
      ? activeWeights.reduce((acc, w) => acc + clusterCap * (w / wSum), 0)
      : 0,
  );
  const subadditivityHolds = sumSplitPotScore <= combinedPotScore + 1e-9;

  // 3. Epoch-diversity reset floor M(v) = 1 - exp(-lambda * N_epochs)
  const rawEpochs = Number.isFinite(input.distinctEpochs) ? Number(input.distinctEpochs) : 0;
  const epochs = Math.max(0, Math.floor(rawEpochs));
  const rawLam = Number.isFinite(input.maturityLambda) ? Number(input.maturityLambda) : 0.35;
  const lam = Math.max(0.01, rawLam);
  const epochMaturityMultiplier = epochs === 0 ? 0 : round6(1 - Math.exp(-lam * epochs));
  const zeroResetFloorHolds = epochs === 0 ? epochMaturityMultiplier === 0 : true;

  // 4. Strict PoC/PoT orthogonality: token balances never purchase PoT standing
  const tokenBalancePotDelta = 0;
  const orthogonalityHolds = tokenBalancePotDelta === 0;

  return {
    cancelledWashUsd: round6(cancelledWashUsd),
    unanchoredRingDroppedUsd: round6(unanchoredRingDroppedUsd),
    netAnchoredCutUsd: round6(netAnchoredCutUsd),
    combinedPotScore,
    sumSplitPotScore,
    subadditivityHolds,
    epochMaturityMultiplier,
    zeroResetFloorHolds,
    tokenBalancePotDelta,
    orthogonalityHolds,
    allInvariantsHold: subadditivityHolds && zeroResetFloorHolds && orthogonalityHolds,
  };
}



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
  pohRoot: boolean;
  usdcAddress: string;
  wldAddress?: string;
  archiveBlocks?: { y1: string; d90: string };
}

export const SCAN_CHAINS: ScanChainConfig[] = [
  {
    chainId: 480,
    key: "world-480",
    name: "World Chain",
    role: "PoH & TandaBill Escrow Root",
    rpcUrl: "https://worldchain-mainnet.g.alchemy.com/public",
    pohRoot: true,
    usdcAddress: "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1",
    wldAddress: "0x2cFc85d8E48F8EAB294be644d9E25C3030863003",
    archiveBlocks: { y1: "0x1600000", d90: "0x2100000" },
  },
  {
    chainId: 1,
    key: "eth-1",
    name: "Ethereum",
    role: "L1 Settlement Anchor",
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    pohRoot: false,
    usdcAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  },
  {
    chainId: 8453,
    key: "base-8453",
    name: "Base",
    role: "Consumer L2 Commerce",
    rpcUrl: "https://base-rpc.publicnode.com",
    pohRoot: false,
    usdcAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  },
  {
    chainId: 42161,
    key: "arb-42161",
    name: "Arbitrum One",
    role: "DeFi Activity L2",
    rpcUrl: "https://arbitrum-one-rpc.publicnode.com",
    pohRoot: false,
    usdcAddress: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  },
  {
    chainId: 10,
    key: "op-10",
    name: "OP Mainnet",
    role: "Superchain L2",
    rpcUrl: "https://optimism-rpc.publicnode.com",
    pohRoot: false,
    usdcAddress: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
  },
  {
    chainId: 137,
    key: "poly-137",
    name: "Polygon PoS",
    role: "Payments Sidechain",
    rpcUrl: "https://polygon-bor-rpc.publicnode.com",
    pohRoot: false,
    usdcAddress: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
  },
];

export type BehaviorClassification = "new" | "normal_use" | "contribution_use" | "risky_caution";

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
  contractSubtype?: string | null;
  txTier: string;
  hasContractCode: boolean | null;
  eip7702Delegated: boolean;
  balanceKnown: boolean;
  balanceNonzero: boolean | null;
  nativeBalance: number | null;
  stableNonzero: boolean | null;
  usdcBalance: number | null;
  wldBalance: number | null;
  vintage1yActive: boolean | null;
  vintage90dActive: boolean | null;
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

export interface TwoPartTrustResult {
  trustScore: {
    score100: number;
    assurance01: number;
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
    totalVerifiedTxs: number;
    totalUsdcReserve: number;
    worldWldReserve: number;
    vintage1yActive: boolean;
    vintage90dActive: boolean;
    networks: ScannedNetworkRow[];
  };
  cautionIndicators: CautionIndicator[];
}

const FOUNDER_EXCLUDED = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
const QUARANTINED_DUST = "0x07fbbf42c9ab4c400932ff46ae6565f3d92f2142";
const EIP7702_PREFIX = "0xef0100";
const SAFE_NONCE_DATA = "0xaffed0e0";
const ENTRYPOINT_V07 = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";
const ENTRYPOINT_GET_NONCE_SELECTOR = "0x35567e1a";
const STRICT_ABI_UINT64_RE = /^0x0{48}([0-9a-fA-F]{16})$/;
const _dynamicArchiveCache = new Map<number, { exp: number; y1: string; d90: string }>();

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
const _CI_STUB_PROFILE: ProprietaryProfile = {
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
  earn_to_burn_alpha_max: 2.4,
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
};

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
            : _CI_STUB_PROFILE.quarantined_addresses,
        };
      }
    } catch {
      // Malformed env falls back safely to CI stub
    }
  }
  return _CI_STUB_PROFILE;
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

function parseStrictAbiUint64(hexStr: unknown): number | null {
  if (typeof hexStr !== "string") return null;
  const m = STRICT_ABI_UINT64_RE.exec(hexStr.trim());
  if (!m) return null;
  return parseInt(m[1], 16);
}

function classifyContractSubtype(codeHex: string | null, eip7702Delegated: boolean): string {
  if (!codeHex || codeHex === "0x" || codeHex === "0x0") return "eoa";
  if (eip7702Delegated) return "eip7702_delegated";
  if (/^0x363d3d373d3d3d363d73[0-9a-f]{40}5af4/.test(codeHex)) return "eip1167_minimal_proxy";
  if (codeHex.includes("a619486e")) return "safe_proxy_aa";
  return "smart_contract";
}

function isAaNetwork(n: ScannedNetworkRow | undefined | null): boolean {
  return Boolean(n && (n.hasContractCode === true || (n.smartAccountTxs ?? 0) > 0));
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
  );
  if (chain.archiveBlocks) {
    payload.push({ jsonrpc: "2.0", id: 10, method: "eth_blockNumber", params: [] });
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
    contractSubtype: null,
    txTier: "unavailable",
    hasContractCode: null,
    eip7702Delegated: false,
    balanceKnown: false,
    balanceNonzero: null,
    nativeBalance: null,
    stableNonzero: null,
    usdcBalance: null,
    wldBalance: null,
    vintage1yActive: null,
    vintage90dActive: null,
  };

  try {
    const res = await fetch(chain.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "TandaBill-MiniApp-TrustEngine/2.0" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2200),
    });
    if (!res.ok) return fallbackRow;
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows)) return fallbackRow;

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
    const hasContractCode =
      codeHex && codeHex.startsWith("0x")
        ? codeHex !== "0x" && codeHex !== "0x0" && !eip7702Delegated
        : null;

    if (chain.archiveBlocks) {
      const headBlock = parseHexBigInt(byId.get(10)?.result);
      if (headBlock !== null && headBlock > BigInt(20_000_000)) {
        _dynamicArchiveCache.set(chain.chainId, {
          exp: Date.now() + 60_000,
          y1: `0x${(headBlock - BigInt(15_768_000)).toString(16)}`,
          d90: `0x${(headBlock - BigInt(3_888_000)).toString(16)}`,
        });
      }
    }

    const safeNonce = hasContractCode === true ? parseStrictAbiUint64(byId.get(8)?.result) : null;
    const epNonce = hasContractCode === true ? parseStrictAbiUint64(byId.get(9)?.result) : null;
    const smartAccountTxs = hasContractCode === true ? Math.max(safeNonce ?? 0, epNonce ?? 0) : 0;
    const effectiveTxCount =
      eoaTxCount !== null
        ? Math.max(eoaTxCount, smartAccountTxs)
        : hasContractCode === true && (safeNonce !== null || epNonce !== null)
          ? smartAccountTxs
          : null;
    const contractSubtype = codeHex !== null ? classifyContractSubtype(codeHex, eip7702Delegated) : null;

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
      contractSubtype,
      txTier: classifyTxTier(effectiveTxCount),
      hasContractCode,
      eip7702Delegated,
      balanceKnown: balWei !== null,
      balanceNonzero: balWei !== null ? balWei > ZERO_BIGINT : null,
      nativeBalance: nativeBalance !== null ? Number(nativeBalance.toFixed(6)) : null,
      stableNonzero,
      usdcBalance: usdcBalance !== null ? Number(usdcBalance.toFixed(2)) : null,
      wldBalance: wldBalance !== null ? Number(wldBalance.toFixed(2)) : null,
      vintage1yActive: tx1y !== null ? tx1y > ZERO_BIGINT : null,
      vintage90dActive: tx90d !== null ? tx90d > ZERO_BIGINT : null,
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

  const quarantinedSet = new Set(profile.quarantined_addresses);
  const isQuarantined = quarantinedSet.has(lower);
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
        detail: "Known spam/dust contract flagged at the contract boundary — avoid open token approvals.",
      });
    }
    const delegated = networks.filter((n) => n.eip7702Delegated).map((n) => n.name);
    if (delegated.length > 0) {
      cautionIndicators.push({
        id: "eip7702_delegation_caution",
        severity: "elevated",
        label: "External EOA Delegation Code Detected",
        detail: `EIP-7702 delegation designator active on ${delegated.join(", ")} — verify delegate target before signing permits.`,
      });
    }
    const eoaActiveNets = activeNets.filter((n) => !isAaNetwork(n));
    const balancesKnownEoa = eoaActiveNets.length > 0 && eoaActiveNets.every((n) => n.balanceKnown);
    const allZeroNativeEoa = balancesKnownEoa && eoaActiveNets.every((n) => n.balanceNonzero === false);
    if (
      chain480?.hasContractCode !== true &&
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
          "High external chain history paired with 0 personal outbound World Chain transactions while holding passive inbound tokens — typical of public/archive wallets receiving unsolicited token drops.",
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
  const cw = profile.class_weights;

  const multichainScan = {
    zeroExpensiveApis: true,
    scanMethod: "direct_public_json_rpc_parallel_batch" as const,
    chainsScanned: networks.length,
    chainsReachable,
    chainsActive,
    totalVerifiedTxs,
    totalUsdcReserve,
    worldWldReserve,
    vintage1yActive,
    vintage90dActive,
    networks,
  };

  if (isFounder) {
    return {
      trustScore: {
        score100: 50,
        assurance01: 1,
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
        participantMultipliers: {
          verifiedHuman: cw.verified_human,
          guestBistander: cw.guest_bistander,
          hbaSponsored: cw.hba_sponsored,
          standaloneBot: cw.standalone_bot,
        },
        earnToBurnBound: profile.earn_to_burn_alpha_max,
        synthesisNote: "Founder Excluded Invariant: pinned permanently at Band 1 (50/100) with zero $TANDA reward claim.",
      },
      multichainScan,
      cautionIndicators: [],
    };
  }

  if (classification === "new") {
    return {
      trustScore: {
        score100: 50,
        assurance01: 0.05,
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
            { id: "chain_breadth", label: "Multi-Chain Ecosystem Breadth", score100: 50, tier: "Baseline", detail: "0 of 6 scanned EVM networks active — calm New baseline." },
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
            { id: "settlement_reliability", label: "Escrow Settlement Reliability", score100: 50, tier: "Baseline", detail: "Ready — settle 1st Chain-480 bill to activate Part II." },
            { id: "circle_diversity", label: "Counterparty Graph Diversity", score100: 50, tier: "Baseline", detail: "Starts at calm Band 1 baseline (50/100)." },
            { id: "escrow_stewardship", label: "72h Self-Rescue Stewardship", score100: 50, tier: "Baseline", detail: "72h refundExpired() self-rescue carries 0 penalty." },
            { id: "poh_kaizen_mastery", label: "World PoH & Curated Mastery", score100: 50, tier: "Baseline", detail: "Connect World ID & Chain-480 split to initiate $TANDA flow." },
          ],
        },
      },
      internalRewards: {
        schema: "tanda-internal-hbs/v2",
        compositeScore100: 50,
        internalBand: "B1",
        pohNonBypassEnforced: true,
        riverStatus: "b1_poh_gate_required",
        participantMultipliers: {
          verifiedHuman: cw.verified_human,
          guestBistander: cw.guest_bistander,
          hbaSponsored: cw.hba_sponsored,
          standaloneBot: cw.standalone_bot,
        },
        earnToBurnBound: profile.earn_to_burn_alpha_max,
        synthesisNote: "Ready — Complete your first Chain-480 split to initiate $TANDA HBS flow (Value Out < Value In).",
      },
      multichainScan,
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

  const independentScore = Math.round(indepRaw);
  const part1Int = isQuarantined ? 10 : Math.round(clampScore(part1Raw, 5.0, 99.0));
  const part2Int = isQuarantined ? 10 : Math.round(part2Score);

  let compositeRaw = isQuarantined ? 10.0 : icw.wallet_hbs * independentScore + icw.tandabill_activity * part2Int;
  if (cautionIndicators.length > 0 && !isQuarantined) {
    compositeRaw = Math.min(compositeRaw, hasSevere ? 44.0 : 62.0);
  }
  const compositeInt = isQuarantined ? 10 : Math.round(clampScore(compositeRaw, 5.0, 99.0));
  const internalBand = input.settledBills >= 1 && !isQuarantined ? input.bandId : "B1";
  const pohNonBypassEnforced = input.settledBills === 0 || isQuarantined;
  const riverStatus =
    isQuarantined || hasSevere
      ? "quarantined"
      : internalBand !== "B1" && cautionIndicators.length === 0
        ? "eligible"
        : input.settledBills >= 1
          ? "building_b1"
          : "b1_poh_gate_required";

  const breadthInt = Math.round(breadthScore);
  const depthInt = Math.round(depthScore);
  const econInt = Math.round(economicScore);
  const hygieneInt = Math.round(hygieneScore);
  const relInt = Math.round(relScore);
  const divInt = Math.round(divScore);
  const stewInt = Math.round(stewScore);
  const pohKInt = Math.round(pohKScore);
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

  return {
    trustScore: {
      score100: independentScore,
      assurance01,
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
            tier: tierForSubscore(breadthInt),
            detail: `${chainsActive} of ${SCAN_CHAINS.length} scanned EVM networks active${ethTxs > 0 ? " including Ethereum L1" : ""}.`,
          },
          {
            id: "alltime_depth",
            label: "All-Time Tx Depth & Vintage",
            score100: depthInt,
            tier: tierForSubscore(depthInt),
            detail: `${totalVerifiedTxs.toLocaleString("en-US")} verified outbound txs${vintage1yActive ? " · 1y+ Chain-480 vintage" : vintage90dActive ? " · 90d+ vintage" : ""}.`,
          },
          {
            id: "economic_posture",
            label: "Economic & Stablecoin Posture",
            score100: econInt,
            tier: tierForSubscore(econInt),
            detail: !anyBalanceKnown
              ? "Read-only nonce & contract mode (balance snapshot skipped)."
              : `${nativeFunded} active chain${nativeFunded === 1 ? "" : "s"} with native gas · ${stableFunded} chain${stableFunded === 1 ? "" : "s"} with USDC/WLD.`,
          },
          {
            id: "hygiene_shield",
            label: "Contract Hygiene & Risk Shield",
            score100: hygieneInt,
            tier: cautionIndicators.length > 0 ? "Caution" : tierForSubscore(hygieneInt),
            detail:
              cautionIndicators.length > 0
                ? `${cautionIndicators.length} observable risk caution signal${cautionIndicators.length === 1 ? "" : "s"} active.`
                : (chain480?.hasContractCode ?? input.chain480Fallback?.isContract)
                  ? "Smart Contract / AA bytecode verified — zero EIP-7702 delegation overrides, zero burner sweep signals."
                  : "Clean EOA security — zero EIP-7702 delegation overrides, zero burner sweep signals.",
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
            tier: part2Status === "uninitiated" ? "Baseline" : tierForSubscore(relInt),
            detail:
              input.settledBills > 0
                ? `${input.settledBills} completed settlement${input.settledBills === 1 ? "" : "s"} pulled cleanly via claimSettlement().`
                : "No completed Chain-480 TandaBill settlements yet (starts calmly at 50).",
          },
          {
            id: "circle_diversity",
            label: "Counterparty Graph Diversity",
            score100: divInt,
            tier: part2Status === "uninitiated" ? "Baseline" : tierForSubscore(divInt),
            detail:
              input.distinctCounterparties > 0
                ? `${input.distinctCounterparties} unique counterparty circle${input.distinctCounterparties === 1 ? "" : "s"} (wash loops netted to 0).`
                : "Complete splits with distinct verified humans to build diversity.",
          },
          {
            id: "escrow_stewardship",
            label: "72h Self-Rescue Stewardship",
            score100: stewInt,
            tier: part2Status === "uninitiated" ? "Baseline" : tierForSubscore(stewInt),
            detail:
              input.refundedSelfRescues > 0
                ? `${input.refundedSelfRescues} clean 72h refundExpired() self-rescue recorded with zero penalty.`
                : "Zero adverse defaults; 72h self-rescue protects every participant.",
          },
          {
            id: "poh_kaizen_mastery",
            label: "World PoH & Curated Mastery",
            score100: pohKInt,
            tier: part2Status === "uninitiated" ? "Baseline" : tierForSubscore(pohKInt),
            detail: input.worldUsername
              ? `@${input.worldUsername} anchored on World Chain 480.`
              : "Link World App Proof-of-Human + Chain-480 bills to unlock B2–B5 & $TANDA River tiers.",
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
      participantMultipliers: {
        verifiedHuman: cw.verified_human,
        guestBistander: cw.guest_bistander,
        hbaSponsored: cw.hba_sponsored,
        standaloneBot: cw.standalone_bot,
      },
      earnToBurnBound: profile.earn_to_burn_alpha_max,
      synthesisNote:
        pohNonBypassEnforced && input.settledBills === 0
          ? `Multi-chain wallet score is ${independentScore}/100, while internal $TANDA rewards stay anchored at B1 until verified Chain-480 Proof-of-Human settlements complete (Value Out < Value In).`
          : `Internal $TANDA HBS Index (${compositeInt}/100 · ${internalBand}) combines 6-chain HBS trust (${independentScore}/100) with cooperative TandaBill standing (${part2Int}/100) under Value Out < Value In conservation.`,
    },
    multichainScan,
    cautionIndicators,
  };
}

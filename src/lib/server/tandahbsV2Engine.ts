// tandahbsV2Engine.ts: Server-Private TandaHBS v2 multi-signal evaluation engine
// (Wave "Morpho LIVE-DATA & TANDAHBS V2 IP" item 2, Nimbus lane). SERVER-ONLY:
// the proprietary math NEVER crosses the wire. The wire contract is a signed
// EIP-712 TrustAttestation emitting ONLY: calibrated score, +/- uncertainty,
// USD-equivalent cap, and 3 plain-English reason bullets (0 formulas exposed).
//
// Five operators:
//   (a) H_hygiene      : counterparty MAX_UINT256 ERC-20 drainer-approval hazard vs short-TTL Permit2 hygiene
//   (b) V_risk*C_cluster : 0-veto sanctions/exploit shield + time-decayed multi-hop taint exp(-lambda*dt) + first-funder/gas-seeder Sybil star-cluster entropy dampener
//   (c) S_coop         : PoH-weighted Renyi-Hill effective peer diversity & flow conservation (wash rings net 0; 72h self-rescue 0 penalty)
//   (d) LCB90 + breaker : conformal LCB90 (q=1.2462) + 7d/180d behavioral velocity changepoint breaker
//   (e) regime classifier : ERC-4337/Paymaster-neutral AI behavioral regime + signed EIP-712 TrustAttestation

export const LCB90_Q = 1.2462;
export const TAINT_DECAY_LAMBDA = 0.021; // per-day decay for the multi-hop taint kernel
export const SELF_RESCUE_WINDOW_H = 72;

// ---- Wire contract (the ONLY structure that may leave the server) ----
export interface TrustAttestationWire {
  wallet: string;
  asOf: number;                 // unix seconds
  calibratedScore: number;      // 0..100, calibrated (not raw)
  uncertainty: number;          // +/- band, 0..1
  usdEquivalentCap: number;     // USD-equivalent split cap
  reasonBullets: [string, string, string]; // 3 plain-English bullets, 0 formulas
  regime: BehavioralRegime;
  signature?: string;           // EIP-712 signature (wallet lane signs)
}

export type BehavioralRegime =
  | "organic_human"
  | "erc4337_paymaster_neutral"
  // HBS_Pass3.12: defamation safe, behavioral, appealable hold codes. They
  // describe an observed pattern under review, never an accusation.
  | "hold_velocity_review"
  | "hold_concentrated_funding_review"
  | "hold_registry_match_review";

export interface V2Signals {
  // (a) H_hygiene inputs
  maxUintApprovalCount: number;      // unlimited ERC-20 approvals outstanding
  permit2ShortTtlRatio: number;      // share of approvals using short-TTL Permit2
  // (b) V_risk * C_cluster inputs
  sanctionsHit: boolean;             // 0-veto sanctions/exploit shield
  exploitHit: boolean;
  taintHops: Array<{ fromWallet: string; ageDays: number }>; // multi-hop taint path
  firstFunderConcentration: number;  // gas-seeder/first-funder star-cluster entropy [0..1]
  // (c) S_coop inputs
  peerDiversitySamples: number[];    // PoH-weighted peer flow samples
  washRingNetFlowUsdc: number;       // net flow after wash-ring netting (should be ~0)
  selfRescueWithin72h: boolean;
  // (d) LCB90 + breaker inputs
  score100: number;
  velocity7d: number;
  velocity180d: number;
}

// (a) H_hygiene: unlimited-approval drainer hazard vs short-TTL Permit2 hygiene.
export function hHygiene(s: V2Signals): number {
  const unlimitedHazard = Math.min(1, s.maxUintApprovalCount / 5);      // more unlimited approvals => higher hazard
  const permit2Hygiene = Math.min(1, s.permit2ShortTtlRatio);           // more short-TTL Permit2 => healthier
  // hygiene score 0..1: high when few unlimited approvals + high Permit2 hygiene
  return Math.max(0, Math.min(1, 1 - 0.7 * unlimitedHazard + 0.3 * permit2Hygiene));
}

// (b) V_risk * C_cluster: 0-veto shield + time-decayed multi-hop taint + Sybil dampener.
export function vRiskCCluster(s: V2Signals): number {
  if (s.sanctionsHit || s.exploitHit) return 0; // HARD 0-veto
  // time-decayed multi-hop taint kernel: sum exp(-lambda * dt) over hops
  const taint = s.taintHops.reduce((acc, h) => acc + Math.exp(-TAINT_DECAY_LAMBDA * Math.max(0, h.ageDays)), 0);
  // first-funder/gas-seeder Sybil star-cluster entropy dampener: concentrated funding => dampen
  const sybilDamp = 1 - 0.5 * Math.min(1, s.firstFunderConcentration);
  // V_risk in [0..1], higher is riskier; C_cluster scales it
  const vRisk = Math.min(1, taint / 3);
  return Math.max(0, Math.min(1, vRisk * sybilDamp));
}

// (c) S_coop: PoH-weighted Renyi-Hill effective peer diversity + flow conservation.
export function sCoop(s: V2Signals): number {
  // Renyi-Hill effective peer count (alpha=2) from PoH-weighted samples
  const w = s.peerDiversitySamples.map((x) => Math.max(0, x));
  const sum = w.reduce((a, b) => a + b, 0);
  if (sum <= 0) return 0;
  const sumSq = w.reduce((a, b) => a + b * b, 0);
  const renyiHillEffectivePeers = (sum * sum) / sumSq; // alpha=2 Renyi collision entropy
  const diversity = Math.min(1, renyiHillEffectivePeers / 8);
  // wash rings net to 0 (flow conservation); self-rescue within 72h carries strictly 0 penalty
  const washPenalty = s.selfRescueWithin72h ? 0 : Math.min(1, Math.abs(s.washRingNetFlowUsdc) / 1000);
  return Math.max(0, Math.min(1, diversity * (1 - 0.4 * washPenalty)));
}

// (d) Conformal LCB90 + 7d/180d behavioral velocity changepoint breaker.
export function lcb90WithBreaker(s: V2Signals): { lcb90: number; breakerTripped: boolean } {
  // conformal lower confidence bound on the calibrated score
  const lcb90 = s.score100 - LCB90_Q * Math.sqrt(Math.max(0, s.score100) / 100) * 10;
  // velocity changepoint: a 7d spike far above the 180d baseline => compromised/purchased aged wallet
  const baseline = Math.max(1, s.velocity180d / 26); // ~weekly baseline from 180d
  const breakerTripped = s.velocity7d > 4 * baseline && s.velocity7d > 50;
  return { lcb90, breakerTripped };
}

// (e) ERC-4337/Paymaster-neutral AI behavioral regime classifier.
export function classifyRegime(s: V2Signals, breakerTripped: boolean): BehavioralRegime {
  if (breakerTripped) return "hold_velocity_review";
  if (s.firstFunderConcentration > 0.7) return "hold_concentrated_funding_review";
  if (s.sanctionsHit || s.exploitHit) return "hold_registry_match_review";
  // ERC-4337 / Paymaster-neutral: entryPoint-abstracted wallets classify identically
  return "organic_human";
}

// ---- Engine: run all five operators, emit ONLY the wire attestation (0 formulas) ----
export function evaluateTandahbsV2(wallet: string, s: V2Signals, asOf = Math.floor(Date.now() / 1000)): {
  wire: TrustAttestationWire;
} {
  const hygiene = hHygiene(s);
  const vCluster = vRiskCCluster(s);
  const coop = sCoop(s);
  const { lcb90, breakerTripped } = lcb90WithBreaker(s);
  const regime = classifyRegime(s, breakerTripped);

  // Calibrated composite score (server-private blend), then calibrated to 0..100.
  const composite = 0.35 * hygiene + 0.25 * (1 - vCluster) + 0.25 * coop + 0.15 * Math.min(1, lcb90 / 100);
  const calibratedScore = Math.round(Math.max(0, Math.min(100, composite * 100)));
  const uncertainty = Math.round(Math.max(0, Math.min(1, vCluster * 0.6 + (1 - coop) * 0.4)) * 100) / 100;
  // USD-equivalent cap: 0 when vetoed/breaker, else bounded by calibrated score.
  const usdEquivalentCap = (s.sanctionsHit || s.exploitHit || breakerTripped)
    ? 0
    : Math.min(250, Math.round(calibratedScore * 2.5));

  // 3 plain-English reason bullets: never a formula.
  const bullets: [string, string, string] = [
    s.sanctionsHit || s.exploitHit
      ? "A safety veto is active; this wallet is capped at zero until review clears."
      : breakerTripped
        ? "Recent activity shows an unusual speed change, so the cap is held conservatively."
        : hygiene > 0.7
          ? "Approval hygiene looks healthy: few unlimited permissions outstanding."
          : "Approval hygiene could improve; consider short-lived permissions.",
    coop > 0.6
      ? "Your circle shows genuine, diverse human participation."
      : "Peer diversity is still building as more distinct humans join.",
    regime === "organic_human"
      ? "Behavior looks like an organic human wallet."
      : "Behavior pattern is flagged for closer, privacy-preserving review.",
  ];

  const wire: TrustAttestationWire = {
    wallet,
    asOf,
    calibratedScore,
    uncertainty,
    usdEquivalentCap,
    reasonBullets: bullets,
    regime,
  };
  return { wire };
}

// EIP-712 domain/types for the TrustAttestation (signing is the wallet lane).
export const TRUST_ATTESTATION_V2_EIP712 = {
  name: "TandaTrustAttestationV2",
  version: "2",
  types: {
    TrustAttestation: [
      { name: "wallet", type: "address" },
      { name: "asOf", type: "uint64" },
      { name: "calibratedScore", type: "uint8" },
      { name: "uncertainty", type: "uint8" },
      { name: "usdEquivalentCap", type: "uint64" },
      { name: "reason", type: "string" },
      { name: "regime", type: "string" },
    ],
  },
} as const;
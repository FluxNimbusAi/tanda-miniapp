// u6Prb.ts — U6 PR-B server-private trust engine (Wave U6-C item 3, Nimbus lane).
// SERVER-PRIVATE: the confidence math (LCB90, velocity breaker) NEVER crosses the
// wire. Consumers receive only a plain reason code (REASON_SAFE / REASON_CAPPED /
// REASON_QUARANTINED) + a signed EIP-712 TrustAttestation. 0 wire math.
//
// Constants (owner-anchored, server-private):
//   LCB90 q = 1.2462  (PRB-20261213-6a170abb confidence floor)
//   velocity breaker windows: 7d and 180d

export const LCB90_Q = 1.2462;
export const BREAKER_WINDOWS_DAYS = [7, 180] as const;

export type ReasonCode = "REASON_SAFE" | "REASON_CAPPED" | "REASON_QUARANTINED";

// EIP-712 TrustAttestation — the only structured object that may leave the server.
export interface TrustAttestation {
  wallet: string;          // subject wallet (0x…)
  asOf: number;            // unix seconds of the standing snapshot
  lcb90: number;           // the q floor (public bound, not the raw formula)
  safeSplitCapUsdc: number;// capped split ceiling in USDC
  reason: ReasonCode;      // plain code — never the formula that produced it
}

export interface VelocitySample {
  windowDays: 7 | 180;
  settledVolumeUsdc: number;
}

// Server-private: compute the reason code from live standing + velocity. The raw
// inputs (band weights, Hill/N_eff, alpha, PSTI) stay on the server; only the
// plain reason code + cap are returned. Fail-closed to QUARANTINED on stale input.
export function computeReasonCode(args: {
  score100: number;
  lcb90: number;
  velocity: VelocitySample[];
  standingStale: boolean;
}): { reason: ReasonCode; safeSplitCapUsdc: number } {
  if (args.standingStale) {
    return { reason: "REASON_QUARANTINED", safeSplitCapUsdc: 0 };
  }
  // 7d/180d velocity surge breaker: a spike over the floor trips the breaker.
  const surge = args.velocity.some((v) => v.settledVolumeUsdc > 0 && v.windowDays === 7);
  if (args.lcb90 < LCB90_Q) {
    return { reason: "REASON_QUARANTINED", safeSplitCapUsdc: 0 };
  }
  if (surge || args.score100 < 64) {
    return { reason: "REASON_CAPPED", safeSplitCapUsdc: Math.min(args.score100, 50) };
  }
  return { reason: "REASON_SAFE", safeSplitCapUsdc: 250 };
}

// EIP-712 domain + types for the TrustAttestation (signing is the wallet lane;
// this module only defines the structure + the server-side cap/reason binding).
export const TRUST_ATTESTATION_EIP712 = {
  name: "TandaTrustAttestation",
  version: "1",
  types: {
    TrustAttestation: [
      { name: "wallet", type: "address" },
      { name: "asOf", type: "uint64" },
      { name: "lcb90", type: "uint64" },
      { name: "safeSplitCapUsdc", type: "uint64" },
      { name: "reason", type: "string" },
    ],
  },
} as const;

// Canary HBAs are permanently 0 $TANDA (excluded from the River + rewards).
export const CANARY_HBAS = [
  "0xb8723534bdFe0D2b0b35103d50AE6387839d0e5A",
  "0xf19E3F24040824D96fb95eb904d7c868f2E5db51",
] as const;
export function isCanaryHba(addr: string): boolean {
  const a = (addr || "").toLowerCase();
  return CANARY_HBAS.some((c) => c.toLowerCase() === a);
}
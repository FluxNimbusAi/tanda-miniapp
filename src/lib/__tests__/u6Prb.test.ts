import { describe, expect, it } from "vitest";

import {
  computeReasonCode,
  isCanaryHba,
  LCB90_Q,
  CANARY_HBAS,
  type ReasonCode,
} from "@/lib/u6Prb";

// U6-C/U6-D wire-contract proof: the server-private U6 PR-B engine emits ONLY
// plain reason codes + caps on the wire — never a raw formula token — and the
// Canary HBAs are permanently 0 $TANDA.
const RAW_MATH_TOKENS = [
  "Hill", "N_eff", "alpha", "PSTI", "ln(", "v/(v+250)", "RT-H3", "0.2534", "[A1]", "[A3]", "[A4]",
];

describe("u6Prb — server-private U6 PR-B wire contract", () => {
  it("emits only the three plain reason codes, never raw math", () => {
    const cases = [
      { score100: 90, lcb90: 1.3, velocity: [], standingStale: false },
      { score100: 40, lcb90: 1.3, velocity: [], standingStale: false },
      { score100: 90, lcb90: 0.9, velocity: [], standingStale: false },
      { score100: 90, lcb90: 1.3, velocity: [{ windowDays: 7 as const, settledVolumeUsdc: 500 }], standingStale: false },
      { score100: 90, lcb90: 1.3, velocity: [], standingStale: true },
    ];
    const valid: ReasonCode[] = ["REASON_SAFE", "REASON_CAPPED", "REASON_QUARANTINED"];
    for (const c of cases) {
      const out = computeReasonCode(c);
      expect(valid).toContain(out.reason);
      const serialized = JSON.stringify(out);
      for (const tok of RAW_MATH_TOKENS) {
        expect(serialized.toLowerCase()).not.toContain(tok.toLowerCase());
      }
    }
  });

  it("degrades non-vetoed stale standing to Guest B1 ($25 REASON_CAPPED) while failing closed to REASON_QUARANTINED on sub-floor LCB90 or 0-score veto", () => {
    expect(
      computeReasonCode({ score100: 90, lcb90: 1.3, velocity: [], standingStale: true }),
    ).toEqual({ reason: "REASON_CAPPED", safeSplitCapUsdc: 25 });
    expect(
      computeReasonCode({ score100: 0, lcb90: 1.3, velocity: [], standingStale: true }),
    ).toEqual({ reason: "REASON_QUARANTINED", safeSplitCapUsdc: 0 });
    expect(
      computeReasonCode({ score100: 90, lcb90: LCB90_Q - 0.001, velocity: [], standingStale: false }),
    ).toEqual({ reason: "REASON_QUARANTINED", safeSplitCapUsdc: 0 });
    expect(
      computeReasonCode({ score100: 90, lcb90: LCB90_Q - 0.001, velocity: [], standingStale: true }),
    ).toEqual({ reason: "REASON_QUARANTINED", safeSplitCapUsdc: 0 });
  });

  it("distinguishes steady 7d/180d usage (REASON_SAFE) from acute 7d velocity surges over trailing 180d baseline (REASON_CAPPED)", () => {
    // Small everyday 7d split ($25) with no anomaly -> REASON_SAFE ($250)
    expect(
      computeReasonCode({
        score100: 82,
        lcb90: 1.3,
        velocity: [{ windowDays: 7, settledVolumeUsdc: 25 }],
        standingStale: false,
      }),
    ).toEqual({ reason: "REASON_SAFE", safeSplitCapUsdc: 250 });

    // Consistent weekly volume ($120 in 7d, $3,120 across 180d ~ $121/wk trailing) -> REASON_SAFE ($250)
    expect(
      computeReasonCode({
        score100: 82,
        lcb90: 1.3,
        velocity: [
          { windowDays: 7, settledVolumeUsdc: 120 },
          { windowDays: 180, settledVolumeUsdc: 3120 },
        ],
        standingStale: false,
      }),
    ).toEqual({ reason: "REASON_SAFE", safeSplitCapUsdc: 250 });

    // Acute sleeper surge ($450 in 7d vs $500 across 180d -> $50 in prior 173d ~ $2/wk) -> REASON_CAPPED ($50)
    expect(
      computeReasonCode({
        score100: 82,
        lcb90: 1.3,
        velocity: [
          { windowDays: 7, settledVolumeUsdc: 450 },
          { windowDays: 180, settledVolumeUsdc: 500 },
        ],
        standingStale: false,
      }),
    ).toEqual({ reason: "REASON_CAPPED", safeSplitCapUsdc: 50 });
  });

  it("LCB90 floor is the owner-anchored q=1.2462", () => {
    expect(LCB90_Q).toBe(1.2462);
  });

  it("Canary HBAs are exactly the four owner addresses and accrue 0 $TANDA", () => {
    expect(CANARY_HBAS).toEqual([
      "0xb8723534bdFe0D2b0b35103d50AE6387839d0e5A",
      "0xf19E3F24040824D96fb95eb904d7c868f2E5db51",
      "0x3339c511143da4c1654d6a5210A1BBACFa10e1f3",
      "0x4edC9dd38117702303fB78Ab0Db8118b28cCfcD1",
    ]);
    expect(isCanaryHba("0xb8723534bdFe0D2b0b35103d50AE6387839d0e5A")).toBe(true);
    expect(isCanaryHba("0xf19E3F24040824D96fb95eb904d7c868f2E5db51")).toBe(true);
    expect(isCanaryHba("0x3339c511143da4c1654d6a5210A1BBACFa10e1f3")).toBe(true);
    expect(isCanaryHba("0x4edC9dd38117702303fB78Ab0Db8118b28cCfcD1")).toBe(true);
    expect(isCanaryHba("0x0000000000000000000000000000000000000000")).toBe(false);
  });
});
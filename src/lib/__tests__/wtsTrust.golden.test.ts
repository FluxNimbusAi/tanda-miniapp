// KZ-004 Part 2 S3 golden pins — WTS V_risk term in the trust engine (ledger gap #1).
// Synthetic ledger-abbreviated fixtures + manifest floor via boot cache (P2-C1);
// no network: evaluateWtsTerm/isQuarantinedAddress are pure lookups (zero-API path).
import { describe, expect, it } from "vitest";
import {
  QUARANTINED_DUST, evaluateWtsTerm, isQuarantinedAddress,
} from "@/lib/multichainTrustEngine";
import { CITED_EXPLOIT_SEEDS } from "@/lib/wtsSeedSync";
import { multiplicativeVeto } from "@/lib/wtsRisk";

const BENIGN = "0xd8da000000000000000000000000000000006045"; // vitalik.eth shape (C1 benign pin)
const AA = "0xef0100" + "1".repeat(40); // C5 audited-AA shape
const NEAR_MISS = "0x098b000000000000000000000000000000002f97"; // 1 char off seed shape

describe("KZ-004 S3 trust-engine V_risk golden matrix", () => {
  it("C2 manifest floor: real Ronin + Poly seeds quarantine via boot cache", () => {
    expect(evaluateWtsTerm(CITED_EXPLOIT_SEEDS[0].address.toLowerCase()).quarantined).toBe(true);
    expect(evaluateWtsTerm(CITED_EXPLOIT_SEEDS[1].address.toLowerCase()).quarantined).toBe(true);
  });
  it("C1 benign zero-regression: vitalik.eth shape neutral, no veto", () => {
    const r = evaluateWtsTerm(BENIGN);
    expect(r.quarantined).toBe(false);
    expect(r.veto).toBe(false);
    expect(isQuarantinedAddress(BENIGN)).toBe(false);
  });
  it("C5 audited-AA never quarantines (whitelist KZ-005; seeds are EOAs)", () => {
    expect(evaluateWtsTerm(AA).quarantined).toBe(false);
  });
  it("C3 exact-confirm: near-miss seed (1 char off) does not veto", () => {
    expect(evaluateWtsTerm(NEAR_MISS).quarantined).toBe(false);
  });
  it("legacy quarantine preserved side-by-side (never replaced by WTS)", () => {
    expect(isQuarantinedAddress(QUARANTINED_DUST.toLowerCase())).toBe(true);
    expect(evaluateWtsTerm(QUARANTINED_DUST.toLowerCase()).quarantined).toBe(false);
  });
  it("route clamp pickup: WTS seed reads quarantined at isQuarantinedAddress (RT-WEB-05 B1/$0)", () => {
    expect(isQuarantinedAddress(CITED_EXPLOIT_SEEDS[0].address.toLowerCase())).toBe(true);
  });
  it("constitution: veto binds score multiplicatively only — Poly pre-fix 71 -> 0", () => {
    expect(multiplicativeVeto(71, true)).toBe(0);
    expect(multiplicativeVeto(71, false)).toBe(71);
  });
});
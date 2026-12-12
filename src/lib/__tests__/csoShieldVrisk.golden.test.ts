// KZ-004 Part 2 S2 golden pins — V_risk term wired into evaluateExtractionShield.
// Ledger-abbreviated synthetic fixtures ONLY (P2-C1); production seeds ride the boot
// cache (synced manifest with per-entry receipts). All calls dryRun => hermetic windows.
import { describe, expect, it } from "vitest";
import { evaluateExtractionShield } from "@/lib/csoHbsShield";
import { buildVetoIndex, multiplicativeVeto } from "@/lib/wtsRisk";
import { CITED_EXPLOIT_SEEDS } from "@/lib/wtsSeedSync";

const SYN_A = "0x098b000000000000000000000000000000002f96"; // seed shape (ledger-abbreviated)
const SYN_B = "0xc8a6000000000000000000000000000000009963";
const BENIGN = "0xd8dA000000000000000000000000000000006045"; // vitalik.eth shape (C1 benign pin)
const AA = "0xef0100" + "1".repeat(40); // C5 audited-AA shape
const seedIdx = buildVetoIndex([SYN_A, SYN_B]);
const ctx = (ipKey: string, target: string) => ({ ipKey, target, operation: "check_wallet", dryRun: true });

describe("KZ-004 S2 shield V_risk golden matrix", () => {
  it("seed target: multiplicative veto -> score 0, tier clean, pass-through auditable + signal", () => {
    const d = evaluateExtractionShield({ ...ctx("ip:s1", SYN_A), wts: { idx: seedIdx } });
    expect(d.anomalyScore).toBe(0); // multiplicative ONLY — never additive
    expect(d.tier).toBe("clean");
    expect(d.blocked).toBe(false);
    expect(d.signals).toContain("wts_seed_veto");
  });
  it("no injection => no WTS term: same target carries no wts signal (A/B seam)", () => {
    const d = evaluateExtractionShield(ctx("ip:s2", SYN_A));
    expect(d.signals).not.toContain("wts_seed_veto");
  });
  it("C1 benign zero-regression: vitalik.eth shape untouched with seed index injected", () => {
    const withWts = evaluateExtractionShield({ ...ctx("ip:b1", BENIGN), wts: { idx: seedIdx } });
    const plain = evaluateExtractionShield(ctx("ip:b2", BENIGN));
    expect(withWts.signals).toEqual(plain.signals);
    expect(withWts.anomalyScore).toBe(plain.anomalyScore);
    expect(withWts.signals).not.toContain("wts_seed_veto");
  });
  it("C3 bloom FP alone never vetoes: near-miss seed passes exact-confirm gate", () => {
    const fp = "0x098b000000000000000000000000000000002f97"; // 1 char off a seed
    const d = evaluateExtractionShield({ ...ctx("ip:f1", fp), wts: { idx: seedIdx } });
    expect(d.signals).not.toContain("wts_seed_veto");
  });
  it("C5 audited-AA never quarantines: whitelist short-circuit beats bloom-hit shape", () => {
    const d = evaluateExtractionShield({ ...ctx("ip:a1", AA), wts: { idx: buildVetoIndex([AA]), audited: new Set([AA]) } });
    expect(d.signals).not.toContain("wts_seed_veto");
  });
  it("C2 manifest floor end-to-end: real Ronin seed vetoes via boot cache; benign passes", () => {
    const ronin = evaluateExtractionShield(ctx("ip:m1", CITED_EXPLOIT_SEEDS[0].address));
    expect(ronin.signals).toContain("wts_seed_veto"); // production seed, boot cache, zero-API
    const benign = evaluateExtractionShield(ctx("ip:m2", BENIGN));
    expect(benign.signals).not.toContain("wts_seed_veto");
  });
  it("never-additive pin: multiplicative veto zeroes, clean passes (C2 shape carried)", () => {
    expect(multiplicativeVeto(87, true)).toBe(0);
    expect(multiplicativeVeto(87, false)).toBe(87);
  });
});
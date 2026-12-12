// KZ-004 golden pins — C1–C5 binding kill-pass terms + red-team archetypes (t_ed232465).
import { describe, expect, it } from "vitest";
import {
  buildVetoIndex, computeVrisk, hystStep, maxAncestorTaint, multiplicativeVeto,
  roundTripMult, PINNED_HOPS, THETA_Q, HYST_MARGIN, T_CLEAN_EXIT,
} from "@/lib/wtsRisk";

const SEEDS = ["0x098b000000000000000000000000000000002f96", "0xc8a6000000000000000000000000000000009963"];
const AA = "0xef0100" + "1".repeat(40);

describe("KZ-004 V_risk golden matrix", () => {
  it("C4: 3-hop taint quarantines; hop H+1 descendant stays clean", () => {
    expect(maxAncestorTaint([{ addr: SEEDS[0], taint: 1, hop: PINNED_HOPS }])).toBe(1);
    expect(maxAncestorTaint([{ addr: SEEDS[0], taint: 1, hop: PINNED_HOPS + 1 }])).toBe(0);
    const r = computeVrisk({ addr: "0xabc", idx: buildVetoIndex([]), audited: new Set(), links: [{ addr: SEEDS[0], taint: 1, hop: 4 }] });
    expect(r.quarantined).toBe(false);
  });
  it("C1: r clamp kills non-monotone revival at 1.5 and -0.5", () => {
    expect(roundTripMult(1.5)).toBe(0);
    expect(roundTripMult(-0.5)).toBe(1);
    expect(roundTripMult(0.5)).toBe(0.25);
  });
  it("C2: hysteresis band width>0, single-crossing sweep, no double-flip", () => {
    expect(HYST_MARGIN).toBeGreaterThan(0);
    let st: "clean" | "quarantined" = "clean";
    let streak = 0;
    const flips: string[] = [];
    for (const v of [0.4, 0.55, 0.7, 0.55, 0.4, 0.7, 0.7, 0.7]) {
      const nx = hystStep(st, v, streak);
      if (nx.state !== st) flips.push(nx.state);
      st = nx.state; streak = nx.cleanStreak;
    }
    // enter once at 0.4; exit once only after T_CLEAN_EXIT epochs >= entry+margin
    expect(flips).toEqual(["quarantined", "clean"]);
    expect(streak).toBe(0);
    expect(T_CLEAN_EXIT).toBe(3);
  });
  it("C3: bloom candidate without exact confirm does NOT veto", () => {
    const idx = buildVetoIndex(SEEDS);
    expect(computeVrisk({ addr: SEEDS[0], idx, audited: new Set(), links: [] }).veto).toBe(true);
    const fp = "0x098b000000000000000000000000000000002f97"; // bloom-collide candidate, not exact
    const idxEmpty = buildVetoIndex([]);
    idxEmpty.bits = idx.bits; // force bloom bits without exact membership
    expect(computeVrisk({ addr: fp, idx: idxEmpty, audited: new Set(), links: [] }).veto).toBe(false);
  });
  it("C5: audited AA never quarantines even under bloom hit + taint", () => {
    const idx = buildVetoIndex([AA]);
    const r = computeVrisk({ addr: AA, idx, audited: new Set([AA]), links: [{ addr: SEEDS[0], taint: 1, hop: 1 }] });
    expect(r.quarantined).toBe(false);
    expect(r.taint).toBe(0);
  });
  it("asymmetric multiplicative veto: quarantine zeroes, clean passes", () => {
    expect(multiplicativeVeto(50, true)).toBe(0);
    expect(multiplicativeVeto(50, false)).toBe(50);
    expect(THETA_Q).toBe(0.5);
  });
});
import { describe, expect, it } from "vitest";
import {
  V52_DUST_USDC,
  V52_ECONOMIC_SCORE,
  V52_GUEST_CAP_USDC,
  V52_HODGE_MIN_CYCLE_K,
  V52_NEW_GUEST_FLOOR_USDC,
  d1EconomicScore,
  d1ScoreOverBalance,
  d2GuestIsRegistered,
  d2GuestStandingKey,
  d2GuestValueUsdc,
  d3CancelHodgeCycles,
  d3OneHopSlice,
  d3StandingSlice,
  type V52StandingEdge,
} from "../standingLedger";

describe("POT_AND_POC_V5_2 D1: economicScore balance orthogonality", () => {
  it("score is the constant 50.0 for any balance", () => {
    for (const balance of [0, 0.5, 1, 250, 1e6, -100, Number.NaN]) {
      expect(d1EconomicScore(balance)).toBe(50.0);
    }
    expect(V52_ECONOMIC_SCORE).toBe(50.0);
  });

  it("d(Score)/d(Balance) == 0 at every sampled balance", () => {
    for (const balance of [0, 1, 250, 1e9]) {
      expect(d1ScoreOverBalance(balance, 1e-6)).toBe(0);
      expect(d1ScoreOverBalance(balance, 1)).toBe(0);
      expect(d1ScoreOverBalance(balance, 1e6)).toBe(0);
    }
  });
});

describe("POT_AND_POC_V5_2 D2: nullifier-keyed guest concavity", () => {
  const claims = [0, V52_DUST_USDC, 0.01, 1, 10, 100, 250, 1000, 1e6, Number.NaN, -5];

  it("V_guest never exceeds the 250 USDC cap", () => {
    for (const claim of claims) {
      expect(d2GuestValueUsdc("nullifier-cap", claim)).toBeLessThanOrEqual(V52_GUEST_CAP_USDC);
    }
    expect(V52_GUEST_CAP_USDC).toBe(250.0);
  });

  it("strict new floor stands above the $0.000001 dust threshold", () => {
    expect(V52_NEW_GUEST_FLOOR_USDC).toBeGreaterThan(V52_DUST_USDC);
    for (const claim of claims) {
      const v = d2GuestValueUsdc("nullifier-floor", claim);
      expect(v).toBeGreaterThanOrEqual(V52_NEW_GUEST_FLOOR_USDC);
      expect(v).toBeGreaterThan(V52_DUST_USDC);
    }
    // dust-scale claim yields the strict new floor, never dust-proportional value
    expect(d2GuestValueUsdc("nullifier-dust", V52_DUST_USDC)).toBeCloseTo(
      V52_NEW_GUEST_FLOOR_USDC +
        (V52_GUEST_CAP_USDC - V52_NEW_GUEST_FLOOR_USDC) *
          Math.sqrt(V52_DUST_USDC / (V52_DUST_USDC + 100)),
      10,
    );
    expect(d2GuestValueUsdc("nullifier-zero", 0)).toBe(V52_NEW_GUEST_FLOOR_USDC);
  });

  it("guest value is concave in the claimed amount", () => {
    const xs = [0, 1, 25, 100, 250, 500, 1000];
    for (const x of xs) {
      for (const y of xs) {
        for (const lambda of [0.2, 0.5, 0.8]) {
          const mix = lambda * x + (1 - lambda) * y;
          const lhs = d2GuestValueUsdc("nullifier-concavity", mix);
          const rhs =
            lambda * d2GuestValueUsdc("nullifier-concavity", x) +
            (1 - lambda) * d2GuestValueUsdc("nullifier-concavity", y);
          expect(lhs).toBeGreaterThanOrEqual(rhs - 1e-9);
        }
      }
    }
  });

  it("guest value is monotone increasing in the claimed amount", () => {
    expect(d2GuestValueUsdc("nullifier-mono", 200)).toBeGreaterThan(
      d2GuestValueUsdc("nullifier-mono", 100),
    );
  });

  it("nullifier keying is deterministic and idempotent (no value stacking)", () => {
    const key = d2GuestStandingKey("nullifier-idem");
    expect(d2GuestStandingKey("nullifier-idem")).toBe(key);
    expect(d2GuestIsRegistered("nullifier-idem")).toBe(true);
    const v1 = d2GuestValueUsdc("nullifier-idem", 120);
    const v2 = d2GuestValueUsdc("nullifier-idem", 120);
    expect(v2).toBe(v1);
    // distinct nullifiers with the same claim share the concave value
    expect(d2GuestValueUsdc("nullifier-other", 120)).toBe(v1);
    expect(() => d2GuestStandingKey("")).toThrow();
    expect(() => d2GuestStandingKey("   ")).toThrow();
  });
});

describe("POT_AND_POC_V5_2 D3: 2-hop 4-epoch Hodge k >= 3 cycle cancel before 1-hop slicing", () => {
  const e = (from: string, to: string, epoch: number): V52StandingEdge => ({ from, to, epoch });

  it("cancels a 3-cycle spanning three epochs (k >= 3)", () => {
    const edges = [e("A", "B", 0), e("B", "C", 1), e("C", "A", 2)];
    expect(d3CancelHodgeCycles(edges)).toHaveLength(0);
    expect(d3StandingSlice(edges)).toHaveLength(0);
  });

  it("cancels a 4-cycle spanning all four epochs", () => {
    const edges = [e("A", "B", 0), e("B", "C", 1), e("C", "D", 2), e("D", "A", 3)];
    expect(d3CancelHodgeCycles(edges)).toHaveLength(0);
    expect(d3StandingSlice(edges)).toHaveLength(0);
  });

  it("cancels a same-epoch 3-cycle", () => {
    const edges = [e("A", "B", 0), e("B", "C", 0), e("C", "A", 0)];
    expect(d3CancelHodgeCycles(edges)).toHaveLength(0);
  });

  it("leaves k = 2 reciprocal pairs to the 1-hop slicing stage", () => {
    const edges = [e("A", "B", 0), e("B", "A", 1)];
    // Hodge threshold is k >= 3: a 2-loop survives cancel...
    expect(d3CancelHodgeCycles(edges)).toHaveLength(2);
    expect(V52_HODGE_MIN_CYCLE_K).toBe(3);
    // ...and 1-hop slicing removes the 2-hop artifact
    expect(d3OneHopSlice(edges)).toHaveLength(0);
    expect(d3StandingSlice(edges)).toHaveLength(0);
  });

  it("retains true single-hop transfers through the full pipeline", () => {
    const edges = [e("A", "B", 0), e("B", "C", 1), e("C", "D", 2)];
    expect(d3CancelHodgeCycles(edges)).toHaveLength(3);
    expect(d3StandingSlice(edges)).toHaveLength(3);
  });

  it("ignores out-of-window epochs and self-loops", () => {
    const edges = [e("A", "B", 4), e("A", "B", -1), e("X", "X", 0), e("P", "Q", 3)];
    expect(d3CancelHodgeCycles(edges)).toHaveLength(1);
    expect(d3StandingSlice(edges)).toEqual([e("P", "Q", 3)]);
  });

  it("runs cycle cancel before 1-hop slicing (pipeline order)", () => {
    const edges = [e("A", "B", 0), e("B", "C", 1), e("C", "A", 2), e("D", "E", 3)];
    const cancelledFirst = d3OneHopSlice(d3CancelHodgeCycles(edges));
    expect(d3StandingSlice(edges)).toEqual(cancelledFirst);
    expect(d3StandingSlice(edges)).toEqual([e("D", "E", 3)]);
  });
});
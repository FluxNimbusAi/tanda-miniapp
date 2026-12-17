// @vitest-environment node
// CSO-P0-03 (card t_9d121251) golden coverage: $10 qualifying floor, true 7d
// UTC epoch bucketing, 4-epoch directed cycle cancellation and PoH-weighted
// Renyi-Hill N_eff,2 must keep $0.20 dust and $160 5-wallet wash rings out of
// B3 ($1,500).
import { describe, expect, it } from "vitest";
import {
  evaluateWashGuard,
  normalizeEpochSeconds,
  epochBucket,
  SEVEN_DAY_EPOCH_SECONDS,
  type WashSettlement,
} from "@/lib/server/standingWashGuard";
import { deriveHbsProfile } from "@/lib/hbsBand";

const T = "0x" + "a".repeat(40);
const peer = (n: number) => "0x" + String(n).repeat(40);
const EPOCH0 = 1_700_000_400; // a known 7d-epoch boundary reference

function s(
  billId: string,
  payer: string,
  payee: string,
  amountUsdc: number,
  settledAt: number | null,
): WashSettlement {
  return { billId, payer, payee, amountUsdc, settledAt };
}

describe("CSO-P0-03 standingWashGuard", () => {
  it("normalizeEpochSeconds handles ISO strings, epoch seconds and epoch ms", () => {
    expect(normalizeEpochSeconds("2023-11-14T22:13:20Z")).toBe(1_700_000_000);
    expect(normalizeEpochSeconds(1_700_000_000)).toBe(1_700_000_000);
    expect(normalizeEpochSeconds(1_700_000_000_000)).toBe(1_700_000_000);
    expect(normalizeEpochSeconds(null)).toBeNull();
    expect(normalizeEpochSeconds("not-a-date")).toBeNull();
    expect(epochBucket(1_700_000_000)).toBe(Math.floor(1_700_000_000 / SEVEN_DAY_EPOCH_SECONDS));
  });

  it("$10 floor: sub-$10 settlements earn only capped fractional credit", () => {
    // 12 dust settlements of $0.20 with ONE counterparty inside one epoch.
    const dust: WashSettlement[] = Array.from({ length: 12 }, (_, i) =>
      s(`bill-dust-${i}`, T, peer(2), 0.2, EPOCH0 + i * 60),
    );
    const g = evaluateWashGuard(T, dust);
    // cap = 2 fractional credits per pair per epoch -> 2 * 0.5 = 1 bill unit -> floor 1
    expect(g.fractionalCredits).toBe(2);
    expect(g.qualifyingSettledBills).toBe(1);
    expect(g.netVolumeUsdc).toBe(0);
    expect(g.effectiveCounterparties).toBe(0);

    // $10.00 exactly qualifies; $9.99 does not.
    const edge = evaluateWashGuard(T, [
      s("bill-full", T, peer(2), 10, EPOCH0),
      s("bill-dust", T, peer(3), 9.99, EPOCH0),
    ]);
    expect(edge.qualifyingSettledBills).toBe(1); // full only; the $9.99 dust adds 0.5 -> floor(1.5) = 1
    expect(edge.fractionalCredits).toBe(1);
  });

  it("true 7d UTC epoch bucketing: 10 rapid wash splits collapse to 1 clean epoch", () => {
    // 10 full settlements, 3 counterparties, all inside ONE 7d epoch.
    const rapid: WashSettlement[] = Array.from({ length: 10 }, (_, i) =>
      s(`bill-rapid-${i}`, T, peer((i % 3) + 2), 25, EPOCH0 + i * 3600),
    );
    const g = evaluateWashGuard(T, rapid);
    expect(g.cleanEpochs).toBe(1); // legacy Math.max(2, 10) would have said 10
    expect(g.qualifyingSettledBills).toBe(10);

    // Same volume spread across 5 distinct 7d epochs -> 5 clean epochs.
    const spread: WashSettlement[] = Array.from({ length: 10 }, (_, i) =>
      s(`bill-spread-${i}`, T, peer((i % 4) + 2), 25, EPOCH0 + Math.floor(i / 2) * SEVEN_DAY_EPOCH_SECONDS),
    );
    const gs = evaluateWashGuard(T, spread);
    expect(gs.cleanEpochs).toBe(5);
  });

  it("$160 5-wallet directed wash ring is fully cancelled and cannot promote to B3", () => {
    // Ring: T -> A -> B -> C -> D -> T, $16 legs (10 legs = $160), legs landing
    // across 4 consecutive 7d epochs (span 3 <= 4-epoch cancellation window).
    const ring: WashSettlement[] = [];
    const nodes = [T, peer(2), peer(3), peer(4), peer(5)];
    for (let i = 0; i < 10; i += 1) {
      const from = nodes[i % 5];
      const to = nodes[(i + 1) % 5];
      ring.push(s(`bill-ring-${i}`, from, to, 16, EPOCH0 + Math.floor(i / 3) * SEVEN_DAY_EPOCH_SECONDS));
    }
    const g = evaluateWashGuard(T, ring);
    expect(g.cycleCancelledUsdc).toBe(160);
    expect(g.netVolumeUsdc).toBe(0);
    expect(g.effectiveCounterparties).toBe(0);
    expect(g.qualifyingSettledBills).toBe(0);
    expect(g.cleanEpochs).toBe(0);

    // Guarded inputs land the subject at B1 — B3 ($1,500) is unreachable.
    const derived = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: g.qualifyingSettledBills,
      cleanEpochs: g.cleanEpochs,
      distinctCounterparties: Math.floor(g.effectiveCounterparties),
      earnedStandingUsdc: Math.round(g.netVolumeUsdc),
      victimSelfRescueRefunds: 0,
    });
    expect(derived.band.id).toBe("B1");

    // Contrast: the SAME shape without cancellation (raw counts, legacy epoch
    // collapse, $2,000 standing) would behaviorally reach B3 — proving the
    // guard is what blocks promotion, not the band math.
    const raw = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: 10,
      cleanEpochs: 4,
      distinctCounterparties: 4,
      earnedStandingUsdc: 2000,
      victimSelfRescueRefunds: 0,
    });
    expect(raw.band.id).toBe("B3");
  });

  it("out-and-back 2-cycle nets to zero even across rotated epochs", () => {
    const g = evaluateWashGuard(T, [
      s("bill-out", T, peer(2), 50, EPOCH0),
      s("bill-back", peer(2), T, 50, EPOCH0 + SEVEN_DAY_EPOCH_SECONDS),
    ]);
    expect(g.cycleCancelledUsdc).toBe(50);
    expect(g.netVolumeUsdc).toBe(0);
    expect(g.effectiveCounterparties).toBe(0);
  });

  it("PoH-weighted Renyi-Hill N_eff,2 weights peers by surviving net volume", () => {
    // Four equal $100 peers -> N_eff,2 = 4^2 * 100^2 / (4 * 100^2) = 4.
    const equal = evaluateWashGuard(T, [
      s("b1", T, peer(2), 100, EPOCH0),
      s("b2", T, peer(3), 100, EPOCH0 + SEVEN_DAY_EPOCH_SECONDS),
      s("b3", T, peer(4), 100, EPOCH0 + 2 * SEVEN_DAY_EPOCH_SECONDS),
      s("b4", T, peer(5), 100, EPOCH0 + 3 * SEVEN_DAY_EPOCH_SECONDS),
    ]);
    expect(equal.effectiveCounterparties).toBeCloseTo(4, 6);
    expect(equal.cleanEpochs).toBe(4);

    // One dominant peer + three dust-weight peers -> N_eff,2 collapses toward 1.
    const skewed = evaluateWashGuard(T, [
      s("b1", T, peer(2), 397, EPOCH0),
      s("b2", T, peer(3), 1, EPOCH0),
      s("b3", T, peer(4), 1, EPOCH0),
      s("b4", T, peer(5), 1, EPOCH0),
    ]);
    expect(skewed.effectiveCounterparties).toBeLessThan(1.05);
    expect(Math.floor(skewed.effectiveCounterparties)).toBe(1);
  });
});
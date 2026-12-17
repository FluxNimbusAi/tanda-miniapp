// @vitest-environment node
/**
 * Wave V-LUXE Live Production Lock & TandaHBS v1.0 Burst/Respawn Red-Team Suite.
 * Swarm-Card: t_9d121282 (guru mail gm_20261217_harley_2108, order_sha 07af833d0301).
 * cso_security + gpo_hbs_trust Stream 3.
 *
 * Offline red-team invariants for TandaHBS v1.0 (pure engine only — no network,
 * no wallets, no writes):
 *
 *  R1  Sleeper-burst simulation cannot exceed the B1 guest/human ceiling on
 *      stale or degraded upstream snapshots; quarantine and degraded-upstream
 *      are distinct states (quarantined != degraded).
 *  R2  Burn-and-respawn identity reset cannot carry old standing above the
 *      50/100 B1 cold-start baseline without fresh verified settlements.
 *  R3  The 72h exit rescue path (A4 attribution-first griefing immunity) stays
 *      unconditionally reachable regardless of standing state.
 *
 * Engine surface: src/lib/hbsBand.ts (bands/PSTI/A4), src/lib/wtsRisk.ts
 * (V_risk hysteresis). Route-level quarantine/degraded separation is asserted
 * as a read-only source invariant on src/app/api/hbs-standing/route.ts (same
 * pattern as scripts/gate_cso_sp0_redteam.cjs).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  COLD_START_GUEST_CAP_USDC,
  COLD_START_HUMAN_CAP_USDC,
  GUEST_BISTANDER_CEILING_USDC,
  HBS_BANDS,
  assessBillComfort,
  checkPsti,
  deriveHbsProfile,
  evaluateA4VictimRefundPenalty,
  getBandSpec,
} from "../hbsBand";
import {
  HYST_MARGIN,
  SOFT_TAINT_GRADE,
  T_CLEAN_EXIT,
  THETA_Q,
  buildVetoIndex,
  computeVrisk,
  hystStep,
  multiplicativeVeto,
} from "../wtsRisk";

const EMPTY_VETO = buildVetoIndex([]);
const CLEAN_ADDR = "0x1111111111111111111111111111111111111111";

/** B4-level behavioral burst counters (25 settled bills / 8 epochs / 8 peers). */
const SLEEPER_BURST_HISTORY = {
  settledBills: 25,
  cleanEpochs: 8,
  distinctCounterparties: 8,
} as const;

describe("R1: sleeper-burst ceiling on stale/degraded snapshots (quarantined != degraded)", () => {
  it("R1.1 guest sleeper burst cannot lift past the B1 guest ceiling without earned standing", () => {
    const profile = deriveHbsProfile({
      actorClass: "guest_bistander",
      ...SLEEPER_BURST_HISTORY,
      earnedStandingUsdc: 0,
    });
    expect(profile.band.id).toBe("B1");
    expect(profile.effectiveCapUsdc).toBe(getBandSpec("B1").guestCapUsdc);
    expect(profile.effectiveCapUsdc).toBeLessThanOrEqual(COLD_START_GUEST_CAP_USDC);
    expect(profile.effectiveCapUsdc).toBeLessThanOrEqual(GUEST_BISTANDER_CEILING_USDC);
    // The burst satisfied the behavioral gate but PSTI clamped it back to B1.
    expect(profile.pstiClamped).toBe(true);
    expect(profile.psti.isColdStart).toBe(true);
  });

  it("R1.2 unverified-human sleeper burst cannot lift past the B1 human ceiling without earned standing", () => {
    const profile = deriveHbsProfile({
      actorClass: "verified_human",
      ...SLEEPER_BURST_HISTORY,
      earnedStandingUsdc: 0,
    });
    expect(profile.band.id).toBe("B1");
    expect(profile.effectiveCapUsdc).toBe(COLD_START_HUMAN_CAP_USDC);
    expect(profile.pstiClamped).toBe(true);
  });

  it("R1.3 degraded upstream (non-finite standing/counters) floors to the B1 cold-start ceilings", () => {
    const guest = deriveHbsProfile({
      actorClass: "guest_bistander",
      settledBills: NaN,
      cleanEpochs: Infinity,
      distinctCounterparties: -7,
      earnedStandingUsdc: NaN,
    });
    expect(guest.band.id).toBe("B1");
    expect(guest.effectiveCapUsdc).toBeLessThanOrEqual(COLD_START_GUEST_CAP_USDC);

    const human = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: NaN,
      cleanEpochs: Infinity,
      distinctCounterparties: -7,
      earnedStandingUsdc: NaN,
    });
    expect(human.band.id).toBe("B1");
    expect(human.effectiveCapUsdc).toBeLessThanOrEqual(COLD_START_HUMAN_CAP_USDC);
    // Non-finite standing is sanitized to 0, never trusted as earned standing.
    expect(human.psti.earnedStandingUsdc).toBe(0);
  });

  it("R1.4 quarantined != degraded: a data-less (degraded) read never quarantines, and never releases quarantine", () => {
    // Degraded upstream = no taint evidence + no veto hit => NOT quarantined.
    const degraded = computeVrisk({
      addr: CLEAN_ADDR,
      idx: EMPTY_VETO,
      audited: new Set<string>(),
      links: [],
    });
    expect(degraded.quarantined).toBe(false);
    expect(degraded.grade).toBe("clean");

    // Real soft taint >= SOFT_TAINT_GRADE does quarantine.
    const tainted = computeVrisk({
      addr: CLEAN_ADDR,
      idx: EMPTY_VETO,
      audited: new Set<string>(),
      links: [{ addr: CLEAN_ADDR, taint: SOFT_TAINT_GRADE + 0.05, hop: 1 }],
    });
    expect(tainted.quarantined).toBe(true);
    expect(tainted.grade).toBe("soft");

    // A degraded read (V_risk 0 from missing data) does NOT build a clean streak:
    // quarantine only exits after T_CLEAN_EXIT consecutive epochs >= entry+margin.
    const stayed = hystStep("quarantined", 0, 0);
    expect(stayed.state).toBe("quarantined");
    expect(stayed.cleanStreak).toBe(0);
    const fresh = hystStep("quarantined", THETA_Q + HYST_MARGIN, T_CLEAN_EXIT - 1);
    expect(fresh.state).toBe("clean");

    // Quarantine zeroes the score multiplicatively; degraded never does.
    expect(multiplicativeVeto(50, true)).toBe(0);
    expect(multiplicativeVeto(50, false)).toBe(50);
  });

  it("R1.5 source invariant: /api/hbs-standing keeps quarantine and degraded-upstream on separate tracks", () => {
    const route = readFileSync(
      path.resolve(process.cwd(), "src/app/api/hbs-standing/route.ts"),
      "utf8",
    ).replace(/\r\n/g, "\n");
    // Quarantine (address-list + sticky verified-lane) clamps to B1 ...
    expect(route).toMatch(/isQuarantinedAddress\(lower\)\s*\|\|\s*stickyQuarantined/);
    expect(route).toMatch(/clampBandToB1\s*=\s*founderExcluded\s*\|\|\s*quarantinedTarget/);
    // ... while degraded upstream is tracked as its own honest-staleness list.
    expect(route).toContain("degradedUpstream");
    expect(route).toMatch(/degraded:\s*!sourceOk\s*&&\s*!rpc\.ok/);
    // Degraded alone must never feed the B1 clamp: the clamp expression only
    // names founderExcluded/quarantinedTarget (no "degraded" token inside it).
    const clampLine = route.split("\n").find((l) => /clampBandToB1\s*=/.test(l)) ?? "";
    expect(clampLine).not.toMatch(/degraded/i);
  });
});

describe("R2: burn-and-respawn identity reset cannot carry old standing above 50/100 B1", () => {
  it("R2.1 a respawned identity replaying old standing stays at the B1 cold-start ceilings", () => {
    const human = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: 0,
      cleanEpochs: 0,
      distinctCounterparties: 0,
      earnedStandingUsdc: 99_999, // old standing replayed onto a burned identity
    });
    expect(human.band.id).toBe("B1");
    expect(human.effectiveCapUsdc).toBe(COLD_START_HUMAN_CAP_USDC);
    expect(human.psti.isColdStart).toBe(true);
    // Old standing is recorded but never lifts the cap without fresh settlements.
    expect(human.psti.earnedStandingUsdc).toBe(99_999);

    const guest = deriveHbsProfile({
      actorClass: "guest_bistander",
      settledBills: 0,
      cleanEpochs: 0,
      distinctCounterparties: 0,
      earnedStandingUsdc: 99_999,
    });
    expect(guest.band.id).toBe("B1");
    expect(guest.effectiveCapUsdc).toBeLessThanOrEqual(COLD_START_GUEST_CAP_USDC);
  });

  it("R2.2 the 50/100 cold-start baseline pins B1: human $50 / guest $25, band order 1", () => {
    expect(COLD_START_HUMAN_CAP_USDC).toBe(50);
    expect(COLD_START_GUEST_CAP_USDC).toBe(25);
    expect(getBandSpec("B1").humanCapUsdc).toBe(50);
    expect(getBandSpec("B1").guestCapUsdc).toBe(25);
    expect(getBandSpec("B1").order).toBe(1);
    expect(HBS_BANDS[0].id).toBe("B1");
  });

  it("R2.3 above B1 only fresh verified settlements + earned standing unlock (PSTI strict)", () => {
    // Old standing alone never satisfies PSTI: cap must sit strictly below it.
    expect(checkPsti("B2", 250, 250).satisfied).toBe(false);
    expect(checkPsti("B2", 250, 251).satisfied).toBe(true);

    // Same burst history, zero fresh earned standing => clamped to B1.
    const noStanding = deriveHbsProfile({
      actorClass: "verified_human",
      ...SLEEPER_BURST_HISTORY,
      earnedStandingUsdc: 0,
    });
    expect(noStanding.band.id).toBe("B1");
    expect(noStanding.pstiClamped).toBe(true);

    // Fresh verified settlements (3 bills / 2 epochs / 2 peers) + earned
    // standing strictly above the B2 reference cap => the only path to B2.
    const fresh = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: 3,
      cleanEpochs: 2,
      distinctCounterparties: 2,
      earnedStandingUsdc: 251,
    });
    expect(fresh.band.id).toBe("B2");
    expect(fresh.effectiveCapUsdc).toBe(250);
    expect(fresh.psti.isColdStart).toBe(false);
  });

  it("R2.4 initiated defaults erode respawn standing; victim rescues never do", () => {
    const eroded = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: 3,
      cleanEpochs: 2,
      distinctCounterparties: 2,
      earnedStandingUsdc: 600,
      initiatedDefaults: 1, // 600 - 1*500 = 100 -> below B2 reference cap 250
    });
    expect(eroded.psti.earnedStandingUsdc).toBe(100);
    expect(eroded.band.id).toBe("B1");

    const rescued = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: 3,
      cleanEpochs: 2,
      distinctCounterparties: 2,
      earnedStandingUsdc: 600,
      victimSelfRescueRefunds: 5,
    });
    expect(rescued.a4.standingPenaltyUsdc).toBe(0);
    expect(rescued.psti.earnedStandingUsdc).toBe(600);
  });
});

describe("R3: 72h exit rescue path is unconditionally reachable at any standing state", () => {
  it("R3.1 A4 victim-refund penalty is zero for every input, including hostile/degenerate values", () => {
    for (const n of [0, 1, 3, 72, 1000, 2.7, -3, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
      const res = evaluateA4VictimRefundPenalty(n);
      expect(res.standingPenaltyUsdc).toBe(0);
      expect(res.epochPenalty).toBe(0);
      expect(res.a4ZeroPenalty).toBe(true);
      expect(res.victimRefundCount).toBeGreaterThanOrEqual(0);
    }
  });

  it("R3.2 rescues never erode standing or caps at B1 cold-start or B5 full faith", () => {
    const cold = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: 0,
      cleanEpochs: 0,
      distinctCounterparties: 0,
      earnedStandingUsdc: 0,
      victimSelfRescueRefunds: 3,
    });
    expect(cold.band.id).toBe("B1");
    expect(cold.effectiveCapUsdc).toBe(COLD_START_HUMAN_CAP_USDC);
    expect(cold.a4.a4ZeroPenalty).toBe(true);

    const fullFaith = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: 65,
      cleanEpochs: 18,
      distinctCounterparties: 16,
      earnedStandingUsdc: 20_000,
      victimSelfRescueRefunds: 3,
    });
    expect(fullFaith.band.id).toBe("B5");
    expect(fullFaith.effectiveCapUsdc).toBe(15_000);
    expect(fullFaith.a4.a4ZeroPenalty).toBe(true);
    expect(fullFaith.psti.earnedStandingUsdc).toBe(20_000);
  });

  it("R3.3 the 72h exit stays intact in within-cap comfort copy at every band; over-cap never widens it", () => {
    const b1 = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: 0,
      cleanEpochs: 0,
      distinctCounterparties: 0,
      earnedStandingUsdc: 0,
    });
    const b5 = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: 65,
      cleanEpochs: 18,
      distinctCounterparties: 16,
      earnedStandingUsdc: 20_000,
    });
    expect(assessBillComfort(b1, 25).withinCap).toBe(true);
    expect(assessBillComfort(b1, 25).summary).toContain("72h exit intact");
    expect(assessBillComfort(b5, 15_000).withinCap).toBe(true);
    expect(assessBillComfort(b5, 15_000).summary).toContain("72h exit intact");

    // Over-cap guidance splits the bill; the rescue path is not a cap widening.
    const over = assessBillComfort(b1, 51);
    expect(over.withinCap).toBe(false);
    expect(over.capUsdc).toBe(COLD_START_HUMAN_CAP_USDC);
  });
});

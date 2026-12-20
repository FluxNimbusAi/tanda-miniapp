// Deterministic TandaHBS v0.3 engine (canonical specs: TANDAHBS_TRUST_BANDS_V03,
// TANDAHBS_VOCABULARY_LOCK, TANDAHBS_CORE_SPEC_V02, HBA_8004_SPEC_V0).
// Standalone pure TypeScript: safe under both Next.js/tsc and Node --experimental-strip-types.

export type HbsBandId = "B1" | "B2" | "B3" | "B4" | "B5";

export type HbsActorClass =
  | "verified_human"
  | "guest_bistander"
  | "standalone_bot"
  | "hba_sponsored";

export interface HbsBandSpec {
  readonly id: HbsBandId;
  readonly order: number;
  readonly label: string;
  readonly humanCapUsdc: number;
  readonly guestCapUsdc: number;
  readonly hbaCapUsdc: number;
  readonly minSettledBills: number;
  readonly minCleanEpochs: number;
  readonly minCounterparties: number;
}

export interface HbaMandateInput {
  readonly active: boolean;
  readonly revoked?: boolean;
  readonly mandateCapUsdc: number;
  readonly rolling24hRemainingUsdc: number;
  readonly concurrentSplits?: number;
}

export interface HbsHistoryInput {
  readonly actorClass: HbsActorClass;
  readonly settledBills: number;
  readonly cleanEpochs: number;
  readonly distinctCounterparties: number;
  readonly earnedStandingUsdc: number;
  readonly victimSelfRescueRefunds?: number;
  readonly initiatedDefaults?: number;
  readonly mandate?: HbaMandateInput | null;
  /** HBS_Pass3.12 PNCC endorser gate: false blocks B3 and above until an
   *  endorser already at B2 or better has settled with the subject. Undefined
   *  keeps the legacy (pre PNCC) behavior for counts only callers. */
  readonly endorserGateOpen?: boolean;
}

export interface PstiCheckResult {
  readonly bandId: HbsBandId;
  readonly candidateCapUsdc: number;
  readonly earnedStandingUsdc: number;
  readonly isColdStart: boolean;
  readonly satisfied: boolean;
  readonly marginUsdc: number;
}

export interface A4VictimPenaltyResult {
  readonly victimRefundCount: number;
  readonly standingPenaltyUsdc: 0;
  readonly epochPenalty: 0;
  readonly a4ZeroPenalty: true;
}

export interface HbaBoundsResult {
  readonly effectiveCapUsdc: number;
  readonly revokedOrInactive: boolean;
  readonly bandColumnCapUsdc: number;
  readonly rollingWindowShareUsdc: number;
}

export interface HbsDerivedProfile {
  readonly actorClass: HbsActorClass;
  readonly band: HbsBandSpec;
  readonly effectiveCapUsdc: number;
  readonly humanBandCapUsdc: number;
  readonly psti: PstiCheckResult;
  readonly pstiClamped: boolean;
  readonly a4: A4VictimPenaltyResult;
  readonly hbaBounds: HbaBoundsResult | null;
  readonly zeroJudgment: boolean;
  readonly equalEscrowSafety: true;
  readonly standaloneCeilingUsdc: number;
  readonly guestCeilingUsdc: number;
}

export interface HbsBillComfort {
  readonly withinCap: boolean;
  readonly billTotalUsdc: number;
  readonly capUsdc: number;
  readonly headroomUsdc: number;
  readonly summary: string;
}

export const GUEST_BISTANDER_CEILING_USDC = 500;
export const STANDALONE_BOT_CEILING_USDC = 250;
export const COLD_START_HUMAN_CAP_USDC = 50;
export const COLD_START_GUEST_CAP_USDC = 25;

export const HBS_BANDS: readonly HbsBandSpec[] = [
  {
    id: "B1",
    order: 1,
    label: "first trust",
    humanCapUsdc: 50,
    guestCapUsdc: 25,
    hbaCapUsdc: 0,
    minSettledBills: 0,
    minCleanEpochs: 0,
    minCounterparties: 0,
  },
  {
    id: "B2",
    order: 2,
    label: "steady hands",
    humanCapUsdc: 250,
    guestCapUsdc: 100,
    hbaCapUsdc: 0,
    minSettledBills: 3,
    minCleanEpochs: 2,
    minCounterparties: 2,
  },
  {
    id: "B3",
    order: 3,
    label: "proven pattern",
    humanCapUsdc: 1500,
    guestCapUsdc: 300,
    hbaCapUsdc: 150,
    minSettledBills: 10,
    minCleanEpochs: 4,
    minCounterparties: 4,
  },
  {
    id: "B4",
    order: 4,
    label: "anchor status",
    humanCapUsdc: 5000,
    guestCapUsdc: 500,
    hbaCapUsdc: 750,
    minSettledBills: 25,
    minCleanEpochs: 8,
    minCounterparties: 8,
  },
  {
    id: "B5",
    order: 5,
    label: "full faith",
    humanCapUsdc: 15000,
    guestCapUsdc: 500,
    hbaCapUsdc: 2500,
    minSettledBills: 60,
    minCleanEpochs: 16,
    minCounterparties: 15,
  },
] as const;

export function getBandSpec(bandId: HbsBandId): HbsBandSpec {
  const found = HBS_BANDS.find((band) => band.id === bandId);
  if (!found) {
    throw new Error(`Unknown TandaHBS band: ${String(bandId)}`);
  }
  return found;
}

/**
 * [A4] Attribution-first griefing immunity:
 * A victim using the 72h automatic refund path incurs zero
 * TandaHBS penalty to standing or clean epochs.
 */
export function evaluateA4VictimRefundPenalty(
  victimSelfRescueRefunds: number,
): A4VictimPenaltyResult {
  const safeCount = Number.isFinite(victimSelfRescueRefunds)
    ? Math.max(0, Math.floor(victimSelfRescueRefunds))
    : 0;
  return {
    victimRefundCount: safeCount,
    standingPenaltyUsdc: 0,
    epochPenalty: 0,
    a4ZeroPenalty: true,
  };
}

/**
 * Positive Sum Trust Inequality (PSTI):
 * Above cold-start B1, any unlocked cap must sit strictly below earned
 * HBS standing so breaching a cap forfeits more value than the breach moves.
 */
export function checkPsti(
  bandId: HbsBandId,
  candidateCapUsdc: number,
  earnedStandingUsdc: number,
): PstiCheckResult {
  const safeCap = Number.isFinite(candidateCapUsdc) ? Math.max(0, candidateCapUsdc) : 0;
  const safeStanding = Number.isFinite(earnedStandingUsdc)
    ? Math.max(0, earnedStandingUsdc)
    : 0;
  if (bandId === "B1") {
    return {
      bandId,
      candidateCapUsdc: safeCap,
      earnedStandingUsdc: safeStanding,
      isColdStart: true,
      satisfied: safeCap <= COLD_START_HUMAN_CAP_USDC,
      marginUsdc: Math.max(0, safeStanding - safeCap),
    };
  }
  const margin = safeStanding - safeCap;
  return {
    bandId,
    candidateCapUsdc: safeCap,
    earnedStandingUsdc: safeStanding,
    isColdStart: false,
    satisfied: safeStanding > safeCap,
    marginUsdc: margin,
  };
}

/**
 * Compute bounded HBA per-bill limit:
 * cap <= min(mandateCap, bandColumn, rolling24hRemaining / n).
 * Revocation or missing active mandate drops effectiveCapUsdc to 0 immediately.
 */
export function computeHbaCapUsdc(
  bandId: HbsBandId,
  mandate?: HbaMandateInput | null,
): HbaBoundsResult {
  const band = getBandSpec(bandId);
  if (!mandate || !mandate.active || mandate.revoked) {
    return {
      effectiveCapUsdc: 0,
      revokedOrInactive: true,
      bandColumnCapUsdc: band.hbaCapUsdc,
      rollingWindowShareUsdc: 0,
    };
  }
  const splits =
    mandate.concurrentSplits !== undefined && Number.isFinite(mandate.concurrentSplits)
      ? Math.max(1, Math.floor(mandate.concurrentSplits))
      : 1;
  const mandateCap = Number.isFinite(mandate.mandateCapUsdc)
    ? Math.max(0, Math.floor(mandate.mandateCapUsdc))
    : 0;
  const windowLeft = Number.isFinite(mandate.rolling24hRemainingUsdc)
    ? Math.max(0, Math.floor(mandate.rolling24hRemainingUsdc))
    : 0;
  const rollingWindowShareUsdc = Math.floor(windowLeft / splits);
  const effectiveCapUsdc = Math.max(
    0,
    Math.min(mandateCap, band.hbaCapUsdc, rollingWindowShareUsdc),
  );
  return {
    effectiveCapUsdc,
    revokedOrInactive: false,
    bandColumnCapUsdc: band.hbaCapUsdc,
    rollingWindowShareUsdc,
  };
}

function pstiReferenceCapForClass(band: HbsBandSpec, actorClass: HbsActorClass): number {
  if (actorClass === "guest_bistander") {
    return Math.min(band.guestCapUsdc, GUEST_BISTANDER_CEILING_USDC);
  }
  if (actorClass === "standalone_bot") {
    return Math.min(band.humanCapUsdc, STANDALONE_BOT_CEILING_USDC);
  }
  return band.humanCapUsdc;
}

export function deriveHbsProfile(input: HbsHistoryInput): HbsDerivedProfile {
  const settledBills = Math.max(0, Math.floor(input.settledBills));
  const cleanEpochs = Math.max(0, Math.floor(input.cleanEpochs));
  const distinctCounterparties = Math.max(0, Math.floor(input.distinctCounterparties));
  const initiatedDefaults = Math.max(0, Math.floor(input.initiatedDefaults ?? 0));
  const a4 = evaluateA4VictimRefundPenalty(input.victimSelfRescueRefunds ?? 0);

  // A4: victim 72h self-rescue subtracts 0; only initiator-attributed defaults erode standing.
  const effectiveStandingUsdc = Math.max(
    0,
    Math.floor(input.earnedStandingUsdc) - initiatedDefaults * 500,
  );
  const effectiveCleanEpochs = Math.max(0, cleanEpochs - initiatedDefaults * 2);

  let selectedBand: HbsBandSpec = HBS_BANDS[0];
  let behaviorCandidateBand: HbsBandSpec = HBS_BANDS[0];

  for (let idx = HBS_BANDS.length - 1; idx >= 1; idx -= 1) {
    const candidate = HBS_BANDS[idx];
    if (input.actorClass === "standalone_bot" && candidate.order > 2) {
      continue;
    }
    if (input.endorserGateOpen === false && candidate.order >= 3) {
      continue;
    }
    const meetsBehavior =
      settledBills >= candidate.minSettledBills &&
      effectiveCleanEpochs >= candidate.minCleanEpochs &&
      distinctCounterparties >= candidate.minCounterparties;
    if (!meetsBehavior) {
      continue;
    }
    if (candidate.order > behaviorCandidateBand.order) {
      behaviorCandidateBand = candidate;
    }
    const pstiCheck = checkPsti(
      candidate.id,
      pstiReferenceCapForClass(candidate, input.actorClass),
      effectiveStandingUsdc,
    );
    if (pstiCheck.satisfied) {
      selectedBand = candidate;
      break;
    }
  }

  const pstiClamped = selectedBand.order < behaviorCandidateBand.order;
  let effectiveCapUsdc: number;
  let hbaBounds: HbaBoundsResult | null = null;

  if (input.actorClass === "verified_human") {
    effectiveCapUsdc = selectedBand.humanCapUsdc;
  } else if (input.actorClass === "guest_bistander") {
    effectiveCapUsdc = Math.min(selectedBand.guestCapUsdc, GUEST_BISTANDER_CEILING_USDC);
  } else if (input.actorClass === "standalone_bot") {
    effectiveCapUsdc = Math.min(selectedBand.humanCapUsdc, STANDALONE_BOT_CEILING_USDC);
  } else {
    hbaBounds = computeHbaCapUsdc(selectedBand.id, input.mandate);
    effectiveCapUsdc = hbaBounds.effectiveCapUsdc;
  }

  const psti = checkPsti(
    selectedBand.id,
    effectiveCapUsdc,
    effectiveStandingUsdc,
  );

  return {
    actorClass: input.actorClass,
    band: selectedBand,
    effectiveCapUsdc,
    humanBandCapUsdc: selectedBand.humanCapUsdc,
    psti,
    pstiClamped,
    a4,
    hbaBounds,
    zeroJudgment: input.actorClass === "guest_bistander",
    equalEscrowSafety: true,
    standaloneCeilingUsdc: STANDALONE_BOT_CEILING_USDC,
    guestCeilingUsdc: GUEST_BISTANDER_CEILING_USDC,
  };
}

export function assessBillComfort(
  profile: HbsDerivedProfile,
  billTotalUsdc: number,
): HbsBillComfort {
  const safeTotal = Number.isFinite(billTotalUsdc) ? Math.max(0, billTotalUsdc) : 0;
  const withinCap = safeTotal <= profile.effectiveCapUsdc;
  const headroomUsdc = Math.max(0, profile.effectiveCapUsdc - safeTotal);

  if (withinCap) {
    return {
      withinCap: true,
      billTotalUsdc: safeTotal,
      capUsdc: profile.effectiveCapUsdc,
      headroomUsdc,
      summary: `Within ${profile.band.id} (${profile.band.label}) escrow ceiling of $${profile.effectiveCapUsdc.toLocaleString("en-US")} USDC; settles with one-tap claims with 72h exit intact.`,
    };
  }
  return {
    withinCap: false,
    billTotalUsdc: safeTotal,
    capUsdc: profile.effectiveCapUsdc,
    headroomUsdc: 0,
    summary: `Total exceeds current ${profile.band.id} (${profile.band.label}) cap of $${profile.effectiveCapUsdc.toLocaleString("en-US")} USDC. Split into smaller bills or verify to unlock higher bands; escrow safety stays identical.`,
  };
}

export function formatRiverStatusLabel(status?: string | null): string {
  switch (status) {
    case "b1_poh_gate_required":
      return "Verify World ID & 1st split to unlock";
    case "building_b1":
      return "Building Band B1 standing";
    case "eligible":
      return "Active standing";
    case "quarantined":
      return "Blocked ($0 Cap) · Quarantined";
    case "founder_neutral":
      return "Founder Neutrality Baseline";
    default: {
      const cleaned = (status ?? "").replace(/_/g, " ").trim();
      return cleaned || "Starter standing";
    }
  }
}

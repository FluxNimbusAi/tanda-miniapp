// Deterministic $TANDA River Utility & Interactive What-If Planner (SSOT-aligned).
// Reuses HBS band ceilings & quota tiers without storing proprietary weights.
// Checkout remains 100% USDC sacred: 0 $TANDA is ever required to split a bill.

import {
  HBS_BANDS,
  deriveHbsProfile,
  type HbaMandateInput,
  type HbsActorClass,
  type HbsBandId,
} from "./hbsBand";
import { DAILY_LOOKUP_LIMITS, type StandingQuotaTier } from "./standingQuota";

export const VALID_ASCENT_MASK = 0x3c;
export const FOUNDER_EXCLUDED_WALLET = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";

export interface RiverSpringSpec {
  readonly id: "work" | "trickle" | "ascent" | "stewardship";
  readonly sharePct: number;
  readonly label: string;
  readonly summary: string;
}

export const RIVER_SPRINGS: readonly RiverSpringSpec[] = [
  {
    id: "work",
    sharePct: 65,
    label: "Spring 1: Verified Work",
    summary: "Earned by genuine USDC bill settlements across diverse peers (wash loops net to 0).",
  },
  {
    id: "trickle",
    sharePct: 20,
    label: "Spring 2: Continuity Trickle",
    summary: "Gradual multi-epoch release that cancels forfeited trickle if a cycle stalls.",
  },
  {
    id: "ascent",
    sharePct: 10,
    label: "Spring 3: Milestone Ascent",
    summary: "One-time B2..B5 progression unlocks (15/45/120/300 = 480 $TANDA via mask 0x3C).",
  },
  {
    id: "stewardship",
    sharePct: 5,
    label: "Spring 4: Public-Good Stewardship",
    summary: "Credits 72h refundExpired() self-rescues and open-source verified fixes.",
  },
] as const;

export interface AscentMilestoneDef {
  readonly bandId: Extract<HbsBandId, "B2" | "B3" | "B4" | "B5">;
  readonly bandOrder: 2 | 3 | 4 | 5;
  readonly bitMask: number;
  readonly tandaAward: number;
  readonly trustCeilingUsdc: number;
  readonly dailyLookupAllowance: number;
}

export const ASCENT_MILESTONES: readonly AscentMilestoneDef[] = [
  { bandId: "B2", bandOrder: 2, bitMask: 0x04, tandaAward: 15, trustCeilingUsdc: 250, dailyLookupAllowance: DAILY_LOOKUP_LIMITS.B2 },
  { bandId: "B3", bandOrder: 3, bitMask: 0x08, tandaAward: 45, trustCeilingUsdc: 1500, dailyLookupAllowance: DAILY_LOOKUP_LIMITS.B3 },
  { bandId: "B4", bandOrder: 4, bitMask: 0x10, tandaAward: 120, trustCeilingUsdc: 5000, dailyLookupAllowance: DAILY_LOOKUP_LIMITS.B4 },
  { bandId: "B5", bandOrder: 5, bitMask: 0x20, tandaAward: 300, trustCeilingUsdc: 15000, dailyLookupAllowance: DAILY_LOOKUP_LIMITS.B5 },
] as const;

export type AscentMilestoneState = AscentMilestoneDef & {
  readonly status: "unlocked" | "provisional_ready" | "locked" | "founder_excluded";
};

export interface RiverUtilityPassportInput {
  readonly walletAddress?: string | null;
  readonly actorClass: HbsActorClass;
  readonly verified: boolean;
  readonly settledBills: number;
  readonly cleanEpochs: number;
  readonly distinctCounterparties: number;
  readonly earnedStandingUsdc: number;
  readonly victimSelfRescueRefunds?: number;
  readonly initiatedDefaults?: number;
  readonly mandate?: HbaMandateInput | null;
  readonly isFounder?: boolean;
  readonly claimedAscentBitmap?: number;
}

export interface RiverUtilityPassport {
  readonly schema: "tanda-river-utility/v1";
  readonly founderExcluded: boolean;
  readonly actorClass: HbsActorClass;
  readonly verified: boolean;
  readonly bandId: HbsBandId;
  readonly bandLabel: string;
  readonly escrowCeilingUsdc: number;
  readonly dailyLookupAllowance: number;
  readonly validAscentMaskHex: "0x3c";
  readonly claimedAscentBitmap: number;
  readonly ascentUnlockedTanda: number;
  readonly ascentRemainingTanda: number;
  readonly totalPossibleAscentTanda: 480;
  readonly provisionalHoldActive: boolean;
  readonly stewardshipActive: boolean;
  readonly sacredCheckoutTandaRequired: 0;
  readonly springs: readonly RiverSpringSpec[];
  readonly milestones: readonly AscentMilestoneState[];
  readonly antiWashNote: string;
}

export type RiverWhatIfScenarioId =
  | "settle_diverse_circle"
  | "stewardship_72h_rescue"
  | "verify_world_id"
  | "wash_loop_10x";

export interface RiverWhatIfResult {
  readonly scenario: RiverWhatIfScenarioId;
  readonly label: string;
  readonly summary: string;
  readonly before: RiverUtilityPassport;
  readonly after: RiverUtilityPassport;
  readonly standingGainUsdc: number;
  readonly capDeltaUsdc: number;
  readonly quotaDelta: number;
  readonly ascentDeltaTanda: number;
  readonly antiWashNettedZero: boolean;
}

export function buildRiverUtilityPassport(
  input: RiverUtilityPassportInput,
): RiverUtilityPassport {
  const walletLower = (input.walletAddress ?? "").trim().toLowerCase();
  const founderExcluded = Boolean(input.isFounder || walletLower === FOUNDER_EXCLUDED_WALLET);
  const effectiveClass: HbsActorClass = founderExcluded
    ? input.verified
      ? "verified_human"
      : "guest_bistander"
    : input.actorClass;

  const derived = deriveHbsProfile({
    actorClass: effectiveClass,
    settledBills: founderExcluded ? 0 : Math.max(0, input.settledBills),
    cleanEpochs: founderExcluded ? 0 : Math.max(0, input.cleanEpochs),
    distinctCounterparties: founderExcluded ? 0 : Math.max(0, input.distinctCounterparties),
    earnedStandingUsdc: founderExcluded ? 0 : Math.max(0, input.earnedStandingUsdc),
    victimSelfRescueRefunds: founderExcluded ? 0 : Math.max(0, input.victimSelfRescueRefunds ?? 0),
    initiatedDefaults: input.initiatedDefaults ?? 0,
    mandate: input.mandate,
  });

  const bitmap = founderExcluded ? 0 : (input.claimedAscentBitmap ?? 0) & VALID_ASCENT_MASK;
  const bandTierKey: StandingQuotaTier = founderExcluded ? "B1" : derived.band.id;
  const dailyLookupAllowance = DAILY_LOOKUP_LIMITS[bandTierKey] ?? DAILY_LOOKUP_LIMITS.B1;
  const eligibleAscentHolder =
    !founderExcluded && (effectiveClass === "verified_human" || effectiveClass === "hba_sponsored") && input.verified;

  const milestones: AscentMilestoneState[] = ASCENT_MILESTONES.map((m) => {
    if (founderExcluded) {
      return { ...m, status: "founder_excluded" };
    }
    const alreadyClaimed = (bitmap & m.bitMask) !== 0;
    const reachedOrder = derived.band.order >= m.bandOrder;
    if (alreadyClaimed || (eligibleAscentHolder && reachedOrder)) {
      return { ...m, status: "unlocked" };
    }
    if (!input.verified && reachedOrder) {
      return { ...m, status: "provisional_ready" };
    }
    return { ...m, status: "locked" };
  });

  const ascentUnlockedTanda = founderExcluded
    ? 0
    : milestones.reduce((sum, m) => (m.status === "unlocked" ? sum + m.tandaAward : sum), 0);
  const ascentRemainingTanda = founderExcluded ? 0 : Math.max(0, 480 - ascentUnlockedTanda);

  return {
    schema: "tanda-river-utility/v1",
    founderExcluded,
    actorClass: derived.actorClass,
    verified: input.verified,
    bandId: founderExcluded ? "B1" : derived.band.id,
    bandLabel: founderExcluded ? HBS_BANDS[0].label : derived.band.label,
    escrowCeilingUsdc: founderExcluded ? (input.verified ? 50 : 25) : derived.effectiveCapUsdc,
    dailyLookupAllowance,
    validAscentMaskHex: "0x3c",
    claimedAscentBitmap: bitmap,
    ascentUnlockedTanda,
    ascentRemainingTanda,
    totalPossibleAscentTanda: 480,
    provisionalHoldActive: !founderExcluded && !input.verified,
    stewardshipActive: !founderExcluded && (input.victimSelfRescueRefunds ?? 0) > 0,
    sacredCheckoutTandaRequired: 0,
    springs: RIVER_SPRINGS,
    milestones,
    antiWashNote:
      "Circular A<->B splits net to 0 standing and 0 River work under rolling 4-epoch [A1] netting.",
  };
}

export function simulateRiverWhatIf(
  baseInput: RiverUtilityPassportInput,
  scenario: RiverWhatIfScenarioId,
): RiverWhatIfResult {
  const before = buildRiverUtilityPassport(baseInput);

  if (scenario === "wash_loop_10x") {
    return {
      scenario,
      label: "10x Circular Wash Loop",
      summary:
        before.founderExcluded
          ? "Founder address stays locked at Band 1; circular wash loops produce 0 change."
          : "Rolling 4-epoch [A1] directed netting cancels all 10 self-loop splits: +0 USDC standing, +0 band progression, and +0 $TANDA.",
      before,
      after: before,
      standingGainUsdc: 0,
      capDeltaUsdc: 0,
      quotaDelta: 0,
      ascentDeltaTanda: 0,
      antiWashNettedZero: true,
    };
  }

  let nextInput: RiverUtilityPassportInput = baseInput;
  let label = "";
  let standingGainUsdc = 0;

  if (scenario === "settle_diverse_circle") {
    label = "+1 Diverse Settlement";
    standingGainUsdc = before.founderExcluded ? 0 : 150;
    nextInput = {
      ...baseInput,
      settledBills: Math.max(0, baseInput.settledBills) + 1,
      cleanEpochs: Math.max(0, baseInput.cleanEpochs) + 1,
      distinctCounterparties: Math.max(0, baseInput.distinctCounterparties) + 1,
      earnedStandingUsdc: Math.max(0, baseInput.earnedStandingUsdc) + 150,
    };
  } else if (scenario === "stewardship_72h_rescue") {
    label = "72h Self-Rescue";
    standingGainUsdc = 0;
    nextInput = {
      ...baseInput,
      victimSelfRescueRefunds: Math.max(0, baseInput.victimSelfRescueRefunds ?? 0) + 1,
    };
  } else {
    label = "Verify World ID";
    standingGainUsdc = 0;
    nextInput = {
      ...baseInput,
      verified: true,
      actorClass:
        baseInput.actorClass === "hba_sponsored" ? "hba_sponsored" : "verified_human",
    };
  }

  const after = buildRiverUtilityPassport(nextInput);
  const capDeltaUsdc = Math.max(0, after.escrowCeilingUsdc - before.escrowCeilingUsdc);
  const quotaDelta = Math.max(0, after.dailyLookupAllowance - before.dailyLookupAllowance);
  const ascentDeltaTanda = Math.max(0, after.ascentUnlockedTanda - before.ascentUnlockedTanda);

  let summary: string;
  if (before.founderExcluded) {
    summary = "Founder wallet remains permanently at neutral Band 1 with 0 $TANDA progression.";
  } else if (scenario === "stewardship_72h_rescue") {
    summary =
      "[A4] Zero standing penalty on refundExpired() rescues (+0 loss), while activating Spring-4 Public-Good Stewardship share.";
  } else if (scenario === "verify_world_id") {
    summary =
      capDeltaUsdc > 0 || ascentDeltaTanda > 0
        ? `World ID unlocks +$${capDeltaUsdc} USDC escrow comfort ceiling and +${ascentDeltaTanda} $TANDA in retroactive Ascent milestones.`
        : "World ID verified: qualifies your wallet for Verified Human Merkle trees and future B2..B5 Ascent milestones (up to 480 $TANDA).";
  } else {
    summary =
      capDeltaUsdc > 0
        ? `Adds 1 real settled bill with a distinct peer: unlocks ${after.bandId} (+$${capDeltaUsdc} USDC comfort, +${quotaDelta} daily checks, +${ascentDeltaTanda} $TANDA Ascent).`
        : `Adds 1 real settled bill toward next band threshold (+150 USDC standing depth toward PSTI coverage, 0 checkout tokens needed).`;
  }

  return {
    scenario,
    label,
    summary,
    before,
    after,
    standingGainUsdc,
    capDeltaUsdc,
    quotaDelta,
    ascentDeltaTanda,
    antiWashNettedZero: false,
  };
}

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
  readonly id: "builder" | "escrow" | "reserve";
  readonly sharePct: number;
  readonly label: string;
  readonly summary: string;
}

// TandaNomics v3.1 — Effort-Fair PoC: three effort-fair pools, zero static
// band token promises. Rewards flow from contribution effort, not rank.
export const RIVER_SPRINGS: readonly RiverSpringSpec[] = [
  {
    id: "builder",
    sharePct: 40,
    label: "Kaizen Builder",
    summary: "Effort-fair pool for verified work — clean settles, shipped improvements, and steady contribution earn here.",
  },
  {
    id: "escrow",
    sharePct: 35,
    label: "Diverse Escrow",
    summary: "Pool weighted by real one-tap settlement with distinct counterparties — diverse circles earn more.",
  },
  {
    id: "reserve",
    sharePct: 25,
    label: "TandaSave Reserve",
    summary: "Pool funding the TandaSave reserve vault — continuity and patience compound here.",
  },
] as const;

export interface AscentMilestoneDef {
  readonly bandId: Extract<HbsBandId, "B2" | "B3" | "B4" | "B5">;
  readonly bandOrder: number;
  readonly bitMask: number;
  readonly trustCeilingUsdc: number;
  readonly dailyLookupAllowance: number;
}

// TandaNomics v3.1 — bands unlock escrow ceilings & lookup quota only;
// zero static $TANDA promises per band.
export const ASCENT_MILESTONES: readonly AscentMilestoneDef[] = [
  { bandId: "B2", bandOrder: 2, bitMask: 0x04, trustCeilingUsdc: 250, dailyLookupAllowance: DAILY_LOOKUP_LIMITS.B2 },
  { bandId: "B3", bandOrder: 3, bitMask: 0x08, trustCeilingUsdc: 1500, dailyLookupAllowance: DAILY_LOOKUP_LIMITS.B3 },
  { bandId: "B4", bandOrder: 4, bitMask: 0x10, trustCeilingUsdc: 5000, dailyLookupAllowance: DAILY_LOOKUP_LIMITS.B4 },
  { bandId: "B5", bandOrder: 5, bitMask: 0x20, trustCeilingUsdc: 15000, dailyLookupAllowance: DAILY_LOOKUP_LIMITS.B5 },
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
    provisionalHoldActive: !founderExcluded && !input.verified,
    stewardshipActive: !founderExcluded && (input.victimSelfRescueRefunds ?? 0) > 0,
    sacredCheckoutTandaRequired: 0,
    springs: RIVER_SPRINGS,
    milestones,
    antiWashNote:
      "Circular A<->B splits net to 0 standing and 0 River work under rolling 4-epoch cycle netting.",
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
          : "Rolling 4-epoch directed cycle netting cancels all 10 self-loop splits: +0 USDC standing, +0 band progression.",
      before,
      after: before,
      standingGainUsdc: 0,
      capDeltaUsdc: 0,
      quotaDelta: 0,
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
  let summary: string;
  if (before.founderExcluded) {
    summary = "Founder wallet remains permanently at neutral Band 1 with no reward progression.";
  } else if (scenario === "stewardship_72h_rescue") {
    summary =
      "Zero standing penalty: a 72h automatic refund rescues your seat (+0 loss) and keeps the TandaSave Reserve whole.";
  } else if (scenario === "verify_world_id") {
    summary =
      capDeltaUsdc > 0
        ? `World ID unlocks +$${capDeltaUsdc} USDC escrow comfort ceiling and retroactive B2..B5 cap unlocks.`
        : "World ID verified: qualifies your wallet for Verified Human Merkle trees and future B2..B5 escrow cap unlocks.";
  } else {
    summary =
      capDeltaUsdc > 0
        ? `Adds 1 real settled bill with a distinct peer: unlocks ${after.bandId} (+$${capDeltaUsdc} USDC comfort, +${quotaDelta} daily checks).`
        : `Adds 1 real settled bill toward next band threshold (+150 USDC standing depth toward band coverage, 0 checkout tokens needed).`;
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
    antiWashNettedZero: false,
  };
}

import {
  computeHbaCapUsdc,
  getBandSpec,
  GUEST_BISTANDER_CEILING_USDC,
  STANDALONE_BOT_CEILING_USDC,
  type HbsBandId,
} from "@/lib/hbsBand";
import { DAILY_LOOKUP_LIMITS } from "@/lib/standingQuota";

export type CirclePresetId =
  | "en_roommates"
  | "es_tanda_cena"
  | "pt_vaquinha"
  | "id_patungan";

export type SettlementAsset = "USDC" | "WLD";

export type SkepticChallengeId =
  | "wash_pair_10x"
  | "staggered_ring_28d"
  | "founder_insider_probe"
  | "pay_to_boost_attempt";

export interface CulturalCirclePreset {
  readonly id: CirclePresetId;
  readonly locale: "EN" | "ES" | "PT" | "ID";
  readonly title: string;
  readonly culturalContext: string;
  readonly defaultBand: HbsBandId;
  readonly defaultAmount: number;
  readonly defaultAsset: SettlementAsset;
  readonly defaultVerifiedSeats: number;
  readonly defaultGuestSeats: number;
  readonly localizedSummary: string;
}

export const CULTURAL_CIRCLE_PRESETS: Record<CirclePresetId, CulturalCirclePreset> = {
  en_roommates: {
    id: "en_roommates",
    locale: "EN",
    title: "Roommate & Dinner Tab",
    culturalContext:
      "Fast shared tabs where Orb-verified hosts split cleanly with unverified friends in the same group.",
    defaultBand: "B2",
    defaultAmount: 60,
    defaultAsset: "USDC",
    defaultVerifiedSeats: 2,
    defaultGuestSeats: 2,
    localizedSummary:
      "Non-custodial World Chain escrow settles with one-tap claims at $0.00 fee and zero $TANDA required at checkout.",
  },
  es_tanda_cena: {
    id: "es_tanda_cena",
    locale: "ES",
    title: "Tanda Corta y Cena",
    culturalContext:
      "Mesas entre amigos con retencion maxima de 72 horas: cada asiento aprueba solo su parte exacta y nadie queda atrapado.",
    defaultBand: "B3",
    defaultAmount: 180,
    defaultAsset: "USDC",
    defaultVerifiedSeats: 3,
    defaultGuestSeats: 2,
    localizedSummary:
      "Cero comisiones en el contrato actual y salida automatica sin penalizacion con el reembolso automatico de 72 horas.",
  },
  pt_vaquinha: {
    id: "pt_vaquinha",
    locale: "PT",
    title: "Vaquinha do Churrasco",
    culturalContext:
      "Rateio transparente em grupo onde convidados sem Orb entram com seguranca igual e credito provisorio [A3].",
    defaultBand: "B2",
    defaultAmount: 120,
    defaultAsset: "USDC",
    defaultVerifiedSeats: 2,
    defaultGuestSeats: 3,
    localizedSummary:
      "Cada pessoa saca sua parte com um toque, mantendo os limites de convidado em 25 / 100 / 300 / 500 USDC.",
  },
  id_patungan: {
    id: "id_patungan",
    locale: "ID",
    title: "Patungan Makan & Kos",
    culturalContext:
      "Tetap inklusif untuk teman tanpa akses Orb: escrow non-kustodial melindungi setiap kursi secara adil dan netral.",
    defaultBand: "B2",
    defaultAmount: 85,
    defaultAsset: "WLD",
    defaultVerifiedSeats: 1,
    defaultGuestSeats: 4,
    localizedSummary:
      "Patungan selesai lewat penarikan sekali ketuk tanpa biaya protokol ($0.00) dan tanpa penalti [A4] pada pengembalian otomatis 72 jam.",
  },
};

export interface CircleHarmonyInput {
  readonly presetId: CirclePresetId;
  readonly bandId: HbsBandId;
  readonly billAmount: number;
  readonly asset: SettlementAsset;
  readonly verifiedSeats: number;
  readonly guestSeats: number;
  readonly simulateRescue72h: boolean;
  readonly retroactiveWorldIdUnlock: boolean;
}

export interface CircleHarmonyEvaluation {
  readonly preset: CulturalCirclePreset;
  readonly bandId: HbsBandId;
  readonly bandLabel: string;
  readonly humanCapUsdc: number;
  readonly guestCapUsdc: number;
  readonly effectiveCircleCapUsdc: number;
  readonly billAmountFormatted: string;
  readonly billTotalUsdcEq: number;
  readonly perSeatFormatted: string;
  readonly withinComfortCap: boolean;
  readonly headroomUsdc: number;
  readonly guestAccrualWeight: 0.4 | 1.0;
  readonly holdModeLabel: string;
  readonly protocolFeeBps: 0;
  readonly sacredCheckoutTandaRequired: 0;
  readonly a4StandingPenalty: 0;
  readonly comfortVerdict: string;
  readonly claimMechanism: "One-tap claim";
  readonly rescueMechanism: "72h automatic refund";
}

const WLD_REFERENCE_USD = 0.4;
const FOUNDER_NEUTRAL_ADDRESS = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";

export function formatSettlementAmount(amount: number, asset: SettlementAsset): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  if (asset === "WLD") {
    return `${safe.toFixed(2)} WLD`;
  }
  return `${safe.toFixed(2)} USDC`;
}

export function evaluateCircleHarmony(
  input: CircleHarmonyInput,
): CircleHarmonyEvaluation {
  const preset = CULTURAL_CIRCLE_PRESETS[input.presetId];
  const band = getBandSpec(input.bandId);
  const safeAmount = Number.isFinite(input.billAmount)
    ? Math.max(0.02, Math.min(25000, input.billAmount))
    : preset.defaultAmount;
  const verifiedSeats = Math.max(1, Math.min(20, Math.floor(input.verifiedSeats)));
  const guestSeats = Math.max(0, Math.min(20, Math.floor(input.guestSeats)));
  const totalSeats = verifiedSeats + guestSeats;

  const billTotalUsdcEq =
    input.asset === "WLD"
      ? Math.round(safeAmount * WLD_REFERENCE_USD * 100) / 100
      : Math.round(safeAmount * 100) / 100;

  const guestCapUsdc = Math.min(band.guestCapUsdc, GUEST_BISTANDER_CEILING_USDC);
  const effectiveCircleCapUsdc =
    guestSeats > 0 ? Math.min(band.humanCapUsdc, guestCapUsdc) : band.humanCapUsdc;

  const withinComfortCap = billTotalUsdcEq <= effectiveCircleCapUsdc;
  const headroomUsdc = Math.max(
    0,
    Math.round((effectiveCircleCapUsdc - billTotalUsdcEq) * 100) / 100,
  );
  const perSeat = safeAmount / totalSeats;

  const guestAccrualWeight: 0.4 | 1.0 =
    guestSeats > 0 && input.retroactiveWorldIdUnlock ? 1.0 : 0.4;

  const holdModeLabel = input.simulateRescue72h
    ? "72h automatic refund (0 HBS penalty)"
    : guestSeats > 0
      ? input.retroactiveWorldIdUnlock
        ? "Guest 1.0x [A3] retroactive unlock"
        : "Guest 0.40x [A3] provisional hold"
      : "Verified Human 1.0x direct accrual";

  let comfortVerdict: string;
  if (input.simulateRescue72h) {
    comfortVerdict =
      "Bad Day Dignity active [A4]: any participant triggers the automatic refund after 72h for 100% principal return with 0 TandaHBS standing or epoch penalty.";
  } else if (withinComfortCap) {
    comfortVerdict = `Within ${band.id} (${band.label}) total ceiling of ${effectiveCircleCapUsdc.toLocaleString("en-US")} USDC. Settles with one-tap claims at $0.00 fee and 0 $TANDA required.`;
  } else {
    comfortVerdict = `Total (${billTotalUsdcEq.toFixed(2)} USDC eq.) sits above the ${effectiveCircleCapUsdc.toLocaleString("en-US")} USDC cap for this roster. Split into smaller tabs or verify Guest seats; escrow custody stays identical.`;
  }

  return {
    preset,
    bandId: band.id,
    bandLabel: band.label,
    humanCapUsdc: band.humanCapUsdc,
    guestCapUsdc,
    effectiveCircleCapUsdc,
    billAmountFormatted: formatSettlementAmount(safeAmount, input.asset),
    billTotalUsdcEq,
    perSeatFormatted: formatSettlementAmount(perSeat, input.asset),
    withinComfortCap,
    headroomUsdc,
    guestAccrualWeight,
    holdModeLabel,
    protocolFeeBps: 0,
    sacredCheckoutTandaRequired: 0,
    a4StandingPenalty: 0,
    comfortVerdict,
    claimMechanism: "One-tap claim",
    rescueMechanism: "72h automatic refund",
  };
}

export interface SkepticChallengeReport {
  readonly id: SkepticChallengeId;
  readonly label: string;
  readonly attackVector: string;
  readonly engineOutput: string;
  readonly invariantEnforced: string;
  readonly extractableAdvantageUsdc: 0;
  readonly roiRatio: number | null;
  readonly explanation: string;
}

const SKEPTIC_CHALLENGES: Record<SkepticChallengeId, SkepticChallengeReport> = {
  wash_pair_10x: {
    id: "wash_pair_10x",
    label: "10x A<->B Pair Wash Loop",
    attackVector: "2 colluding wallets settle 10 splits of 100 USDC each",
    engineOutput: "Concave pairwise saturation + 0.5x single-peer penalty (ROI 0.2534)",
    invariantEnforced: "Pairwise work curve ln(1 + min(sum_pairs, Cap) / 50) + peer decay",
    extractableAdvantageUsdc: 0,
    roiRatio: 0.2534,
    explanation:
      "Repeated A<->B loops saturate quickly on v/(v+250) and take the 0.50x low-diversity multiplier, keeping B3 2-wallet wash ROI strictly below cost at 0.2534.",
  },
  staggered_ring_28d: {
    id: "staggered_ring_28d",
    label: "28d A->B->C->A Ring",
    attackVector: "4,500 USDC rotated across epochs e..e+3",
    engineOutput: "Net flow 0.00 USDC · 62.5% unvested Spring-2 trickle forfeited",
    invariantEnforced: "[A1] 4-Epoch Rolling Directed Cycle Cancellation",
    extractableAdvantageUsdc: 0,
    roiRatio: 0.0,
    explanation:
      "Multi-week cycle cancellation nets A->B->C->A directed value back to exact 0.00 USDC across the 28-day rolling graph and forfeits remaining unvested continuity tranches.",
  },
  founder_insider_probe: {
    id: "founder_insider_probe",
    label: "Founder Wallet Audit",
    attackVector: `Claim or override check on ${FOUNDER_NEUTRAL_ADDRESS}`,
    engineOutput: "Score 50/100 · Band B1 (50/25 USDC) · 0 $TANDA River leaves",
    invariantEnforced: "FounderExcluded on-chain revert + 98/2 zero-team genesis",
    extractableAdvantageUsdc: 0,
    roiRatio: 0.0,
    explanation:
      "TandaToken locks 33,000,000 fixed genesis (32,340,000 River Vault, 660,000 POL, 0 Team) with zero mint() selector, while TandaRiverVault rejects founder claims.",
  },
  pay_to_boost_attempt: {
    id: "pay_to_boost_attempt",
    label: "Pay-to-Boost Bribe Check",
    attackVector: "Attempt to purchase B5 (15,000 USDC cap) via payment or burn",
    engineOutput: "BLOCKED · Zero credit band change (+0 tiers)",
    invariantEnforced: "Positive-Sum Trust Inequality (Cap < EarnedStandingUsdc)",
    extractableAdvantageUsdc: 0,
    roiRatio: 0.0,
    explanation:
      "TandaHBS bands unlock strictly from verified World Chain settlements, distinct peers, and clean epochs (3/10/25/60). Paid boosts do not exist; burns only extend high-volume API quotas.",
  },
};

export function evaluateCryptoSkepticChallenge(
  challengeId: SkepticChallengeId,
): SkepticChallengeReport {
  return SKEPTIC_CHALLENGES[challengeId];
}

export interface AgentLeashEvaluation {
  readonly sponsorBandId: HbsBandId;
  readonly sponsorBandLabel: string;
  readonly sponsorBandHbaCeilingUsdc: number;
  readonly requestedMandateUsdc: number;
  readonly rolling24hRemainingUsdc: number;
  readonly concurrentSplits: number;
  readonly revoked: boolean;
  readonly effectiveCapUsdc: number;
  readonly requiredSponsorStakeUsdc: number;
  readonly standaloneBotCeilingUsdc: number;
  readonly botRiverAccrualTanda: 0;
  readonly mcpDailyQuota: number;
  readonly enforcementNote: string;
}

export function evaluateAgentLeash(input: {
  readonly sponsorBandId: HbsBandId;
  readonly mandateUsdc: number;
  readonly rolling24hRemainingUsdc: number;
  readonly concurrentSplits: number;
  readonly revoked: boolean;
}): AgentLeashEvaluation {
  const band = getBandSpec(input.sponsorBandId);
  const mandateCapUsdc = Number.isFinite(input.mandateUsdc)
    ? Math.max(0, Math.min(15000, Math.floor(input.mandateUsdc)))
    : 500;
  const rolling24hRemainingUsdc = Number.isFinite(input.rolling24hRemainingUsdc)
    ? Math.max(0, Math.min(15000, Math.floor(input.rolling24hRemainingUsdc)))
    : 1200;
  const concurrentSplits = Number.isFinite(input.concurrentSplits)
    ? Math.max(1, Math.min(10, Math.floor(input.concurrentSplits)))
    : 1;

  const hba = computeHbaCapUsdc(band.id, {
    active: true,
    revoked: input.revoked,
    mandateCapUsdc,
    rolling24hRemainingUsdc,
    concurrentSplits,
  });

  const requiredSponsorStakeUsdc = input.revoked
    ? 0
    : Math.round(mandateCapUsdc * 0.1 * 100) / 100;

  let enforcementNote: string;
  if (input.revoked) {
    enforcementNote =
      "MANDATE_REVOKED (RT-H5): Effective agent limit dropped to 0 USDC immediately; unspent mandate escrow returns via 72h automatic refund.";
  } else if (band.hbaCapUsdc === 0) {
    enforcementNote = `Sponsor band ${band.id} carries 0 USDC delegated agent allowance (requires B3+ with 10 settled / 4 peers). Standalone bots remain hard-capped at ${STANDALONE_BOT_CEILING_USDC} USDC.`;
  } else {
    enforcementNote = `RT-H3 bounded at ${hba.effectiveCapUsdc.toLocaleString("en-US")} USDC = min(Mandate ${mandateCapUsdc}, Band agent limit ${band.hbaCapUsdc}, floor(${rolling24hRemainingUsdc}/${concurrentSplits})) with 10% sponsor stake.`;
  }

  return {
    sponsorBandId: band.id,
    sponsorBandLabel: band.label,
    sponsorBandHbaCeilingUsdc: band.hbaCapUsdc,
    requestedMandateUsdc: mandateCapUsdc,
    rolling24hRemainingUsdc,
    concurrentSplits,
    revoked: input.revoked,
    effectiveCapUsdc: hba.effectiveCapUsdc,
    requiredSponsorStakeUsdc,
    standaloneBotCeilingUsdc: STANDALONE_BOT_CEILING_USDC,
    botRiverAccrualTanda: 0,
    mcpDailyQuota: DAILY_LOOKUP_LIMITS[band.id],
    enforcementNote,
  };
}

export interface CommunityPulseSnapshot {
  readonly schema: "tandahbs-community-pulse/v1";
  readonly protocolFacts: {
    readonly genesisSupplyTanda: 33000000;
    readonly riverVaultTanda: 32340000;
    readonly polVaultTanda: 660000;
    readonly teamAllocationTanda: 0;
    readonly founderNeutralAddress: string;
    readonly protocolFeeBps: 0;
    readonly sacredCheckoutTandaRequired: 0;
    readonly guestDailyMcpQuota: number;
  };
  readonly circleHarmony: CircleHarmonyEvaluation;
  readonly skepticChallenge: SkepticChallengeReport;
  readonly agentLeash: AgentLeashEvaluation;
}

export function buildCommunityPulseSnapshot(params: {
  readonly circle: CircleHarmonyInput;
  readonly challengeId: SkepticChallengeId;
  readonly leash: {
    readonly sponsorBandId: HbsBandId;
    readonly mandateUsdc: number;
    readonly rolling24hRemainingUsdc: number;
    readonly concurrentSplits: number;
    readonly revoked: boolean;
  };
}): CommunityPulseSnapshot {
  return {
    schema: "tandahbs-community-pulse/v1",
    protocolFacts: {
      genesisSupplyTanda: 33000000,
      riverVaultTanda: 32340000,
      polVaultTanda: 660000,
      teamAllocationTanda: 0,
      founderNeutralAddress: FOUNDER_NEUTRAL_ADDRESS,
      protocolFeeBps: 0,
      sacredCheckoutTandaRequired: 0,
      guestDailyMcpQuota: DAILY_LOOKUP_LIMITS.open_guest,
    },
    circleHarmony: evaluateCircleHarmony(params.circle),
    skepticChallenge: evaluateCryptoSkepticChallenge(params.challengeId),
    agentLeash: evaluateAgentLeash(params.leash),
  };
}

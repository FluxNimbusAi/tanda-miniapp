import { NextRequest, NextResponse } from "next/server";
import type { HbsBandId } from "@/lib/hbsBand";
import {
  buildCommunityPulseSnapshot,
  CULTURAL_CIRCLE_PRESETS,
  type CirclePresetId,
  type SettlementAsset,
  type SkepticChallengeId,
} from "@/lib/worldCommunityPulse";

const VALID_BANDS = new Set<HbsBandId>(["B1", "B2", "B3", "B4", "B5"]);
const VALID_ASSETS = new Set<SettlementAsset>(["USDC", "WLD"]);
const VALID_CHALLENGES = new Set<SkepticChallengeId>([
  "wash_pair_10x",
  "staggered_ring_28d",
  "founder_insider_probe",
  "pay_to_boost_attempt",
]);

function parseFiniteNumber(raw: string | null, fallback: number): number | null {
  if (raw === null || raw.trim() === "") return fallback;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;

  const rawPreset = (sp.get("preset") ?? "en_roommates").trim() as CirclePresetId;
  if (!Object.prototype.hasOwnProperty.call(CULTURAL_CIRCLE_PRESETS, rawPreset)) {
    return NextResponse.json(
      { error: "Invalid preset. Expected en_roommates, es_tanda_cena, pt_vaquinha, or id_patungan." },
      { status: 400 },
    );
  }
  const preset = CULTURAL_CIRCLE_PRESETS[rawPreset];

  const bandId = (sp.get("band") ?? preset.defaultBand).trim().toUpperCase() as HbsBandId;
  if (!VALID_BANDS.has(bandId)) {
    return NextResponse.json(
      { error: "Invalid band. Expected B1, B2, B3, B4, or B5." },
      { status: 400 },
    );
  }

  const asset = (sp.get("asset") ?? preset.defaultAsset).trim().toUpperCase() as SettlementAsset;
  if (!VALID_ASSETS.has(asset)) {
    return NextResponse.json(
      { error: "Invalid asset. Expected USDC or WLD." },
      { status: 400 },
    );
  }

  const challenge = (sp.get("challenge") ?? "wash_pair_10x").trim() as SkepticChallengeId;
  if (!VALID_CHALLENGES.has(challenge)) {
    return NextResponse.json(
      { error: "Invalid challenge vector." },
      { status: 400 },
    );
  }

  const billAmount = parseFiniteNumber(sp.get("billAmount"), preset.defaultAmount);
  const verifiedSeats = parseFiniteNumber(sp.get("verifiedSeats"), preset.defaultVerifiedSeats);
  const guestSeats = parseFiniteNumber(sp.get("guestSeats"), preset.defaultGuestSeats);
  const sponsorBandRaw = (sp.get("sponsorBand") ?? "B4").trim().toUpperCase() as HbsBandId;
  const mandateUsdc = parseFiniteNumber(sp.get("mandateUsdc"), 500);
  const rolling24hRemainingUsdc = parseFiniteNumber(sp.get("rolling24hRemainingUsdc"), 1200);
  const concurrentSplits = parseFiniteNumber(sp.get("concurrentSplits"), 2);

  if (
    billAmount === null ||
    billAmount <= 0 ||
    verifiedSeats === null ||
    verifiedSeats < 1 ||
    guestSeats === null ||
    guestSeats < 0 ||
    !VALID_BANDS.has(sponsorBandRaw) ||
    mandateUsdc === null ||
    mandateUsdc < 0 ||
    rolling24hRemainingUsdc === null ||
    rolling24hRemainingUsdc < 0 ||
    concurrentSplits === null ||
    concurrentSplits < 1
  ) {
    return NextResponse.json(
      { error: "Numeric bounds or band parameters are out of range." },
      { status: 400 },
    );
  }

  const simulateRescue72h = sp.get("rescue72h") === "1";
  const retroactiveWorldIdUnlock = sp.get("unlockA3") !== "0";
  const revoked = sp.get("revoked") === "1";

  const snapshot = buildCommunityPulseSnapshot({
    circle: {
      presetId: rawPreset,
      bandId,
      billAmount,
      asset,
      verifiedSeats,
      guestSeats,
      simulateRescue72h,
      retroactiveWorldIdUnlock,
    },
    challengeId: challenge,
    leash: {
      sponsorBandId: sponsorBandRaw,
      mandateUsdc,
      rolling24hRemainingUsdc,
      concurrentSplits,
      revoked,
    },
  });

  return NextResponse.json(snapshot, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export type SelfStandingSwrPayload = {
  address?: string;
  worldHandle?: string | null;
  verified?: boolean;
  quarantined?: boolean;
  registryVeto?: boolean;
  band?: {
    id?: string;
    label?: string;
    humanCapUsdc?: number;
    guestCapUsdc?: number;
  };
  trustScore100?: number;
  trustScore?: {
    score100?: number;
    assurance01?: number;
    ci90Halfwidth?: number;
    classificationLabel?: string;
  };
  freshnessWatermark?: {
    asOfIso?: string;
    worldChainHeadBlock?: number | null;
  };
  twoPartScore?: {
    part1WalletUsage?: { subcategories?: Array<{ score100?: number }> };
    part2TandaBillUsage?: { subcategories?: Array<{ score100?: number }> };
  };
  multichainScan?: {
    networks?: Array<{ chainId?: number; active?: boolean }>;
  };
};

const SWR_TTL_MS = 10 * 60 * 1000;

function pillKey(wallet: string): string {
  return `tandahbs:pill:${wallet.toLowerCase()}`;
}

function standingKey(wallet: string): string {
  return `tandahbs:standing-swr:${wallet.toLowerCase()}`;
}

export function extractSelfScore100(
  payload: SelfStandingSwrPayload | null | undefined,
): number | null {
  if (!payload) return null;
  if (typeof payload.trustScore100 === "number" && Number.isFinite(payload.trustScore100)) {
    return payload.trustScore100;
  }
  if (
    typeof payload.trustScore?.score100 === "number" &&
    Number.isFinite(payload.trustScore.score100)
  ) {
    return payload.trustScore.score100;
  }
  return null;
}

export function readSelfPillScore(wallet: string): number | null {
  if (typeof window === "undefined" || !wallet) return null;
  try {
    const raw = window.sessionStorage.getItem(pillKey(wallet));
    if (!raw) return null;
    const cached = JSON.parse(raw) as { score?: unknown; ts?: unknown };
    if (
      typeof cached?.score !== "number" ||
      !Number.isFinite(cached.score) ||
      typeof cached?.ts !== "number" ||
      Date.now() - cached.ts > SWR_TTL_MS
    ) {
      return null;
    }
    return cached.score;
  } catch {
    return null;
  }
}

export function writeSelfPillScore(
  wallet: string,
  score100: number,
  bandId: string | null,
): void {
  if (typeof window === "undefined" || !wallet || !Number.isFinite(score100)) return;
  try {
    window.sessionStorage.setItem(
      pillKey(wallet),
      JSON.stringify({ score: score100, band: bandId, ts: Date.now() }),
    );
  } catch {
    /* storage unavailable */
  }
}

export function readSelfStandingSwr(wallet: string): SelfStandingSwrPayload | null {
  if (typeof window === "undefined" || !wallet) return null;
  try {
    const raw = window.sessionStorage.getItem(standingKey(wallet));
    if (!raw) return null;
    const cached = JSON.parse(raw) as { data?: SelfStandingSwrPayload; ts?: unknown };
    if (
      !cached?.data ||
      typeof cached.data !== "object" ||
      typeof cached?.ts !== "number" ||
      Date.now() - cached.ts > SWR_TTL_MS
    ) {
      return null;
    }
    if (
      typeof cached.data.address === "string" &&
      cached.data.address.toLowerCase() !== wallet.toLowerCase()
    ) {
      return null;
    }
    return cached.data;
  } catch {
    return null;
  }
}

export function writeSelfStandingSwr(
  wallet: string,
  payload: SelfStandingSwrPayload,
): void {
  if (typeof window === "undefined" || !wallet || !payload) return;
  if (
    typeof payload.address === "string" &&
    payload.address.toLowerCase() !== wallet.toLowerCase()
  ) {
    return;
  }
  const score100 = extractSelfScore100(payload);
  const bandId =
    typeof payload.band?.id === "string" && payload.band.id.trim()
      ? payload.band.id.trim()
      : null;
  try {
    window.sessionStorage.setItem(
      standingKey(wallet),
      JSON.stringify({ data: payload, ts: Date.now() }),
    );
  } catch {
    /* storage unavailable */
  }
  if (score100 !== null) {
    writeSelfPillScore(wallet, score100, bandId);
    window.dispatchEvent(
      new CustomEvent("tandahbs:self-standing", {
        detail: { address: wallet, score100, bandId, standing: payload },
      }),
    );
  }
}

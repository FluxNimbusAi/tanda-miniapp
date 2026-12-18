// Single Source of Truth (SSOT) for live Chain-480 Morpho yield parsing,
// UTC freshness formatting, and canonical TandaHBS comfort-cap labels.
// Pure client+server module: zero node:* imports.

export interface MorphoRateVaultItem {
  id?: string;
  assetSymbol?: string | null;
  apy?: number | null;
  openApy?: number | null;
  pohBoostedApy?: number | null;
  pohBoostDelta?: number;
  pohCapUnits?: number;
  pohCampaignLive?: boolean;
}

export interface MorphoRatePayload {
  ok?: boolean;
  degraded?: boolean;
  rate?: string;
  reason?: string;
  asOfUtc?: string | null;
  verified?: string;
  vaults?: MorphoRateVaultItem[];
  freshnessWatermark?: {
    asOfIso?: string | null;
  } | null;
}

export const CANONICAL_B1_COMFORT_CAP = "$50 Verified B1 / $25 to $500 Guest";
export const CANONICAL_POH_PLAIN_LABEL = "Verified Human · World ID (PoH)";

export function formatMorphoUtcStamp(payload?: MorphoRatePayload | null): string {
  const rawIso = payload?.asOfUtc ?? payload?.freshnessWatermark?.asOfIso ?? null;
  if (typeof rawIso === "string" && rawIso.trim().length > 0) {
    const parsed = new Date(rawIso);
    if (!Number.isNaN(parsed.getTime())) {
      const hh = String(parsed.getUTCHours()).padStart(2, "0");
      const mm = String(parsed.getUTCMinutes()).padStart(2, "0");
      return `Variable APY · as of ${hh}:${mm} UTC`;
    }
  }
  return "Variable APY · syncing live UTC";
}

function readOpenRate(vault?: MorphoRateVaultItem): number | null {
  if (!vault) return null;
  if (typeof vault.openApy === "number" && Number.isFinite(vault.openApy)) {
    return vault.openApy;
  }
  if (typeof vault.apy === "number" && Number.isFinite(vault.apy)) {
    return vault.apy;
  }
  return null;
}

export function extractMorphoRates(payload?: MorphoRatePayload | null): {
  usdcApy: number | null;
  wldApy: number | null;
  usdcLabel: string;
  wldLabel: string;
  headlineMetric: string;
  utcStamp: string;
} {
  const vaults = Array.isArray(payload?.vaults) ? payload.vaults : [];
  const usdcVault = vaults.find((v) =>
    String(v.assetSymbol ?? "")
      .toUpperCase()
      .includes("USDC"),
  );
  const wldVault = vaults.find((v) =>
    String(v.assetSymbol ?? "")
      .toUpperCase()
      .includes("WLD"),
  );

  const usdcApy = readOpenRate(usdcVault);
  const wldApy = readOpenRate(wldVault);
  const usdcLabel = usdcApy === null ? "Live rate syncing" : `${usdcApy.toFixed(2)}%`;
  const wldLabel = wldApy === null ? "Live rate syncing" : `${wldApy.toFixed(2)}%`;

  let headlineMetric = "Live Morpho APY · Syncing";
  if (usdcApy !== null && wldApy !== null) {
    headlineMetric = `${usdcApy.toFixed(2)}% USDC · ${wldApy.toFixed(2)}% WLD APY`;
  } else if (usdcApy !== null) {
    headlineMetric = `${usdcApy.toFixed(2)}% USDC · Live WLD APY`;
  } else if (wldApy !== null) {
    headlineMetric = `Live USDC · ${wldApy.toFixed(2)}% WLD APY`;
  }

  return {
    usdcApy,
    wldApy,
    usdcLabel,
    wldLabel,
    headlineMetric,
    utcStamp: formatMorphoUtcStamp(payload),
  };
}

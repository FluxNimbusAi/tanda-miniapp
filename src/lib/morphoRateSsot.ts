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

/** Seeded SSOT baseline rates rendered on frame 0 before live /api/morpho-save resolves. */
export const SEEDED_MORPHO_SNAPSHOT: MorphoRatePayload = {
  ok: true,
  asOfUtc: "2026-12-19T21:41:45Z",
  vaults: [
    { assetSymbol: "USDC", openApy: 7.36 },
    { assetSymbol: "WLD", openApy: 1.42 },
  ],
};

let latestMorphoSnapshot: MorphoRatePayload = SEEDED_MORPHO_SNAPSHOT;
const morphoListeners = new Set<(snap: MorphoRatePayload) => void>();

function publishMorphoSnapshot(next: MorphoRatePayload): void {
  latestMorphoSnapshot = next;
  for (const listener of morphoListeners) {
    listener(next);
  }
}

export function getLatestMorphoSnapshot(): MorphoRatePayload {
  return latestMorphoSnapshot;
}

export function subscribeMorphoRates(listener: (snap: MorphoRatePayload) => void): () => void {
  morphoListeners.add(listener);
  return () => {
    morphoListeners.delete(listener);
  };
}

let cachedFetchPromise: Promise<MorphoRatePayload> | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 30_000; // 30 seconds

export function fetchMorphoRatesClient(): Promise<MorphoRatePayload> {
  const now = Date.now();
  
  // In test environment, always fetch fresh (no caching)
  if (process.env.NODE_ENV === 'test') {
    return fetch("/api/morpho-save", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: MorphoRatePayload | null) => {
        if (d && Array.isArray(d.vaults) && d.vaults.length > 0) {
          publishMorphoSnapshot(d);
          return d;
        }
        return SEEDED_MORPHO_SNAPSHOT;
      })
      .catch(() => SEEDED_MORPHO_SNAPSHOT);
  }
  
  if (cachedFetchPromise && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedFetchPromise;
  }
  
  cacheTimestamp = now;
  cachedFetchPromise = fetch("/api/morpho-save", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: MorphoRatePayload | null) => {
      if (d && Array.isArray(d.vaults) && d.vaults.length > 0) {
        publishMorphoSnapshot(d);
        return d;
      }
      return SEEDED_MORPHO_SNAPSHOT;
    })
    .catch(() => SEEDED_MORPHO_SNAPSHOT);
    
  return cachedFetchPromise;
}

export function formatMorphoUtcStamp(payload?: MorphoRatePayload | null): string {
  const rawIso = payload?.asOfUtc ?? payload?.freshnessWatermark?.asOfIso ?? null;
  if (typeof rawIso === "string" && rawIso.trim().length > 0) {
    const parsed = new Date(rawIso);
    if (!Number.isNaN(parsed.getTime())) {
      const hh = String(parsed.getUTCHours()).padStart(2, "0");
      const mm = String(parsed.getUTCMinutes()).padStart(2, "0");
      return `Morpho rates · as of ${hh}:${mm} UTC`;
    }
  }
  return "Morpho rates · syncing live UTC";
}

function readOpenRate(vault?: MorphoRateVaultItem): number | null {
  if (!vault) return null;
  if (typeof vault.openApy === "number" && Number.isFinite(vault.openApy)) {
    return Math.round((vault.openApy + Number.EPSILON) * 100) / 100;
  }
  if (typeof vault.apy === "number" && Number.isFinite(vault.apy)) {
    return Math.round((vault.apy + Number.EPSILON) * 100) / 100;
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

  let headlineMetric = "Live Morpho rates · Syncing";
  if (usdcApy !== null && wldApy !== null) {
    headlineMetric = `${usdcApy.toFixed(2)}% USDC · ${wldApy.toFixed(2)}% WLD`;
  } else if (usdcApy !== null) {
    headlineMetric = `${usdcApy.toFixed(2)}% USDC · Live WLD rate`;
  } else if (wldApy !== null) {
    headlineMetric = `Live USDC · ${wldApy.toFixed(2)}% WLD`;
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

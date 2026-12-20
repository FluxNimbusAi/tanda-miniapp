import type { ShieldActorKind } from "@/components/TandaShieldCrest";
import type { evaluateMultichainAndTwoPart } from "@/lib/multichainTrustEngine";
import type { StandingPillar } from "@/app/api/hbs-standing/route";
import type { deriveHbsProfile, HbsActorClass, HbsBandSpec } from "@/lib/hbsBand";

export const STANDING_FRESH_TTL_MS = 60_000;
export const STANDING_STALE_MAX_TTL_MS = 900_000;
export const STANDING_STALE_MAX_TTL_SEC = Math.floor(STANDING_STALE_MAX_TTL_MS / 1000);
const MAX_CACHE_ENTRIES = 512;

export type StandingTwoPartBundle = Awaited<ReturnType<typeof evaluateMultichainAndTwoPart>>;
export type DerivedHbsProfile = ReturnType<typeof deriveHbsProfile>;

export interface CachedStandingSubjectSnapshot {
  cachedAtMs: number;
  cachedAtIso: string;
  worldUsername: string | null;
  txCount480: number | null;
  isContract: boolean | null;
  verified: boolean;
  founderExcluded: boolean;
  settledBills: number;
  refundedSelfRescues: number;
  openBills: number;
  distinctCounterparties: number;
  standingSettledBills: number;
  standingCounterparties: number;
  syntheticStandingUsdc: number;
  cleanEpochs: number;
  actorClass: HbsActorClass;
  derived: DerivedHbsProfile;
  nextBand: HbsBandSpec;
  progressPct: number;
  pillars: StandingPillar[];
  twoPartBundle: StandingTwoPartBundle;
  comfortVerdict: string;
  entityType: string;
  entityLabel: string;
  activityMaturity: string;
  worldChainHeadBlock: number | null;
}

export interface CachedBadgeSubjectSnapshot {
  cachedAtMs: number;
  cachedAtIso: string;
  subjectLabel: string;
  bandId: string;
  score100: number;
  statusText: string;
  actorKind: ShieldActorKind;
  pocActive: boolean;
  humanCapUsdc: number;
  guestCapUsdc: number;
  verifiedFloor?: string;
  worldChainHeadBlock: number | null;
}

const standingSubjectCache = new Map<string, CachedStandingSubjectSnapshot>();
const badgeSubjectCache = new Map<string, CachedBadgeSubjectSnapshot>();

function touchSet<T>(cache: Map<string, T>, key: string, value: T): void {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export function setCachedStandingSubject(
  walletLower: string,
  snapshot: Omit<CachedStandingSubjectSnapshot, "cachedAtMs" | "cachedAtIso">,
  nowMs = Date.now(),
): void {
  const key = walletLower.trim().toLowerCase();
  if (!key) return;
  touchSet(standingSubjectCache, key, {
    ...snapshot,
    cachedAtMs: nowMs,
    cachedAtIso: new Date(nowMs).toISOString(),
  });
}

export function getCachedStandingSubject(
  walletLower: string,
  nowMs = Date.now(),
): { snapshot: CachedStandingSubjectSnapshot; ageSec: number } | null {
  const key = walletLower.trim().toLowerCase();
  const entry = standingSubjectCache.get(key);
  if (!entry) return null;
  const ageMs = Math.max(0, nowMs - entry.cachedAtMs);
  if (ageMs > STANDING_STALE_MAX_TTL_MS) {
    standingSubjectCache.delete(key);
    return null;
  }
  return {
    snapshot: entry,
    ageSec: Math.floor(ageMs / 1000),
  };
}

export function setCachedBadgeSubject(
  subjectKey: string,
  snapshot: Omit<CachedBadgeSubjectSnapshot, "cachedAtMs" | "cachedAtIso">,
  nowMs = Date.now(),
): void {
  const key = subjectKey.trim().toLowerCase();
  if (!key) return;
  touchSet(badgeSubjectCache, key, {
    ...snapshot,
    cachedAtMs: nowMs,
    cachedAtIso: new Date(nowMs).toISOString(),
  });
}

export function getCachedBadgeSubject(
  subjectKey: string,
  nowMs = Date.now(),
): { snapshot: CachedBadgeSubjectSnapshot; ageSec: number } | null {
  const key = subjectKey.trim().toLowerCase();
  const entry = badgeSubjectCache.get(key);
  if (!entry) return null;
  const ageMs = Math.max(0, nowMs - entry.cachedAtMs);
  if (ageMs > STANDING_STALE_MAX_TTL_MS) {
    badgeSubjectCache.delete(key);
    return null;
  }
  return {
    snapshot: entry,
    ageSec: Math.floor(ageMs / 1000),
  };
}

export function purgeStandingCacheSubject(subjectKey: string): void {
  const key = subjectKey.trim().toLowerCase();
  if (!key) return;
  standingSubjectCache.delete(key);
  badgeSubjectCache.delete(key);
}

export function resetStandingResilienceCacheForTests(): void {
  standingSubjectCache.clear();
  badgeSubjectCache.clear();
}

// HBS Give-and-Take daily lookup allowance tracker (zero paywalls).
// Open guests get 15 checks/day; connected wallets scale cleanly across B1..B5
// (40..2,500 checks/day) while own-wallet self-checks stay unlimited.

const QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEDUPE_WINDOW_MS = 30_000;
const MAX_QUOTA_KEYS = 2048;
const HANDLE_MISS_WINDOW_MS = 10 * 60 * 1000;
const MAX_HANDLE_MISSES_PER_WINDOW = 8;

export const DAILY_LOOKUP_LIMITS = {
  open_guest: 15,
  B1: 40,
  B2: 120,
  B3: 400,
  B4: 1000,
  B5: 2500,
} as const;

export type StandingQuotaTier = keyof typeof DAILY_LOOKUP_LIMITS;

export interface StandingQuotaStatus {
  model: "zero_paywall_hbs_give_and_take";
  requesterTier: StandingQuotaTier;
  dailyLimit: number;
  used24h: number;
  remaining24h: number;
  selfLookupExempt: boolean;
}

interface QuotaEntry {
  ts: number;
  target: string;
  handleTarget?: string;
}

const standingQuotaStore = new Map<string, QuotaEntry[]>();
const handleMissStore = new Map<string, number[]>();
const ipClaimedRequesterStore = new Map<string, { wallet: string; ts: number }>();
const resetHooks = new Set<() => void>();

export function registerStandingQuotaResetHook(fn: () => void): void {
  resetHooks.add(fn);
}

export function resetStandingQuotaForTests(): void {
  standingQuotaStore.clear();
  handleMissStore.clear();
  ipClaimedRequesterStore.clear();
  for (const fn of resetHooks) fn();
}

export function claimUnverifiedRequesterForIp(
  ipKey: string,
  requesterLower: string,
  now = Date.now(),
): boolean {
  const effectiveKey = ipKey && ipKey.trim() ? ipKey.trim() : "ip:anon";
  const existing = ipClaimedRequesterStore.get(effectiveKey);
  if (existing && now - existing.ts < QUOTA_WINDOW_MS) {
    return existing.wallet === requesterLower;
  }
  if (ipClaimedRequesterStore.size >= MAX_QUOTA_KEYS && !ipClaimedRequesterStore.has(effectiveKey)) {
    const oldest = ipClaimedRequesterStore.keys().next().value;
    if (oldest !== undefined) ipClaimedRequesterStore.delete(oldest);
  }
  ipClaimedRequesterStore.set(effectiveKey, { wallet: requesterLower, ts: now });
  return true;
}

export function isGuestQuotaExhaustedForHandle(
  callerKey: string | null,
  handleToken: string,
  now = Date.now(),
): { exhausted: boolean; quota: StandingQuotaStatus } {
  const effectiveKey = callerKey && callerKey.trim() ? callerKey.trim() : "ip:anon";
  const dailyLimit = DAILY_LOOKUP_LIMITS.open_guest;
  const active = (standingQuotaStore.get(effectiveKey) ?? []).filter(
    (hit) => now - hit.ts < QUOTA_WINDOW_MS,
  );
  const sameHandleRecent = active.some(
    (hit) =>
      (hit.target === handleToken || hit.handleTarget === handleToken) &&
      now - hit.ts < DEDUPE_WINDOW_MS,
  );
  const exhausted = active.length >= dailyLimit && !sameHandleRecent;
  return {
    exhausted,
    quota: {
      model: "zero_paywall_hbs_give_and_take",
      requesterTier: "open_guest",
      dailyLimit,
      used24h: active.length,
      remaining24h: Math.max(0, dailyLimit - active.length),
      selfLookupExempt: false,
    },
  };
}

export function tagLastQuotaHitWithHandle(callerKey: string | null, handleToken: string): void {
  const effectiveKey = callerKey && callerKey.trim() ? callerKey.trim() : "ip:anon";
  const entries = standingQuotaStore.get(effectiveKey);
  if (Array.isArray(entries) && entries.length > 0) {
    entries[entries.length - 1].handleTarget = handleToken;
  }
}

export function isHandleMissThrottled(ipKey: string, now = Date.now()): boolean {
  const effectiveKey = ipKey && ipKey.trim() ? ipKey.trim() : "ip:anon";
  const recent = (handleMissStore.get(effectiveKey) ?? []).filter(
    (ts) => now - ts < HANDLE_MISS_WINDOW_MS,
  );
  if (recent.length > 0) handleMissStore.set(effectiveKey, recent);
  else handleMissStore.delete(effectiveKey);
  return recent.length >= MAX_HANDLE_MISSES_PER_WINDOW;
}

export function recordHandleMiss(ipKey: string, now = Date.now()): void {
  const effectiveKey = ipKey && ipKey.trim() ? ipKey.trim() : "ip:anon";
  const prev = (handleMissStore.get(effectiveKey) ?? []).filter(
    (ts) => now - ts < HANDLE_MISS_WINDOW_MS,
  );
  if (handleMissStore.size >= MAX_QUOTA_KEYS && !handleMissStore.has(effectiveKey)) {
    const oldest = handleMissStore.keys().next().value;
    if (oldest !== undefined) handleMissStore.delete(oldest);
  }
  handleMissStore.set(effectiveKey, [...prev, now]);
}

export function evaluateStandingQuota({
  callerKey,
  targetLower,
  requesterTier,
  selfLookupExempt,
  now = Date.now(),
}: {
  callerKey: string | null;
  targetLower: string;
  requesterTier: StandingQuotaTier;
  selfLookupExempt: boolean;
  now?: number;
}): { blocked: boolean; quota: StandingQuotaStatus } {
  const dailyLimit = DAILY_LOOKUP_LIMITS[requesterTier] ?? DAILY_LOOKUP_LIMITS.open_guest;
  const effectiveKey = callerKey && callerKey.trim() ? callerKey.trim() : "ip:anon";

  const prev = standingQuotaStore.get(effectiveKey) ?? [];
  const active = prev.filter((hit) => now - hit.ts < QUOTA_WINDOW_MS);

  if (selfLookupExempt) {
    standingQuotaStore.set(effectiveKey, active);
    return {
      blocked: false,
      quota: {
        model: "zero_paywall_hbs_give_and_take",
        requesterTier,
        dailyLimit,
        used24h: active.length,
        remaining24h: Math.max(0, dailyLimit - active.length),
        selfLookupExempt: true,
      },
    };
  }

  const deduped = active.some(
    (hit) => hit.target === targetLower && now - hit.ts < DEDUPE_WINDOW_MS,
  );
  if (deduped) {
    standingQuotaStore.set(effectiveKey, active);
    return {
      blocked: false,
      quota: {
        model: "zero_paywall_hbs_give_and_take",
        requesterTier,
        dailyLimit,
        used24h: active.length,
        remaining24h: Math.max(0, dailyLimit - active.length),
        selfLookupExempt: false,
      },
    };
  }

  if (active.length >= dailyLimit) {
    standingQuotaStore.set(effectiveKey, active);
    return {
      blocked: true,
      quota: {
        model: "zero_paywall_hbs_give_and_take",
        requesterTier,
        dailyLimit,
        used24h: active.length,
        remaining24h: 0,
        selfLookupExempt: false,
      },
    };
  }

  if (standingQuotaStore.size >= MAX_QUOTA_KEYS && !standingQuotaStore.has(effectiveKey)) {
    const oldest = standingQuotaStore.keys().next().value;
    if (oldest) standingQuotaStore.delete(oldest);
  }
  const next: QuotaEntry[] = [...active, { ts: now, target: targetLower }];
  standingQuotaStore.set(effectiveKey, next);
  return {
    blocked: false,
    quota: {
      model: "zero_paywall_hbs_give_and_take",
      requesterTier,
      dailyLimit,
      used24h: next.length,
      remaining24h: Math.max(0, dailyLimit - next.length),
      selfLookupExempt: false,
    },
  };
}

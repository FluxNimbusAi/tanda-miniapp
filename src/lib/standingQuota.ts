// HBS Give-and-Take daily lookup allowance tracker (zero paywalls).
// Open guests get 15 checks/day; connected wallets scale cleanly across B1..B5
// (40..2,500 checks/day) while own-wallet self-checks stay unlimited.

const QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEDUPE_WINDOW_MS = 30_000;
const MAX_QUOTA_KEYS = 2048;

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

const standingQuotaStore = new Map<string, Array<{ ts: number; target: string }>>();

export function resetStandingQuotaForTests(): void {
  standingQuotaStore.clear();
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

  if (!callerKey) {
    return {
      blocked: false,
      quota: {
        model: "zero_paywall_hbs_give_and_take",
        requesterTier,
        dailyLimit,
        used24h: 0,
        remaining24h: dailyLimit,
        selfLookupExempt,
      },
    };
  }

  const prev = standingQuotaStore.get(callerKey) ?? [];
  const active = prev.filter((hit) => now - hit.ts < QUOTA_WINDOW_MS);

  if (selfLookupExempt) {
    standingQuotaStore.set(callerKey, active);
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
    standingQuotaStore.set(callerKey, active);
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
    standingQuotaStore.set(callerKey, active);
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

  if (standingQuotaStore.size >= MAX_QUOTA_KEYS && !standingQuotaStore.has(callerKey)) {
    const oldest = standingQuotaStore.keys().next().value;
    if (oldest) standingQuotaStore.delete(oldest);
  }
  const next = [...active, { ts: now, target: targetLower }];
  standingQuotaStore.set(callerKey, next);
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

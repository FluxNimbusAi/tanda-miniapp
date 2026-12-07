// PHASE 1C (Guru realignment, thread 52402) — the direct chain-plane layer.
// ONE home for the trust envelope every data payload must carry:
//   {chainId, blockNumber, indexedAt}
// plus the pure helpers the UI needs to fail CLOSED: staleness judgement and
// the MAX_HOLD refund-door countdown. No viem reads live here (chainBill owns
// those) — this module is arithmetic + shape so it goldens under node --test.
//
// Lineage law (billPhase, nudgeStatus): never invent a deadline the contract
// cannot prove. max_hold=0 (legacy W5 lineage) renders null, not a countdown.

export type PlaneFields = {
  chainId: number;
  /** Chain block the payload was read at; null = plane degraded/unknown. */
  blockNumber: number | null;
  /** ISO-8601 time the read was indexed. null = unknowable. */
  indexedAt: string | null;
};

/** A payload older than this on a live-ticking screen is stale. */
export const STALE_AFTER_SEC = 90;

export function planeEnvelope(o: {
  chainId: number;
  blockNumber: number | null;
  /** Block timestamp (unix sec) when known; else read time. */
  blockTimeSec?: number | null;
  atSec?: number;
}): PlaneFields {
  const at = o.atSec ?? Math.floor(Date.now() / 1000);
  const sec = o.blockTimeSec ?? at;
  return {
    chainId: o.chainId,
    blockNumber: o.blockNumber,
    indexedAt: new Date(sec * 1000).toISOString(),
  };
}

/** Envelope stamped on a degraded/absent-plane answer: chainId honest, the
 *  rest null — a null blockNumber is itself the fail-closed signal. */
export function planeDegraded(chainId: number, atSec?: number): PlaneFields {
  return planeEnvelope({ chainId, blockNumber: null, atSec });
}

export function isStale(
  f: Partial<PlaneFields> | null | undefined,
  nowSec: number,
): boolean {
  if (!f || f.blockNumber == null || !f.indexedAt) return true;
  const indexed = Math.floor(Date.parse(f.indexedAt) / 1000);
  if (Number.isNaN(indexed)) return true;
  const age = nowSec - indexed;
  return age < 0 || age > STALE_AFTER_SEC;
}

export type HoldCountdown =
  | { kind: 'countdown'; remainingSec: number }
  | { kind: 'open' };

/** MAX_HOLD expiry state from the bill-status envelope fields: door counts
 *  down to initiated_at+max_hold, then stays open until refund/settle. */
export function holdCountdown(
  s: {
    initiated_at?: number | null;
    max_hold?: number | null;
    expires_at?: number | null;
    settled?: boolean;
    refunded?: boolean;
  },
  nowSec: number,
): HoldCountdown | null {
  if (s.settled || s.refunded) return null;
  if (!nowSec || nowSec <= 0) return null;
  if (!s.initiated_at) {
    // W12B (Harley kill-pass): uninitiated bill with on-chain expiry (D1) —
    // countdown to the refund window opens via expires_at so the BillScreen
    // 1-tap refundExpired lane is never hidden for a not-yet-initiated seat.
    if (!s.expires_at || s.expires_at <= 0) return null;
    return s.expires_at > nowSec
      ? { kind: 'countdown', remainingSec: s.expires_at - nowSec }
      : { kind: 'open' };
  }
  if (!s.max_hold || s.max_hold <= 0) return null;
  const remaining = s.initiated_at + s.max_hold - nowSec;
  return remaining > 0 ? { kind: 'countdown', remainingSec: remaining } : { kind: 'open' };
}

/** H:MM:SS ticker text (tabular). */
export function formatHoldClock(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

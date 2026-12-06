"use client";

// UX-AUDIT-MOBILE (t_0adaff46) P1: the public /bill/[address] page used to
// sit on "loading trail from the indexer…" forever when the indexer was
// cold. Now: skeleton rhythm first, honest timeout copy + retry after 8s.
// Pure display component — zero coupling to src/lib/world or TxLane; the
// P0 indexer health fix stays in Nimbus's infra lane.
import { useEffect, useState } from "react";

const TIMEOUT_MS = 8000;

export function TrailPending({ onRetry, resolved = false }: { onRetry?: () => void; resolved?: boolean }) {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    // #269: once the trail data has rendered (bill settled/indexed), this
    // component must never paint skeleton again — eternal skeleton law.
    if (resolved) return;
    const t = setTimeout(() => setTimedOut(true), TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [resolved]);

  if (resolved) return null;

  if (!timedOut) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">loading trail from the indexer…</span>
        <div aria-hidden="true" data-testid="trail-skeleton-0" className="h-4 w-2/3 animate-pulse rounded bg-neutral-800" />
        <div aria-hidden="true" data-testid="trail-skeleton-1" className="h-4 w-1/2 animate-pulse rounded bg-neutral-800" />
        <div aria-hidden="true" data-testid="trail-skeleton-2" className="h-4 w-3/5 animate-pulse rounded bg-neutral-800" />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2" role="alert">
      <p className="text-sm opacity-70" data-testid="trail-timeout">trail unavailable — retry</p>
      <button
        type="button"
        data-testid="trail-retry"
        onClick={() => (onRetry ? onRetry() : window.location.reload())}
        className="rounded-lg border border-neutral-600 px-3 py-1.5 text-xs text-neutral-100 active:opacity-70"
      >
        Retry
      </button>
    </div>
  );
}

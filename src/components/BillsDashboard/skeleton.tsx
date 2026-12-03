"use client";

// dp2 (#89): loading paints the card rhythm (skeleton > spinner). Keeps the
// dp-era contract: data-testid bills-loading + role=status + the exact
// screen-reader line, so older assertions stay green while the visual upgrades.
export function BillCardSkeleton() {
  return (
    <div
      data-testid="bills-loading"
      role="status"
      aria-busy="true"
      className="flex flex-col gap-2"
    >
      <span className="sr-only">Loading your bills…</span>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="flex items-center justify-between">
            <div className="h-4 w-28 animate-pulse rounded bg-white/10" />
            <div className="h-4 w-14 animate-pulse rounded-full bg-white/10" />
          </div>
          <div className="mt-2 h-3 w-20 animate-pulse rounded bg-white/10" />
        </div>
      ))}
    </div>
  );
}

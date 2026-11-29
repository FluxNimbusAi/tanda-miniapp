// dp2 (#89): skeleton loading for the bills list — ui-kit card rhythm (same
// shell geometry as a real bill row) pulsing in place so the layout never
// jumps when data lands. Decorative: aria-hidden rows inside the parent
// role="status" region; the honest "Loading your bills…" copy stays sr-only.
export function BillCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <div
      aria-hidden="true"
      data-testid={`bill-skeleton-${index}`}
      className="animate-pulse rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between">
        <div className="h-4 w-28 rounded-md bg-slate-600/40" />
        <div className="h-4 w-16 rounded-full bg-slate-600/40" />
      </div>
      <div className="mt-3 h-5 w-24 rounded-md bg-slate-600/30" />
    </div>
  );
}

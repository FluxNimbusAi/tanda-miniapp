"use client";

// dp2 (#89): ledger summary chips for Tab 1. Signal law: blue = money only,
// counts stay neutral; every figure is tabular-nums. Pure presentational —
// the dashboard derives the numbers so the chips never invent semantics.
export type StatChipsProps = {
  open: number;
  claimable: number;
  escrowUsdc: string;
};

export function StatChips({ open, claimable, escrowUsdc }: StatChipsProps) {
  return (
    <div className="flex flex-wrap gap-2" data-testid="stat-chips" aria-label="Ledger summary">
      <span
        data-testid="stat-open"
        className="inline-flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-900 px-3 py-1 text-2xs font-semibold text-neutral-300"
      >
        <span className="text-slate-400">Open</span>
        <span className="tabular-nums">{open}</span>
      </span>
      <span
        data-testid="stat-claimable"
        className="inline-flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-900 px-3 py-1 text-2xs font-semibold text-neutral-300"
      >
        <span className="text-slate-400">Claimable</span>
        <span className="tabular-nums">{claimable}</span>
      </span>
      <span
        data-testid="stat-escrow"
        className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-neutral-900 px-3 py-1 text-2xs font-semibold text-sky-500"
      >
        <span className="text-slate-400">In escrow</span>
        <span className="tabular-nums">{`${escrowUsdc} USDC`}</span>
      </span>
    </div>
  );
}

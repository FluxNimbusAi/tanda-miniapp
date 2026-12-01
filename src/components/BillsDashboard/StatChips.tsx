// dp2 (#89): stat chips — at-a-glance portfolio summary above the bill groups.
// Signal law: money figure (USDC total) is the one blue accent (sky-500) with
// tabular-nums; count chips stay muted slate. Chip strings render as single
// template literals (testing-library getByText fails on split JSX nodes).
import { summarize, type BillRow } from "./model";

const CHIP =
  "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-micro text-slate-400";

export function StatChips({ bills }: { bills: BillRow[] }) {
  const s = summarize(bills);
  return (
    <div data-testid="bills-stats" className="flex flex-wrap gap-2">
      <span data-testid="stat-chip-active" className={CHIP}>
        {`Active ${s.active}`}
      </span>
      <span data-testid="stat-chip-claimable" className={CHIP}>
        {`Claimable ${s.claimable}`}
      </span>
      <span
        data-testid="stat-chip-total"
        className={`${CHIP} font-semibold text-sky-500 tabular-nums`}
      >
        {`Total ${s.totalUsdc} USDC`}
      </span>
    </div>
  );
}

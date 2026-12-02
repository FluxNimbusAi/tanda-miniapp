// L1b SELECTOR LAW (Milestone 1, owner directive 2026-12-01): one selector
// sorts, one slice windows, one source feeds rows AND census. "Latest 5" must
// mean NEWEST 5 - never lowest-hex 5, never insertion order. Pure module:
// imported by the Explorer UI and by feedSelector.golden.test.ts alike, so CI
// tests the exact code the screen runs (no frozen-photograph assertions).

/** Chronological key for any feed row, descending across known schemas. */
export const feedSortKey = (r: unknown): number => {
  const o = (r ?? {}) as Record<string, unknown>;
  for (const k of ["block", "block_number", "created_block", "created_at", "settled_at", "fully_confirmed_at", "timestamp", "ts", "settlement_id", "id"]) {
    const v = o[k];
    const n = typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? Date.parse(v) / 1000 : Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
};

/** Newest-first by the shared key; stable for equal keys (insertion order kept). */
export const newestFirst = <T,>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) => feedSortKey(b) - feedSortKey(a));

/** The FIFO window law: SORT FIRST, then take the newest n. Never slice a raw array. */
export const fifoWindow = <T,>(rows: readonly T[], n = 5): T[] => newestFirst(rows).slice(0, n);

/**
 * One call, one source: returns the windowed rows and the honest census
 * computed from the SAME array the rows came from. The header can no longer
 * disagree with the list, because there is no second array to disagree with.
 */
export const feedView = <T,>(rows: readonly T[] | null | undefined, n = 5) => {
  const all = newestFirst(rows ?? []);
  return { shown: all.slice(0, n), total: all.length, capped: all.length > n };
};

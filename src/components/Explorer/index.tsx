"use client";
// W2.5-3 (t_14b21fee): Read-Only Live Explorer — the browser-facing product
// view for GitHub visitors (owner brief + Flux rank4). Reads ONLY through the
// app's own auth-free GET routes, which proxy the :8096 canonical indexer:
//   GET /api/live-status           -> indexer /health pipeline counts
//   GET /api/settlements?bill=&page= -> PR #22 settlement summaries +
//                                       bill lifecycle event ledger (SR-003 F12)
//   GET /api/seat-grants?bill=       -> verified-seat roster count
// HARD INVARIANTS (golden-pinned in ModeGate/__tests__):
//   1. Zero wallet affordances: no AuthButton, no Verify, no Pay/Transaction,
//      no MiniKit command — nothing that could transact.
//   2. GET-only network: this component never issues a mutating request.
//   3. Degrade, never error: indexer down -> offline chips + friendly copy.
// KAIZEN-8 (t_59d90ce4) degrade ladder: live -> LAST-KNOWN-GOOD (warm server
// cache replay, then a 24h-ttl browser snapshot) -> offline. Public visitors
// no longer see indexer:offline merely because the edge cannot dial loopback.
import Link from "next/link";
import { CHAIN } from "@/config/chainProfile";
import { feedView, newestFirst } from "@/lib/feedSelector";
// PHASE 2A §3.5: the retired formatUnits6 delegate is replaced by the single
// canonical formatter (formatUnits at bill.decimals) — settlementVector keeps
// formatUnits6 for its own pinned micro-USDC vector lane only.
import {
  DEFAULT_DECIMALS,
  billDecimals,
  billTokenLabel,
  tokenAmount,
} from "@/lib/tokenFormat";
import { CONFIG } from "@/lib/config";
import { useCallback, useEffect, useState } from "react";
import { loadSnapshot } from "@/lib/snapshot";
import { billRows, settlementRows, type SnapshotSettlementRow } from "@/lib/snapshot-view";
import type { Snapshot as ChainSnapshot } from "@/lib/snapshot";

type LiveStatus = {
  indexed?: boolean;
  chain_id?: number;
  bills_indexed?: number;
  bills_resolved?: number;
  seat_grants?: number;
  settlements?: number;
  verifications?: number;
  note?: string;
  // KAIZEN-8 ladder tags from /api/live-status.
  source?: 'live' | 'cache' | 'chain';
  as_of?: number;
  stale?: boolean;
};
type Feed = {
  bill?: string;
  total_settlements?: number;
  total_events?: number;
  settlements?: Record<string, unknown>[];
  events?: Record<string, unknown>[];
  indexed?: boolean;
};
type Grants = { grants?: Record<string, { verified_at?: number }> };

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

// KAIZEN-8 last-known-good snapshot: browsers remember the last LIVE status
// strip, because public deploys run on ephemeral edge instances whose warm
// cache may be cold on a visitor's hit. TTL-bounded; junk/expired entries
// read as 'no snapshot' so the honest offline label still applies.
const SNAP_KEY = "tanda.explorer.live-snapshot.v1";
const SNAP_MAX_AGE_S = 24 * 3600;
type Snapshot = { body: LiveStatus; savedAt: number };
const readSnapshot = (): Snapshot | null => {
  try {
    const raw = window.localStorage.getItem(SNAP_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw) as Snapshot;
    if (!snap || !snap.body || snap.body.indexed !== true) return null;
    const age = Math.floor(Date.now() / 1000) - Number(snap.savedAt);
    if (!Number.isFinite(age) || age < 0 || age > SNAP_MAX_AGE_S) return null;
    return { body: snap.body, savedAt: Number(snap.savedAt) };
  } catch {
    return null; // storage disabled or poisoned payload -> first visit
  }
};
const writeSnapshot = (body: LiveStatus): number => {
  const savedAt = Math.floor(Date.now() / 1000);
  try {
    window.localStorage.setItem(SNAP_KEY, JSON.stringify({ body, savedAt }));
  } catch {
    /* private mode: the snapshot is a bonus, never a dependency */
  }
  return savedAt;
};

// UX-CRAFT (t_7exp0001) + L1b LAW (M1): the FIFO window sorts by the shared
// chronological key BEFORE slicing. Single selector module feeds rows AND the
// census — one source, so the screen cannot argue with itself. @/lib/feedSelector.
// PHASE 2A §3.5 + QUALITY WAVE 1 (I4): VERIFIED FIXED — no /1e6 float remains.
// The decorative-zero bug died by delegating to the canonical formatter, now
// generalized: formatUnits(units, bill.decimals) with the dot-guard trim, so a
// 18-dec WLD row prints exact and "100" never trims to "1".
const fmtUSDC = (units: unknown, decimals = DEFAULT_DECIMALS, symbol = "USDC"): string => {
  const raw = tokenAmount(units, decimals);
  if (raw === null) return "—";
  const trimmed = raw.includes(".") ? raw.replace(/0+$/, "").replace(/\.$/, "") : raw; // 12.500000 -> 12.5 ; 100.000000 -> 100 ; 100 -> 100 (no-dot path never trims)
  return `${trimmed} ${symbol}`;
};
// OWNER CHROME AUDIT (thread 52402, 2026-12-04): money prints with at least two
// decimals — "0.1 USDC" reads like a typo next to "0.20 WLD". Same canonical
// value, padded display only; fail-closed em-dash path untouched.
const fmtMoney = (units: unknown, decimals = DEFAULT_DECIMALS, symbol = "USDC"): string => {
  const s = fmtUSDC(units, decimals, symbol);
  if (s === "—") return s;
  const i = s.lastIndexOf(" ");
  const num = s.slice(0, i);
  const sym = s.slice(i); // keeps the leading space incl. 'WLD' symbols
  const [int, frac = ""] = num.split(".");
  return `${int}.${frac.padEnd(2, "0")}${sym}`;
};
const short = (v: unknown): string => {
  const s = String(v ?? "");
  return s.length > 16 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s || "—";
};
// KAIZEN-8 caption for cached states: locale time, minute precision.
const fmtAsOf = (sec: number): string =>
  new Date(sec * 1000).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
// GATE-UX (t_e2e1f9a1): age makes silent walker/deploy staleness visible —
// "37m ago" cannot lie the way a bare timestamp can.
const fmtAge = (sec: number): string => {
  const mins = Math.max(0, Math.round((Date.now() - sec * 1000) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return hrs < 24 ? `${hrs}h ago` : `${Math.round(hrs / 24)}d ago`;
};
// t_0d3f52aa: snapshot-sourced row labels state their age bound — a stranger
// never reads yesterday's snapshot as now. #247 DEFECT-2: the old bounded-clock
// developer tag was replaced by fmtAge's human relative age.
// SR-003 precedence (golden contract in src/app/settlements):
// refunded > executed > fully_confirmed > initiated.
const deriveStatus = (r: Record<string, unknown>): string => {
  if (Number(r.refunded ?? 0) > 0) return "refunded";
  if (r.tx_hash) return "executed";
  if (r.fully_confirmed_at) return "fully_confirmed";
  return "initiated";
};

// L1b: the literal census WAS a second source (7/5/3 hardcoded, drifting from
// the rows actually rendered). #247 DEFECT-2 (owner phone walkthrough 12-03):
// the literal seed stats are GONE — every header fallback now derives from
// the SAME arrays the list below renders (feedView law extended to the
// chips): when no live read answers, the header cannot disagree with the
// list because there is no second number left to disagree with.

const Chip = ({ label, value }: { label: string; value: string }) => (
  <span className="rounded-full border px-3 py-1">
    {label}: <strong>{value}</strong>
  </span>
);

export const LiveExplorer = () => {
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [bill, setBill] = useState("");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [seatCount, setSeatCount] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [showAllBills, setShowAllBills] = useState(false);
  // Fix-2 (t_f2c0b2e6): the real seed snapshot — 7 bills / 5 settlements —
  // served through the chain rung (loadSnapshot: proxy first, GitHub snapshots
  // branch fallback). Rendered as static rows when no live read is available.
  const [seedRows, setSeedRows] = useState<Array<{ bill_id: string; status: string }> | null>(null);
  const [seedSettlements, setSeedSettlements] = useState<SnapshotSettlementRow[] | null>(null);
  // t_0d3f52aa: snapshot build time (epoch secs; 0 = builder shipped no
  // parseable generated_at — the bounded tag still renders, just unpinned).
  const [seedStamp, setSeedStamp] = useState<number | null>(null);

  // OWNER CHROME AUDIT: `retries` drives the probe backoff; its old consumer
  // (the 'reconnecting…' chip) is gone, so only the setter remains in use.
  const [, setRetries] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const probe = (attempt: number) => {
      fetch("/api/live-status")
        .then((r) => r.json())
        .then((b: LiveStatus) => {
          if (!alive) return;
          setStatus(b);
          if (b.indexed) {
            // Fresh live read: remember it for later edge-cache misses.
            setSnapshot({ body: b, savedAt: writeSnapshot(b) });
            setRetries(0);
          } else {
            // Degraded answer: fall to whatever the browser last saw live.
            const snap = readSnapshot();
            setSnapshot(snap);
            // P0 (t_0adaff46): a first-time visitor must not be pinned to
            // "offline" by one transient edge miss — bounded backoff retries.
            if (!snap && attempt < 3) {
              timer = setTimeout(() => probe(attempt + 1), 4000 + attempt * 4000);
              setRetries(attempt + 1);
            }
          }
        })
        .catch(() => {
          if (!alive) return;
          setStatus({ indexed: false });
          const snap = readSnapshot();
          setSnapshot(snap);
          if (!snap && attempt < 3) {
            timer = setTimeout(() => probe(attempt + 1), 4000 + attempt * 4000);
            setRetries(attempt + 1);
          }
        });
    };
    probe(1);
    void loadSnapshot().then((snap: ChainSnapshot | null) => {
      if (!alive || !snap) return;
      setSeedRows(billRows(snap));
      setSeedSettlements(settlementRows(snap));
      const g = Date.parse(snap.generated_at);
      setSeedStamp(Number.isNaN(g) ? 0 : Math.round(g / 1000));
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const lookup = useCallback(async (addr: string) => {
    const a = addr.toLowerCase();
    if (!ADDR_RE.test(a)) {
      setError("Bill address must be 0x + 40 hex characters.");
      setFeed(null);
      setSeatCount(null);
      return;
    }
    setError("");
    setPending(true);
    try {
      const [f, g] = (await Promise.all([
        fetch(`/api/settlements?bill=${a}&page=1`).then((r) => r.json()),
        fetch(`/api/seat-grants?bill=${a}`).then((r) => r.json()),
      ])) as [Feed, Grants];
      setFeed(f);
      setSeatCount(Object.keys(g.grants ?? {}).length);
    } catch {
      setError("Ledger read unavailable — try again shortly.");
    } finally {
      setPending(false);
    }
  }, []);

  // L1b single-selector: rows and the census below come from the SAME
  // feedView() result — total is the full sorted length, shown is the window.
  const settlementView = feedView(feed?.settlements);
  // PHASE 2A §3.5: the feed's own core.token (chain rung payload) sets the
  // bill decimals + label for every amount rendered from this feed.
  const feedBill = (feed as { core?: { token?: string | null } } | null)?.core ?? null;
  const feedDec = billDecimals(feedBill);
  const feedSym = billTokenLabel(feedBill);
  const money = (u: unknown) => fmtMoney(u, feedDec, feedSym);
  // P0-480-FIX (Flux 2026-12-04): settlement rows carry their OWN token from the
  // snapshot. The card-level `money` formats every child with the feed token — a
  // WLD settlement under a USDC-context feed printed raw base units
  // ("200000000000 USDC settled" for 0.2 WLD). Per-row resolution through the
  // same canonical formatter; unknown tokens fail closed exactly like before.
  const moneyOf = (u: unknown, token?: string | null) => {
    const src = token ? { token } : null;
    return fmtMoney(u, billDecimals(src), billTokenLabel(src));
  };
  const eventView = feedView(feed?.events);
  const rows = settlementView.shown;
  const events = eventView.shown;
  // KAIZEN-8 ladder: live -> last-known-good (server warm cache first, then
  // browser snapshot) -> offline. Cached rows always carry their timestamp.
  const cached =
    status !== null && !status.indexed
      ? status.source === "cache" && typeof status.as_of === "number"
        ? { body: status as LiveStatus, stamp: status.as_of }
        : snapshot
          ? { body: snapshot.body, stamp: snapshot.savedAt }
          : null
      : null;
  // OWNER CHROME AUDIT (thread 52402): the 7-chip dev strip is gone — degraded
  // state still surfaces via `data` (em-dash chips) and the stale caption below,
  // so the old indexerState/resolvedTotal locals are dead weight. Lint-clean.
  const data = cached && !status?.indexed ? cached.body : status;
  // #247 DEFECT-2 (owner 12-03): header numbers resolve live first, then the
  // SAME seed arrays the list below renders — never an invented constant, and
  // never a number the rendered rows cannot reproduce. Unknown renders as an
  // honest em-dash instead of a stale literal.
  const seedBillsTotal = seedRows?.length ?? null;
  const seedSettlementsTotal = seedSettlements?.length ?? null;
  // CUMULATIVE-MAX law (owner 12-04 addendum, double-implemented server-side in
  // live-status + here): the chain probe scans a rolling window; bills older than
  // it must never erase the snapshot's known total. 5-of-5 even when the window
  // reads 0 fresh clones. resolvedTotal chip retired with the 7-chip strip.
  const billsTotal = data?.bills_indexed != null || seedBillsTotal != null
    ? Math.max(data?.bills_indexed ?? 0, seedBillsTotal ?? 0)
    : undefined;
  const settlementsTotal = data?.settlements ?? seedSettlementsTotal;
  const chip = (v: number | null | undefined): string =>
    v === null || v === undefined || Number.isNaN(v) ? "—" : String(v);
  // The 'Recent ledger' window the visitor actually counts — the heading below
  // reports THIS length (shown), not the full array (total lives in billsTotal).
  const defaultRecent = seedRows ? newestFirst(seedRows).slice(0, 5) : null;
  const recentBills = showAllBills && seedRows ? newestFirst(seedRows) : defaultRecent;
  // t_0d3f52aa: bound tag for every snapshot-sourced row label (#193 law on the
  // time axis). #247 DEFECT-2: the old developer clock tag is gone — human
  // relative age, same bounded truth.
  const seedAgeTag =
    seedStamp === null
      ? ""
      : seedStamp === 0
        ? "from the ledger build"
        : `updated ${fmtAge(seedStamp)}`;

  return (
    <main className="mx-auto flex w-full flex-col gap-6 px-6 py-10 pb-28">
      <header className="grid gap-1">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-500">
          TandaBill · read-only live explorer
        </p>
        <h1
          className="font-semibold"
          style={{ fontSize: "clamp(1.5rem, 6vw, 2.1rem)", lineHeight: 1.15 }}
        >
          Funded means funded. Watch it happen.
        </h1>
        {/* §5 copy law: "Verified World Chain receipts." + clean relative
            time. The numeric chain id and the decode-strategy jargon lines are
            gone; the status chips below carry the same truth in plain words. */}
        <p className="text-sm opacity-85">
          Verified {CHAIN.displayName} receipts.{" "}
          {status?.indexed
            ? "Live on World Chain."
            : cached
              ? `Updated ${fmtAge(cached.stamp)}.`
              : "Refreshed as reads land."}{" "}
          No wallet, no login. Receipts only.
        </p>
      </header>

      <section
        aria-label="Ledger status"
        className="flex flex-wrap gap-2 text-xs"
      >
        {/* OWNER CHROME AUDIT (thread 52402): seven dev chips read like a status
            page; the visitor needs three facts. Degraded state still surfaces as
            an honest em-dash, and the stale/as-of caption below is untouched. */}
        <Chip label="World Chain" value={chip(data?.chain_id ?? CHAIN.chainId)} />
        <Chip label="bills" value={chip(billsTotal)} />
        <Chip label="settled" value={chip(settlementsTotal)} />
      </section>

      {cached && (
        <p className="text-xs opacity-70">
          The live ledger read could not be reached — numbers above are the
          last known-good snapshot from {fmtAsOf(cached.stamp)}.
        </p>
      )}

      {/* UX-CRAFT (t_7exp0001): CTA anchors cleanly at the bottom of the page
          flow — in external browsers a bare inline form overlapped rows; the
          sticky-bottom shape keeps it anchored without floating. */}
      <form
        className="sticky bottom-0 z-10 flex flex-col gap-2 bg-[#0a0b10] py-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void lookup(bill);
        }}
      >
        <input
          aria-label="Bill address"
          value={bill}
          onChange={(e) => setBill(e.target.value)}
          placeholder="0x… bill contract address"
          className="w-full rounded-lg border px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={pending}
          data-cta
          className="whitespace-nowrap rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-[#0a0b10] disabled:opacity-40"
        >
          {pending ? "Loading…" : "Find a bill"}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      {feed && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">
            Settlements for {short(feed.bill)}
          </h2>
          <p className="text-xs opacity-60">
            {settlementView.total} settlement{settlementView.total === 1 ? "" : "s"}{settlementView.capped ? ` — showing newest ${rows.length}` : ""} ·{" "}
            {eventView.total} lifecycle event(s){eventView.capped ? ` — showing newest ${events.length}` : ""}
            {seatCount !== null && ` · ${seatCount} verified seat(s)`}
          </p>
          {rows.length === 0 && (
            <p className="text-sm opacity-85">
              No settlements recorded for this bill yet — the ledger stays empty
              until funds move.
            </p>
          )}
          {rows.map((r, i) => (
            <article
              key={String(r.settlement_id ?? i)}
              className="grid gap-1 rounded-xl border p-4 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">
                  Settlement {String(r.settlement_id ?? i)}
                </p>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold">
                  {deriveStatus(r)}
                </span>
              </div>
              <p className="tabular-nums">
                Total escrowed: {money(r.total_amount)}
              </p>
              {r.tx_hash ? <p className="font-mono">Execute tx: <a href={`${CONFIG.chains.explorerTxBase}${String(r.tx_hash)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-1 !underline decoration-sky-500/50 underline-offset-2 text-sky-500 hover:underline">{short(r.tx_hash)}</a></p> : null}
              {r.claimed_count !== undefined && (
                <p className="tabular-nums">
                  Claimed: {String(r.claimed_count)} seat(s) ·{" "}
                  {money(r.claimed_amount)}
                </p>
              )}
            </article>
          ))}
        </section>
      )}

      {events.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-lg font-semibold">Bill lifecycle readback</h2>
          <ol className="grid gap-1 text-xs">
            {events.map((ev, i) => (
              <li key={i} className="flex flex-wrap gap-2">
                <span className="tabular-nums opacity-60">#{i + 1}</span>
                <span className="font-semibold">{String(ev.event)}</span>
                <span className="tabular-nums opacity-70">
                  block {String(ev.block)}
                  {ev.seat_id != null ? ` · seat ${String(ev.seat_id)}` : ""}
                  {ev.amount != null ? ` · ${money(ev.amount)}` : ""} · tx{" "}
                  {short(ev.tx_hash)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* DEF-4 [t_1d9b5038]: World mini-app rule — no footer element; the
          read-only disclaimer lives inline at the end of the page flow. */}
      {recentBills && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">
            Recent activity · showing {recentBills.length} of {billsTotal ?? recentBills.length} bills · {settlementsTotal ?? seedSettlements?.length ?? 0} settlements
          </h2>
          <p className="text-xs opacity-60">
            The real ledger on {CHAIN.displayName}. Each card shows what
            settled, how many seats moved, and how fresh this read is.
          </p>
          {/* M4.5 (owner 12-02): cards lead with HUMAN context — what settled,
              how many seats, which state — hex is the receipt ref, never the
              headline. Settlements group under their parent bill; a bill with
              no settlement rows says so honestly (no invented amounts). */}
          <ol className="grid gap-2 text-xs">
            {recentBills.map((row) => {
              const kids = newestFirst(
                (seedSettlements ?? []).filter(
                  (s) => String(s.bill_id ?? "").toLowerCase() === row.bill_id,
                ),
              );
              // P0-480-FIX: card headline aggregates in the PARENT BILL's token —
              // summing base units across tokens was never honest; each row now
              // formats through its own token via moneyOf.
              const settled = kids.reduce((a, k) => a + Number(k.amount_units || 0), 0);
              const cardToken = kids[0]?.token ?? null;
              // OWNER CHROME AUDIT: fully-claimed executed cards say 'Paid out'
              // (settled >= total when both are known), else the honest 'executed'.
              const fullyClaimed = kids.some(
                (k) =>
                  typeof k.claimed_amount === "number" &&
                  typeof k.total_amount === "number" &&
                  k.total_amount > 0 &&
                  Number(k.claimed_amount) >= Number(k.total_amount),
              );
              const executedHere = row.status === "executed" && settled > 0;
              const pillText = executedHere
                ? fullyClaimed
                  ? "Paid out"
                  : "executed"
                : row.status === "executed"
                  ? "awaiting settlement"
                  : row.status === "refunded"
                    ? "72h self-rescue"
                    : row.status === "expired_unfunded"
                      ? "expired draft"
                      : row.status;
              return (
                <li key={row.bill_id} data-bill-row className="rounded-xl border border-[var(--color-surface-2)] bg-[var(--color-surface-2)]/40">
                  <Link href={`/bills/${row.bill_id}`} className="flex min-h-[44px] flex-wrap items-center gap-2 px-3 py-2">
                    <span data-bill-amount className="text-sm font-semibold text-neutral-100">
                      {settled > 0
                        ? moneyOf(settled, cardToken)
                        : row.status === "refunded"
                          ? "Refunded via 72h self-rescue ✓"
                          : row.status === "expired_unfunded"
                            ? "Expired $0.00 draft ✓"
                            : "Awaiting settlement"}
                    </span>
                    <span data-status-pill className={`rounded-full px-2 py-0.5 text-xs font-semibold ${executedHere ? "bg-[var(--color-emerald-500)]/15 text-[var(--color-emerald-500)]" : "bg-[var(--color-sky-500)]/15 text-[var(--color-sky-500)]"}`}>{pillText}</span>
                    {seedAgeTag && (
                      <span data-cache-age className="text-[10px] tabular-nums opacity-60">{seedAgeTag}</span>
                    )}
                    <span className="w-full font-mono text-[10px] opacity-50">{short(row.bill_id)} · {kids.length === 1 ? "1 settlement" : `${kids.length} settlements`} ↴</span>
                  </Link>
                  {kids.length > 0 && (
                    <ol className="grid gap-1 border-t border-[var(--color-surface-2)] px-3 py-2">
                      {kids.slice(0, 3).map((k) => (
                        <li key={k.tx_hash} data-settlement-row className="flex min-h-[44px] flex-wrap items-center gap-2 tabular-nums">
                          <span className="font-semibold">{moneyOf(k.amount_units, k.token)} settled</span>
                          <a href={CONFIG.chains.explorerTxBase + k.tx_hash} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono !underline decoration-sky-500/50 underline-offset-2">{short(k.tx_hash)} on Worldscan →</a>
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              );
            })}
          </ol>
          {(seedRows?.length ?? 0) > 5 && (
            <button
              type="button"
              data-testid="explorer-toggle-all"
              onClick={() => setShowAllBills((prev) => !prev)}
              className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--color-surface-2)] bg-[var(--color-surface-2)]/40 px-3 py-2 text-xs font-semibold text-neutral-200 transition hover:bg-[var(--color-surface-2)]/70"
            >
              {showAllBills ? "Show newest 5 bills ↑" : `Show all ${seedRows!.length} bills ↓`}
            </button>
          )}
        </section>
      )}

      {!recentBills || recentBills.length === 0 ? (
        <section
          data-testid="explorer-empty"
          className="rounded-xl border border-card-edge bg-neutral-900/60 p-4 text-sm"
        >
          <p className="font-semibold text-neutral-100">
            No receipts on {CHAIN.displayName} yet.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            The first real settled bill lands here the moment it completes.
            Until then, see how the escrow protects everyone from the home
            page.
          </p>
          <Link
            href="/#how-it-works"
            data-testid="explorer-empty-how"
            className="mt-2 inline-flex min-h-[44px] items-center text-xs font-semibold text-sky-400 underline-offset-4 active:underline"
          >
            How escrow works ↓
          </Link>
        </section>
      ) : null}

      <p className="mt-auto text-xs opacity-50">
        Public read-only view. Nothing here can move funds.
      </p>
    </main>
  );
};

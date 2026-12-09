"use client";

// Tab 1 body: Active / Pending / Claimable groups from /api/bills-for?address=…
// (event-driven listing; never a direct billList() call — per-bill clones are
// an implementation detail of the factory registry). World usernames render
// first; raw addresses only as fallback text. No wallet session => connect
// prompt, never a blank screen.
// dp2 (#89): stat chips + skeleton loading + Night Ledger token law —
// no raw-hex utilities (bg-white/text-black exiled), named type scale from
// globals.css @theme, money figures sky-500 tabular-nums, 44px tap targets.
import { useEffect, useMemo, useState } from "react";
import { AuthButton } from "@/components/AuthButton";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import Link from "next/link";
import { isAddress, type Address } from "viem";
import { BillCardSkeleton } from "./BillCardSkeleton";
import { StatChips } from "./StatChips";
import { groupOf, humanStatusLabel, short, type BillRow } from "./model";
// PHASE 2A §3.5: canonical formatter at bill.decimals — no /1e6 left on the lane.
import { billDecimals, billTokenLabel, fixedAmount } from "@/lib/tokenFormat";
import { lookupUsernamesForWallets } from "@/lib/worldUsernames";
import {
  deriveContactProfiles,
  readBillContext,
  readLocalContacts,
  saveContactInteraction,
} from "@/lib/billContextMemory";

const GROUPS: Array<{ key: string; label: string; testid: string }> = [
  { key: "active", label: "Active", testid: "bills-group-active" },
  {
    key: "pending",
    label: "Awaiting your confirmation",
    testid: "bills-group-pending",
  },
  { key: "claimable", label: "Claimable", testid: "bills-group-claimable" },
  { key: "settled", label: "Settled & closed", testid: "bills-group-settled" },
];

export function BillsDashboard({ address }: { address: string | null }) {
  const [bills, setBills] = useState<BillRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [handles, setHandles] = useState<Map<string, string>>(() => new Map());
  const [inboxFilter, setInboxFilter] = useState<
    "all" | "action" | "claimable" | "settled"
  >("all");

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    setFailed(false);
    fetch(`/api/bills-for?address=${encodeURIComponent(address)}&live=1`, {
      cache: "no-store",
    })
      .then((r) =>
        r.ok ? r.json() : Promise.reject(new Error(String(r.status))),
      )
      .then((d) => {
        if (!cancelled) setBills(Array.isArray(d?.bills) ? d.bills : []);
      })
      .catch(() => {
        if (!cancelled) {
          setBills([]);
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [address]);

  const counterpartyWallets = useMemo(() => {
    const seen = new Set<string>();
    const out: Address[] = [];
    for (const b of bills ?? []) {
      if (!b.counterparty || !isAddress(b.counterparty)) continue;
      const lower = b.counterparty.toLowerCase();
      if (address && lower === address.toLowerCase()) continue;
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(b.counterparty as Address);
    }
    for (const lc of readLocalContacts(address)) {
      if (!isAddress(lc.address)) continue;
      const lower = lc.address.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(lc.address as Address);
    }
    return out;
  }, [bills, address]);

  useEffect(() => {
    if (counterpartyWallets.length === 0) return;
    let cancelled = false;
    lookupUsernamesForWallets(counterpartyWallets)
      .then((byWallet) => {
        if (cancelled) return;
        setHandles(
          new Map(
            [...byWallet].map(([w, rec]) => [w.toLowerCase(), rec.username]),
          ),
        );
      })
      .catch(() => {
        /* fail-soft: keep short addresses if username service is unreachable */
      });
    return () => {
      cancelled = true;
    };
  }, [counterpartyWallets]);

  const contactProfiles = deriveContactProfiles({
    bills: bills ?? [],
    localContacts: readLocalContacts(address),
    handles,
    excludeWallet: address,
  });

  if (!address) {
    return (
      <div data-testid="bills-connect-prompt" className="flex flex-col gap-3">
        <p className="text-body text-slate-400">
          TandaBill holds money in a contract until both sides keep their word.
          Your bills live in your wallet. Sign in to see them.
        </p>
        {/* UX-TRUST §1.1: the "Connect wallet | chain" capsule is retired from
            every page. ONE clean capability-aware sign-in button, no stacked
            wallet bars. */}
        <div data-testid="bills-signin-lane" className="[&_button]:w-full">
          <AuthButton redirectTo="/bills" />
        </div>
        <p className="text-label text-slate-500">
          No wallet yet? Install the World App and open TandaBill inside it.
          World ID connects you automatically. Just curious?{" "}
          <Link
            href="/proofs"
            data-testid="bills-preview-link"
            className="inline-flex min-h-[44px] items-center font-semibold text-sky-500 underline underline-offset-4"
          >
            See real settled bills →
          </Link>
        </p>
      </div>
    );
  }

  if (bills === null) {
    return (
      <div
        role="status"
        data-testid="bills-loading"
        className="flex flex-col gap-5"
      >
        <span className="sr-only">Loading your bills…</span>
        <div className="flex gap-2">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              aria-hidden="true"
              data-testid={`stat-skeleton-${i}`}
              className="h-6 w-24 animate-pulse rounded-full border border-line bg-surface"
            />
          ))}
        </div>
        {[0, 1, 2].map((i) => (
          <BillCardSkeleton key={i} index={i} />
        ))}
      </div>
    );
  }

  if (bills.length === 0) {
    return (
      <div
        data-testid="bills-empty"
        className="rounded-2xl border border-line bg-surface p-4"
      >
        <p className="text-body font-medium text-foreground">
          No bills yet — create your first
        </p>
        <p className="mt-1 text-label text-slate-500">
          {failed
            ? "Live trail unreachable right now — it will appear here as soon as the indexer catches the chain."
            : "Tap \"New\" in the bar below to create your first bill."}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a
            href="/create"
            data-cta
            data-testid="bills-empty-cta"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-rose-500 px-4 py-2 text-body font-semibold text-background hover:bg-rose-600"
          >
            Create your first →
          </a>
          {/* C-13 (t_5bad92b7): WALLET GATE deeplink fallback — outside WA
              the empty state now offers a real launch link (universal form)
              into the create flow, not just copy. */}
          <OpenInWorldApp
            path="/create"
            testId="bills-empty-wa"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-rose-500 px-4 py-2 text-body font-semibold text-background hover:bg-rose-600"
          />
        </div>
      </div>
    );
  }

  const claimableCount = bills.filter(
    (b) => groupOf(b.status) === "claimable",
  ).length;
  const actionCount = bills.filter((b) => {
    const g = groupOf(b.status);
    return g === "active" || g === "pending" || g === "claimable";
  }).length;
  const settledCount = bills.filter(
    (b) => groupOf(b.status) === "settled",
  ).length;

  const visibleGroups = GROUPS.filter((g) => {
    if (inboxFilter === "all") return true;
    if (inboxFilter === "action") {
      return g.key === "active" || g.key === "pending" || g.key === "claimable";
    }
    return g.key === inboxFilter;
  });
  const anyVisibleRows = visibleGroups.some((g) =>
    bills.some((b) => groupOf(b.status) === g.key),
  );

  const actionCueFor = (
    groupKey: string,
    statusText: string,
    hasPositiveChainAmt: boolean,
  ): string => {
    if (groupKey === "claimable") return "Tap to claim payout →";
    if (groupKey === "pending") return "Tap to confirm or release →";
    if (groupKey === "settled") return "View proof receipt →";
    if (hasPositiveChainAmt || statusText === "Funded") {
      return "Funded · tap for next step →";
    }
    return "Tap to fund share →";
  };

  return (
    <div className="flex flex-col gap-5" data-testid="bills-groups">
      <StatChips bills={bills} />
      <div
        data-testid="bills-filter-bar"
        className="flex flex-wrap items-center gap-2"
        role="toolbar"
        aria-label="Filter bills"
      >
        <button
          type="button"
          data-tap-tight
          data-testid="bills-filter-all"
          aria-pressed={inboxFilter === "all"}
          onClick={() => setInboxFilter("all")}
          className={`min-h-[44px] rounded-full border px-3 py-1 text-label font-semibold ${
            inboxFilter === "all"
              ? "border-sky-500 bg-sky-500/15 text-sky-300"
              : "border-line bg-surface text-slate-400"
          }`}
        >
          {`All (${bills.length})`}
        </button>
        <button
          type="button"
          data-tap-tight
          data-testid="bills-filter-action"
          aria-pressed={inboxFilter === "action"}
          onClick={() => setInboxFilter("action")}
          className={`min-h-[44px] rounded-full border px-3 py-1 text-label font-semibold ${
            inboxFilter === "action"
              ? "border-sky-500 bg-sky-500/15 text-sky-300"
              : "border-line bg-surface text-slate-400"
          }`}
        >
          {`Needs action (${actionCount})`}
        </button>
        {claimableCount > 0 && (
          <button
            type="button"
            data-tap-tight
            data-testid="bills-filter-claimable"
            aria-pressed={inboxFilter === "claimable"}
            onClick={() => setInboxFilter("claimable")}
            className={`min-h-[44px] rounded-full border px-3 py-1 text-label font-semibold ${
              inboxFilter === "claimable"
                ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                : "border-line bg-surface text-slate-400"
            }`}
          >
            {`Ready to claim (${claimableCount})`}
          </button>
        )}
        <button
          type="button"
          data-tap-tight
          data-testid="bills-filter-settled"
          aria-pressed={inboxFilter === "settled"}
          onClick={() => setInboxFilter("settled")}
          className={`min-h-[44px] rounded-full border px-3 py-1 text-label font-semibold ${
            inboxFilter === "settled"
              ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
              : "border-line bg-surface text-slate-400"
          }`}
        >
          {`Completed (${settledCount})`}
        </button>
        <Link
          href="/create"
          data-testid="bills-new-split-cta"
          className="ml-auto inline-flex min-h-[44px] items-center rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-label font-semibold text-rose-300"
        >
          + New Split
        </Link>
      </div>
      {contactProfiles.length > 0 && (
        <div data-testid="bills-contact-quickbar" className="flex flex-col gap-2">
          <h2 className="text-label font-bold uppercase tracking-wider text-slate-500">
            Quick split with recent contacts
          </h2>
          <div className="flex flex-wrap gap-2">
            {contactProfiles.slice(0, 6).map((c) => {
              const draftPayload = {
                ...(c.lastAmount ? { amount: c.lastAmount } : {}),
                ...(c.tokenSym === "WLD" ? { token: "WLD" } : {}),
                seats: [c.address],
              };
              return (
                <Link
                  key={c.address}
                  href={`/create?draft=${encodeURIComponent(JSON.stringify(draftPayload))}`}
                  onClick={() =>
                    saveContactInteraction({
                      address: c.address,
                      username: c.username,
                      amount: c.lastAmount ?? undefined,
                      tokenSym: c.tokenSym,
                      note: c.lastNote,
                    })
                  }
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-label font-semibold text-sky-300"
                >
                  <span>
                    {c.displayLabel}
                    {c.lastAmount ? ` · ${c.lastAmount} ${c.tokenSym}` : ""}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
      {failed && (
        <p data-testid="bills-stale-note" className="text-label text-amber-400">
          Showing last known state — live trail unreachable.
        </p>
      )}
      {!anyVisibleRows && (
        <div
          data-testid="bills-filter-empty"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-4"
        >
          <span className="text-label text-slate-400">
            Nothing in this view right now.
          </span>
          <button
            type="button"
            data-tap-tight
            onClick={() => setInboxFilter("all")}
            className="min-h-[44px] rounded-full border border-sky-500/40 bg-sky-500/10 px-3 text-label font-semibold text-sky-300"
          >
            Show all bills
          </button>
        </div>
      )}
      {visibleGroups.map((g) => {
        const rows = bills.filter((b) => groupOf(b.status) === g.key);
        if (!rows.length) return null;
        return (
          <section key={g.key} data-testid={g.testid} aria-label={g.label}>
            <h2 className="mb-2 text-label font-bold uppercase tracking-wider text-slate-500">
              {g.label}
            </h2>
            <div className="flex flex-col gap-2">
              {rows.map((b, i) => {
                const savedCtx = b.bill_id ? readBillContext(b.bill_id) : null;
                const resolvedName =
                  b.counterparty_name ||
                  (b.counterparty
                    ? handles.get(b.counterparty.toLowerCase()) ??
                      savedCtx?.handles?.[b.counterparty.toLowerCase()]
                    : undefined);
                const statusText = humanStatusLabel(b.status, b.amount_units);
                const pillTone =
                  g.key === "claimable"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                    : g.key === "pending"
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                      : g.key === "settled"
                        ? statusText === "72h self-rescue" ||
                          statusText === "Expired draft"
                          ? "border-line text-slate-400"
                          : "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                        : "border-sky-500/30 bg-sky-500/10 text-sky-300";
                const hasPositiveChainAmt =
                  b.amount_units != null && Number(b.amount_units) > 0;
                const moneyDisplay = hasPositiveChainAmt
                  ? `${fixedAmount(b.amount_units, billDecimals(b), 2, "0.00")} ${billTokenLabel(b)}`
                  : savedCtx?.plannedAmount
                    ? `${savedCtx.plannedAmount} ${savedCtx.tokenSym} · planned`
                    : b.amount_units
                      ? `${fixedAmount(b.amount_units, billDecimals(b), 2, "0.00")} ${billTokenLabel(b)}`
                      : null;
                const rowCue = actionCueFor(g.key, statusText, hasPositiveChainAmt);
                return (
                  <a
                    key={b.bill_id ?? i}
                    href={`/bills/${encodeURIComponent(b.bill_id ?? "")}`}
                    data-testid={`bill-row-${b.bill_id ?? i}`}
                    className="rounded-2xl border border-line bg-surface p-4 active:opacity-70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-body font-semibold text-foreground">
                        {resolvedName
                          ? `@${resolvedName.replace(/^@+/, "")}`
                          : b.counterparty
                            ? short(b.counterparty)
                            : "Bill"}
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-micro font-semibold ${pillTone}`}
                      >
                        {statusText}
                      </span>
                    </div>
                    {moneyDisplay && (
                      <p className="mt-1 text-title font-semibold text-sky-500 tabular-nums">
                        {moneyDisplay}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-micro text-slate-500">
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        {b.bill_id && (
                          <span className="font-mono">{`Bill ${short(b.bill_id)}`}</span>
                        )}
                        {savedCtx?.note && (
                          <span className="truncate">{`· ${savedCtx.note}`}</span>
                        )}
                      </span>
                      <span className="shrink-0 font-semibold text-sky-400">
                        {rowCue}
                      </span>
                    </div>
                  </a>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

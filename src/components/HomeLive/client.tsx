"use client";

/* W3 launch-prep task 1 (owner 12-03): the authenticated Home status bar must
   reflect REALITY seconds after a tx confirms — the server snapshot lane is
   walker-cadence fresh at best, and :8096 is loopback-only in prod. This client
   body hits the app's own /api/bills-for route (proxy-first: live indexer when
   reachable, snapshot fallback otherwise — the route's own degradation law),
   refetches on mount, on tab focus, and every 20s while visible. Renders a
   neutral skeleton first, so there is no hydration contract with the server. */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { groupOf, short, type BillRow } from "@/components/BillsDashboard/model";
// UX-TRUST §6 (owner brief 12-03): humans, not hex. The open-card row resolves
// the counterparty wallet to its World @handle through the read-only username
// service (same fail-soft lane W2.5-4 ships on the roster); a service miss
// keeps the short address, the card NEVER blanks and NEVER gates on it.
import { lookupUsernamesForWallets } from "@/lib/worldUsernames";
// PHASE 2A §3.5: display via the canonical formatUnits formatter at bill.decimals
// (fleet shares one decimal space; mixed-token sums are the deferred lane).
import { billDecimals, billTokenLabel, fixedAmount } from "@/lib/tokenFormat";

export const HomeLiveClient = ({ address }: { address: string }) => {
  const [bills, setBills] = useState<BillRow[] | null>(null);

  const load = useCallback(() => {
    fetch(`/api/bills-for?address=${encodeURIComponent(address)}&live=1`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setBills(Array.isArray(d?.bills) ? d.bills : Array.isArray(d) ? d : []))
      .catch(() => setBills([])); // honest empty; never an error state on Home
  }, [address]);

  useEffect(() => {
    load();
    const iv = setInterval(() => { if (document.visibilityState === "visible") load(); }, 20_000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => { clearInterval(iv); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onFocus); };
  }, [load]);

  // UX-TRUST §6 handle lane (hoisted above every early return — React hook
  // order law): resolve visible cards' counterparty wallets to @handles,
  // fail-soft. A service miss keeps short addresses; the card NEVER blanks.
  const [handles, setHandles] = useState<Map<string, string>>(new Map());
  const cardWallets = useMemo(() => {
    if (!bills) return [];
    const openRows = bills.filter(
      (b) => b.bill_id && groupOf(b.status) !== "settled" && b.status !== "executed",
    );
    return openRows
      .slice(0, 2)
      .map((b) => b.counterparty)
      .filter((w): w is `0x${string}` => !!w);
  }, [bills]);
  useEffect(() => {
    if (cardWallets.length === 0) return;
    let live = true;
    lookupUsernamesForWallets(cardWallets)
      .then((byWallet) => {
        if (!live) return;
        setHandles(new Map([...byWallet].map(([w, rec]) => [w.toLowerCase(), rec.username])));
      })
      .catch(() => {
        /* username service down: short addresses, cards stay live */
      });
    return () => { live = false; };
  }, [cardWallets]);

  if (bills === null) {
    return <div className="h-[104px] w-full animate-pulse rounded-xl border border-neutral-800 bg-neutral-900/50" data-testid="home-live-skeleton" aria-hidden />;
  }
  const open = bills.filter((b) => b.bill_id && groupOf(b.status) !== "settled" && b.status !== "executed");
  if (open.length === 0) return null; // zero-bill signed-in user: server proof bar shows instead
  const yours = open.reduce((s, b) => s + (Number(b.amount_units ?? 0) || 0), 0);
  const needsConfirm = open.filter((b) => groupOf(b.status) === "pending").length;
  return (
    <div className="w-full rounded-xl border border-card-edge bg-neutral-900/70 p-4" data-testid="home-status">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        {yours > 0 ? (
          <span className="font-semibold" data-testid="home-escrow-total">${fixedAmount(yours, billDecimals(open[0]), 2, "0.00")} yours in escrow</span>
        ) : (
          <span className="font-semibold" data-testid="home-open-count">{open.length} open split{open.length === 1 ? "" : "s"}</span>
        )}
        {needsConfirm > 0 && (
          <span className="rounded-full bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-400" data-testid="home-needs-confirm">
            {needsConfirm} need{needsConfirm === 1 ? "s" : ""} your confirm
          </span>
        )}
        <Link href="/create" data-testid="home-new-split" className="ml-auto inline-flex min-h-[44px] items-center rounded-full bg-[#38BDF8] px-3.5 text-xs font-bold text-[#0a0b10] active:bg-[#0EA5E9]">
          + New split
        </Link>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {open.slice(0, 2).map((b) => (
          <Link key={b.bill_id} href={`/bills/${b.bill_id}`} data-testid="home-bill-card"
            className="flex min-h-[44px] items-center justify-between rounded-lg border border-card-edge bg-neutral-800/50 px-3 py-2 text-sm active:bg-neutral-700/50">
            <span className="truncate text-slate-200">{(() => {
              const cp = b.counterparty_name ?? (b.counterparty ? handles.get(b.counterparty.toLowerCase()) : undefined);
              const amt = fixedAmount(b.amount_units, billDecimals(b), 2);
              const tail = amt === "—" ? "" : ` · $${amt} ${billTokenLabel(b)}`;
              const base = cp
                ? `with @${cp}`
                : b.counterparty
                  ? `with ${short(b.counterparty)}`
                  : short(b.bill_id ?? "");
              return base + tail;
            })()}</span>
            <span className="ml-2 shrink-0 text-xs font-semibold text-sky-400">{b.status} →</span>
          </Link>
        ))}
        <Link href="/bills" data-testid="home-all-bills" className="self-center py-1 text-xs text-slate-500 underline-offset-2 active:underline">All bills →</Link>
      </div>
    </div>
  );
};

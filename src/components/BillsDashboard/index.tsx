"use client";

// Tab 1 body: Active / Pending / Claimable groups from /api/bills-for?address=…
// (event-driven listing; never a direct billList() call — per-bill clones are
// an implementation detail of the factory registry). World usernames render
// first; raw addresses only as fallback text. No wallet session => connect
// prompt, never a blank screen.
import { useEffect, useState } from 'react';
import { WalletConnect } from '@/components/WalletConnect';

type BillRow = {
  bill_id?: string;
  status?: string;
  amount_units?: string | null;
  counterparty?: string;
  counterparty_name?: string;
  tx_hash?: string;
};

const GROUPS: Array<{ key: string; label: string; testid: string }> = [
  { key: 'active', label: 'Active', testid: 'bills-group-active' },
  { key: 'pending', label: 'Awaiting your confirmation', testid: 'bills-group-pending' },
  { key: 'claimable', label: 'Claimable', testid: 'bills-group-claimable' },
];

function groupOf(status: string | undefined): string {
  const s = (status ?? '').toLowerCase();
  if (s.includes('claim')) return 'claimable';
  if (s.includes('confirm') || s.includes('await') || s.includes('pending')) return 'pending';
  return 'active';
}

function short(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function BillsDashboard({ address }: { address: string | null }) {
  const [bills, setBills] = useState<BillRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    fetch(`/api/bills-for?address=${encodeURIComponent(address)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!cancelled) setBills(Array.isArray(d?.bills) ? d.bills : []); })
      .catch(() => { if (!cancelled) { setBills([]); setFailed(true); } });
    return () => { cancelled = true; };
  }, [address]);

  if (!address) {
    return (
      <div data-testid="bills-connect-prompt" className="flex flex-col gap-3">
        <p className="text-sm text-neutral-400">Sign in with your wallet to see your bills.</p>
        <WalletConnect />
      </div>
    );
  }

  if (bills === null) {
    return <p role="status" data-testid="bills-loading" className="text-sm text-neutral-500">Loading your bills…</p>;
  }

  if (bills.length === 0) {
    return (
      <div data-testid="bills-empty" className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
        <p className="text-sm font-medium text-neutral-200">No bills yet</p>
        <p className="mt-1 text-xs text-neutral-500">
          {failed ? 'Live trail unreachable right now — it will appear here as soon as the indexer catches the chain.' : 'Create your first bill from the Create tab.'}
        </p>
        <a href="/create" data-testid="bills-empty-cta" className="mt-3 inline-block rounded-xl bg-white px-4 py-2 text-sm font-semibold text-black">Create a bill →</a>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5" data-testid="bills-groups">
      {failed && (
        <p data-testid="bills-stale-note" className="text-xs text-amber-400">Showing last known state — live trail unreachable.</p>
      )}
      {GROUPS.map((g) => {
        const rows = bills.filter((b) => groupOf(b.status) === g.key);
        if (!rows.length) return null;
        return (
          <section key={g.key} data-testid={g.testid} aria-label={g.label}>
            <h2 className="mb-2 text-[0.78rem] font-bold uppercase tracking-wider text-neutral-500">{g.label}</h2>
            <div className="flex flex-col gap-2">
              {rows.map((b, i) => (
                <a
                  key={b.bill_id ?? i}
                  href={`/bills/${encodeURIComponent(b.bill_id ?? '')}`}
                  data-testid={`bill-row-${b.bill_id ?? i}`}
                  className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4 active:opacity-70"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-neutral-100">
                      {b.counterparty_name || (b.counterparty ? short(b.counterparty) : 'Bill')}
                    </span>
                    <span className="rounded-full border border-neutral-700 px-2 py-0.5 text-[0.7rem] text-neutral-400">{b.status ?? '—'}</span>
                  </div>
                  {b.amount_units && (
                    <p className="mt-1 text-xs text-neutral-400">{(Number(b.amount_units) / 1e6).toFixed(2)} USDC</p>
                  )}
                </a>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

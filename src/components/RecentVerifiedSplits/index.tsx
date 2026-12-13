"use client";

// Wave U2 (owner dispatch 2026-12-13): /create "Recent Verified Splits" —
// real, on-chain-verified settlements from /api/recent-splits. Fail-open by
// design: a fetch error or an empty ledger renders NOTHING, so the form
// above stays the only call to action and no stub ever impersonates data.
import { useEffect, useState } from "react";
import Link from "next/link";
import { billDecimals, billTokenLabel, fixedAmount } from "@/lib/tokenFormat";

interface SplitRow {
  bill_id: string;
  amount_units: number;
  token: string | null;
  settled_at: number | null;
}

export function RecentVerifiedSplits() {
  const [rows, setRows] = useState<SplitRow[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/recent-splits")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { splits?: SplitRow[] }) => {
        if (alive) setRows(Array.isArray(d.splits) ? d.splits : []);
      })
      .catch(() => {
        if (alive) setRows([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!rows || rows.length === 0) return null;

  return (
    <section data-testid="create-recent-verified-splits" className="flex flex-col gap-2">
      <h2 className="text-sm font-bold text-foreground">Recent verified splits</h2>
      <ul className="flex flex-col gap-1.5">
        {rows.map((s, i) => {
          const decimals = billDecimals({ token: s.token });
          const label = billTokenLabel({ token: s.token });
          const amount = fixedAmount(s.amount_units, decimals);
          const d = s.settled_at ? new Date(s.settled_at * 1000) : null;
          const when =
            d && !Number.isNaN(d.getTime()) && d.getFullYear() >= 2021 && d.getFullYear() <= 2035
              ? d.toLocaleDateString()
              : "on-chain";
          return (
            <li key={`${s.bill_id}-${i}`} data-testid={`recent-verified-split-${i}`}>
              <Link
                href={`/bill/${s.bill_id}`}
                className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-label"
              >
                <span className="font-semibold text-foreground">
                  {label === "USDC" ? `$${amount}` : `${amount} ${label}`}
                </span>
                <span className="opacity-70">settled {when}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

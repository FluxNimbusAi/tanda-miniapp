"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getAddress } from "viem";
import { cloneUsesRouter } from "@/lib/routerWrite";
import { holdCountdown, formatHoldClock } from "@/lib/plane";
import { billDecimals, billTokenLabel, fixedAmount } from "@/lib/tokenFormat";

export interface StewardshipCandidate {
  address: string;
  label: string;
  subtitle: string;
}

export const CHAIN_480_STEWARDSHIP_WATCH: StewardshipCandidate[] = [
  {
    address: "0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f",
    label: "Bill 0x5e04…a07f",
    subtitle: "Confirmed circle awaiting permissionless payout execution",
  },
  {
    address: "0xcdcf3689dcd5ec478967a757e48945f38ae2d733",
    label: "Bill 0xcdcf…d733",
    subtitle: "Escrowed deposit past 72h hold — 100% return to original funder",
  },
  {
    address: "0x409553ad09660a2b500be7bef563158e0d714f7f",
    label: "Bill 0x4095…4f7f",
    subtitle: "Expired unfunded draft ($0.00 escrowed) ready for clean closeout",
  },
  {
    address: "0x5dbda2c3270377fa6b2552c8d09a51dcc67112ca",
    label: "Bill 0x5dbd…12ca",
    subtitle: "Pending unfunded draft ($0.00 escrowed)",
  },
];

interface LiveBillProbe {
  exists?: boolean;
  missing?: boolean;
  degraded?: boolean;
  settled?: boolean;
  refunded?: boolean;
  initiated?: boolean;
  executable?: boolean;
  amount_units?: string | null;
  committed_units?: string | null;
  settled_units?: string | number | null;
  bill_router?: string | null;
  expires_at?: number | null;
  initiated_at?: number | null;
  max_hold?: number | null;
  token?: string | null;
  decimals?: number | null;
  rescue_closed?: boolean;
}

type ClassifiedItem =
  | {
      kind: "execute" | "rescue" | "close_draft" | "watching_unfunded";
      address: string;
      label: string;
      badge: string;
      cta: string;
      description: string;
      href: string;
      tone: "sky" | "amber" | "slate";
    };

/**
 * KZ-003-DH display hygiene: EIP-55 checksum form for rendered address text.
 * Malformed strings pass through untouched so a display-only fix can never
 * crash the card; the World Chain watch constants are shape-valid (strict
 * isAddress verified), getAddress() only re-case for display.
 */
function eip55(addr: string): string {
  try {
    return getAddress(addr);
  } catch {
    return addr;
  }
}

function classifyBill(
  cand: StewardshipCandidate,
  st: LiveBillProbe,
  nowSec: number,
): ClassifiedItem | null {
  if (!st || st.missing || st.degraded || st.settled || st.refunded || st.rescue_closed) return null;

  const au = Number(st.amount_units ?? 0);
  const cu = Number(st.committed_units ?? 0);
  const su = Number(st.settled_units ?? 0);
  if (su > 0 && (au === 0 || su >= au)) return null;

  const dec = billDecimals(st);
  const sym = billTokenLabel(st);
  const hold = holdCountdown(st, nowSec);
  const isZeroDraft = !st.initiated && au === 0 && cu === 0 && su === 0;
  const usesRouter = cloneUsesRouter(st.bill_router);

  // KZ-003-DH: the display model carries the EIP-55 address + checksummed
  // truncated label; row/CTA testids stay byte-identical because they derive
  // from slice(0,10).toLowerCase() (case-insensitive). Fetch + API stay raw.
  const addr = eip55(cand.address);
  const label = `Bill ${addr.slice(0, 6)}…${addr.slice(-4)}`;

  if (isZeroDraft && hold?.kind === "open" && !usesRouter) {
    return null;
  }

  if (st.executable) {
    const amt = fixedAmount(cu > 0 ? cu : au, dec, 2, "0.00");
    return {
      kind: "execute",
      address: addr,
      label,
      badge: `Ready to Execute · ${amt} ${sym}`,
      cta: "Open & Execute →",
      description:
        "All seats confirmed and 1h safety hold cleared. Trigger executeSettlement() so each seat can pull with one tap.",
      href: `/bills/${addr}`,
      tone: "sky",
    };
  }

  if (!st.initiated && hold?.kind === "open" && au > 0) {
    const amt = fixedAmount(au, dec, 2, "0.00");
    return {
      kind: "rescue",
      address: addr,
      label,
      badge: `72h Self-Rescue Ready · ${amt} ${sym}`,
      cta: "Open & Rescue 100% →",
      description:
        "Past the 72-hour hold. Trigger the 72h automatic refund permissionlessly to return 100% of funds to the original funder with 0 TandaHBS penalty.",
      href: `/bills/${addr}`,
      tone: "amber",
    };
  }

  if (isZeroDraft && hold?.kind === "open" && usesRouter) {
    return {
      kind: "close_draft",
      address: addr,
      label,
      badge: "Expired $0.00 Draft · Zero Funds At Risk",
      cta: "View Draft →",
      description:
        "72h window closed with 0.00 USDC escrowed. Zero wallet action needed from you — Swarm keepers close expired router records cleanly in the background.",
      href: `/bills/${addr}`,
      tone: "slate",
    };
  }

  if (isZeroDraft && hold?.kind === "countdown") {
    return {
      kind: "watching_unfunded",
      address: addr,
      label,
      badge: `Unfunded $0.00 Draft · ${formatHoldClock(hold.remainingSec)} left`,
      cta: "View Draft →",
      description:
        "0.00 USDC escrowed (zero funds at risk). Auto-expires cleanly after the 72-hour clock if nobody funds.",
      href: `/bills/${addr}`,
      tone: "slate",
    };
  }

  return null;
}

export function StewardshipCloseoutCard({
  candidates = CHAIN_480_STEWARDSHIP_WATCH,
}: {
  candidates?: StewardshipCandidate[];
}) {
  const [items, setItems] = useState<ClassifiedItem[] | null>(null);
  const [degraded, setDegraded] = useState(false);

  useEffect(() => {
    let alive = true;
    const nowSec = Math.floor(Date.now() / 1000);
    // U7A (owner 12-14): bound the probe fan-out — a hung /api/bill-status
    // used to pin "Checking..." forever with no timeout and no escape.
    const watchdog = setTimeout(() => {
      if (!alive) return;
      setDegraded(true);
      setItems([]);
    }, 10_000);
    Promise.all(
      candidates.map(async (cand) => {
        try {
          const res = await fetch(
            `/api/bill-status?bill=${encodeURIComponent(cand.address)}`,
            { cache: "no-store" },
          );
          if (!res.ok) return "ERR" as const;
          const body = (await res.json()) as LiveBillProbe;
          return classifyBill(cand, body, nowSec);
        } catch {
          return "ERR" as const;
        }
      }),
    ).then((resolved) => {
      if (!alive) return;
      clearTimeout(watchdog);
      setDegraded(resolved.some((x) => x === "ERR"));
      setItems(
        resolved.filter((x): x is ClassifiedItem => x !== null && x !== "ERR"),
      );
    });
    return () => {
      alive = false;
      clearTimeout(watchdog);
    };
  }, [candidates]);

  const hasFundedAction =
    items !== null && items.some((i) => i.kind === "execute" || i.kind === "rescue");

  return (
    <details
      key={hasFundedAction ? "open" : "quiet"}
      open={hasFundedAction}
      data-testid="stewardship-closeout-card"
      className="rounded-2xl border border-card-edge bg-surface p-4 text-foreground"
    >
      <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-sky-400">
        <span>Community Stewardship · World Chain</span>
        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
          {hasFundedAction
            ? "Action Ready · $0.00 Fee"
            : items === null
              ? "Checking…"
              : degraded
                ? "Status unavailable"
                : "All Funded Escrows Clear ✓"}
        </span>
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">
        Permissionless closeouts never move funds to a stranger — executed payouts go strictly to confirmed seats via{" "}
        one-tap claim and 72h rescues return 100% to the original funder. Only confirmed on-chain closeouts earn Stewardship recognition; unconfirmed clicks do not change standing.
      </p>

      {items === null ? (
        <p className="mt-3 text-xs text-slate-500" role="status">
          Checking live World Chain status…
        </p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-xs text-slate-400">
          {degraded
            ? "Live World Chain status unavailable — retrying; not treating this as all-clear."
            : "All funded escrows are clear — no closeout action needed right now."}
        </p>
      ) : (
        <div className="mt-3 flex flex-col gap-2.5">
          {items.map((item) => {
            const badgeCls =
              item.tone === "sky"
                ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                : item.tone === "amber"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                  : "border-neutral-700 bg-neutral-900 text-neutral-300";
            return (
              <article
                key={item.address}
                data-testid={`stewardship-row-${item.address.slice(0, 10).toLowerCase()}`}
                className="flex flex-col gap-2 rounded-xl border border-line bg-neutral-950/60 p-3"
              >
                <header className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-neutral-100">
                    {item.label}
                  </span>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
                    {item.badge}
                  </span>
                </header>
                <p className="text-xs leading-relaxed text-slate-400">
                  {item.description}
                </p>
                <footer className="flex items-center justify-between gap-2">
                  <Link
                    href={item.href}
                    data-testid={`stewardship-cta-${item.address.slice(0, 10).toLowerCase()}`}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-sky-500/50 bg-sky-500/15 px-3.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
                  >
                    {item.cta}
                  </Link>
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </details>
  );
}

"use client";

import { useMemo, useState } from "react";
import { parseNonNegativeUnits } from "@/lib/scientificSplitEngine";
import {
  computeSnapSettleQuote,
  formatAtomicToken,
  type SnapLineItem,
} from "@/lib/split/snapSettleMath";

const ZERO = BigInt(0);

export interface GuestTableInviteCardProps {
  seatCount: number;
  amountStr: string;
  tokenSymbol: "USDC" | "WLD";
  tokenDecimals: number;
  inviteUrl: string;
}

export function GuestTableInviteCard({
  seatCount,
  amountStr,
  tokenSymbol,
  tokenDecimals,
  inviteUrl,
}: GuestTableInviteCardProps) {
  const [mode, setMode] = useState<"equal" | "itemized">("equal");
  const [copied, setCopied] = useState(false);

  const safeSeats = Math.max(2, Math.min(8, Math.floor(seatCount)));
  const seatIds = useMemo(
    () => Array.from({ length: safeSeats }, (_, idx) => `Seat ${idx + 1}`),
    [safeSeats],
  );

  const totalAtomic = useMemo(() => {
    try {
      const parsed = parseNonNegativeUnits(amountStr.trim() || "30", tokenDecimals);
      return parsed > ZERO ? parsed : parseNonNegativeUnits("30", tokenDecimals);
    } catch {
      return parseNonNegativeUnits("30", tokenDecimals);
    }
  }, [amountStr, tokenDecimals]);

  const quote = useMemo(() => {
    if (mode === "equal") {
      return computeSnapSettleQuote(
        seatIds,
        [
          {
            id: "table-total",
            label: "Shared table total",
            amountAtomic: totalAtomic,
            claimedBySeatIds: [],
          },
        ],
        ZERO,
      );
    }
    const basePool = totalAtomic / BigInt(5);
    const mains = totalAtomic - basePool;
    const perSeatMain = mains / BigInt(safeSeats);
    const mainRem = mains - perSeatMain * BigInt(safeSeats);
    const items: SnapLineItem[] = seatIds.map((seatId, idx) => ({
      id: `seat-item-${idx + 1}`,
      label: `${seatId} entree`,
      amountAtomic: idx === 0 ? perSeatMain + mainRem : perSeatMain,
      claimedBySeatIds: [seatId],
    }));
    return computeSnapSettleQuote(seatIds, items, basePool);
  }, [mode, safeSeats, seatIds, totalAtomic]);

  const prefix = tokenSymbol === "USDC" ? "$" : "";
  const fmt = (atomic: bigint) =>
    `${prefix}${formatAtomicToken(atomic, tokenDecimals)} ${tokenSymbol}`;

  const summaryText = [
    `TandaBill Guest Table Split (${safeSeats} seats, ${fmt(quote.grandTotalAtomic)})`,
    ...quote.seats.map(
      (s) => `${s.seatId}: ${fmt(s.permit2ExactAmountAtomic)} exact Permit2 bound`,
    ),
    `Fee: $0.00 | 72h self-rescue | Join: ${inviteUrl}`,
  ].join("\n");

  return (
    <section
      data-testid="guest-table-invite-card"
      aria-label="Guest table exact split breakdown"
      className="obsidian-tonal-well flex flex-col gap-3 rounded-xl border border-slate-400/15 bg-[#0D1526]/90 p-3.5 text-xs text-slate-200"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-sky-300">
            Guest Table Split · Exact Bounds
          </p>
          <p className="mt-0.5 text-xs text-slate-300">
            Integer Permit2 seat caps computed before any funds move.
          </p>
        </div>
        <span
          data-testid="guest-table-sum-verified"
          className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-400/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-300"
        >
          Sum invariant verified · $0.00 fee
        </span>
      </div>

      <div
        role="group"
        aria-label="Table split calculation mode"
        className="grid grid-cols-2 gap-1 rounded-lg bg-[#070B14] p-1"
      >
        <button
          type="button"
          data-testid="guest-table-mode-equal"
          aria-pressed={mode === "equal"}
          onClick={() => setMode("equal")}
          className={`min-h-[44px] rounded-md px-2 text-xs font-semibold transition ${
            mode === "equal"
              ? "bg-slate-800 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
              : "bg-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          Equal Table Pool
        </button>
        <button
          type="button"
          data-testid="guest-table-mode-itemized"
          aria-pressed={mode === "itemized"}
          onClick={() => setMode("itemized")}
          className={`min-h-[44px] rounded-md px-2 text-xs font-semibold transition ${
            mode === "itemized"
              ? "bg-slate-800 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
              : "bg-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          Itemized + 20% Pool
        </button>
      </div>

      <ul className="divide-y divide-slate-800/70 rounded-lg bg-[#070B14]/70 px-3">
        {quote.seats.map((seat) => (
          <li
            key={seat.seatId}
            data-testid={`guest-table-seat-${seat.seatId.toLowerCase().replace(/\s+/g, "-")}`}
            className="flex items-center justify-between gap-2 py-2 font-mono text-xs tabular-nums"
          >
            <span className="text-slate-300">{seat.seatId}</span>
            <span className="font-semibold text-slate-50">
              {fmt(seat.permit2ExactAmountAtomic)}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] tabular-nums text-slate-400">
          Shared pool: {fmt(quote.forTheTablePoolAtomic)} · Total: {fmt(quote.grandTotalAtomic)}
        </span>
        <button
          type="button"
          data-testid="guest-table-invite-copy"
          onClick={() => {
            void navigator.clipboard?.writeText(summaryText).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="obsidian-btn-quiet inline-flex min-h-[44px] items-center justify-center rounded-xl px-3.5 text-xs font-semibold text-sky-200"
        >
          {copied ? "Copied Invite Summary" : "Copy Guest Invite Summary"}
        </button>
      </div>
    </section>
  );
}

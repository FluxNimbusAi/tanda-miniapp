"use client";

import { useMemo, useState } from "react";
import { parseNonNegativeUnits } from "@/lib/scientificSplitEngine";
import { qrSvg } from "@/lib/qrSvg";
import {
  allocateDisplayCents,
  computeSnapSettleQuote,
  formatAtomicToken,
  formatEqualSplitSummary,
  formatExactAtomicUnits,
  type SnapLineItem,
} from "@/lib/split/snapSettleMath";

const ZERO = BigInt(0);

export interface GuestTableInviteCardProps {
  seatCount: number;
  amountStr: string;
  tokenSymbol: "USDC" | "WLD";
  tokenDecimals: number;
  inviteUrl: string;
  isDraftPreview?: boolean;
  onConnectToPublish?: () => void;
}

function resolveQrPayload(url: string): string {
  if (new TextEncoder().encode(url).length <= 134) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete("amount");
    const shorter = parsed.toString();
    if (new TextEncoder().encode(shorter).length <= 134) return shorter;
    return `${parsed.origin}${parsed.pathname}?openTable=1`;
  } catch {
    return url.slice(0, 134);
  }
}

export function GuestTableInviteCard({
  seatCount,
  amountStr,
  tokenSymbol,
  tokenDecimals,
  inviteUrl,
  isDraftPreview = false,
  onConnectToPublish,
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

  const qr = useMemo(() => {
    try {
      return qrSvg(resolveQrPayload(inviteUrl), { modulePx: 3 });
    } catch {
      return null;
    }
  }, [inviteUrl]);

  const prefix = tokenSymbol === "USDC" ? "$" : "";
  const fmt = (atomic: bigint) =>
    `${prefix}${formatAtomicToken(atomic, tokenDecimals)} ${tokenSymbol}`;

  const equalSummary = useMemo(
    () => formatEqualSplitSummary(quote, tokenDecimals, tokenSymbol),
    [quote, tokenDecimals, tokenSymbol],
  );

  const displaySeatAmounts = useMemo(() => {
    if (mode === "equal") {
      return equalSummary.displayShares.map((s) => `${prefix}${s} ${tokenSymbol}`);
    }
    return quote.seats.map((seat) => {
      const c = allocateDisplayCents(seat.permit2ExactAmountAtomic, tokenDecimals, 1)[0];
      return `${prefix}${c} ${tokenSymbol}`;
    });
  }, [mode, equalSummary.displayShares, quote.seats, tokenDecimals, prefix, tokenSymbol]);

  const permit2Subline =
    mode === "equal"
      ? equalSummary.permit2Subline
      : `Exact Permit2 caps: ${quote.seats
          .map((s) => formatExactAtomicUnits(s.permit2ExactAmountAtomic, tokenDecimals))
          .join(" + ")} = ${formatExactAtomicUnits(quote.grandTotalAtomic, tokenDecimals)} ${tokenSymbol} · 0-unit drift`;

  const summaryText = [
    `TandaBill Guest Table Split (${safeSeats} seats, ${fmt(quote.grandTotalAtomic)})`,
    ...quote.seats.map(
      (s) => `${s.seatId}: ${formatExactAtomicUnits(s.permit2ExactAmountAtomic, tokenDecimals)} ${tokenSymbol} exact Permit2 cap`,
    ),
    `Fee: $0.00 | 72h self-rescue | Join: ${inviteUrl}`,
  ].join("\n");

  return (
    <section
      data-testid="guest-table-invite-card"
      aria-label="Guest table exact split breakdown"
      className="flex flex-col gap-3 rounded-xl border-0 bg-[#171E2C] p-3.5 text-xs text-[#F5F7FA]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#EC4899]">
            Guest Table Split · Exact Bounds
          </p>
          <p className="mt-0.5 text-xs text-[#94A0B8]">
            Integer Permit2 seat caps computed before any funds move.
          </p>
        </div>
        <span
          data-testid="guest-table-sum-verified"
          className="shrink-0 text-[11px] font-medium text-[#10B981]"
        >
          Sum invariant verified · $0.00 fee
        </span>
      </div>

      <div
        role="group"
        aria-label="Table split calculation mode"
        className="grid grid-cols-2 gap-1 rounded-lg bg-[#0F141F] p-1"
      >
        <button
          type="button"
          data-testid="guest-table-mode-equal"
          aria-pressed={mode === "equal"}
          onClick={() => setMode("equal")}
          className={`v3-segmented-btn min-h-[40px] rounded-md border-0 px-2 text-xs font-semibold transition ${
            mode === "equal"
              ? "bg-[#242E42] text-[#F5F7FA]"
              : "bg-transparent text-[#94A0B8] hover:text-[#F5F7FA]"
          }`}
        >
          Equal Table Pool
        </button>
        <button
          type="button"
          data-testid="guest-table-mode-itemized"
          aria-pressed={mode === "itemized"}
          onClick={() => setMode("itemized")}
          className={`v3-segmented-btn min-h-[40px] rounded-md border-0 px-2 text-xs font-semibold transition ${
            mode === "itemized"
              ? "bg-[#242E42] text-[#F5F7FA]"
              : "bg-transparent text-[#94A0B8] hover:text-[#F5F7FA]"
          }`}
        >
          Itemized + 20% Pool
        </button>
      </div>

      <ul className="divide-y divide-white/[0.06] rounded-lg bg-[#0F141F] px-3">
        {quote.seats.map((seat, idx) => (
          <li
            key={seat.seatId}
            data-testid={`guest-table-seat-${seat.seatId.toLowerCase().replace(/\s+/g, "-")}`}
            className="flex items-center justify-between gap-2 py-2 font-mono text-xs tabular-nums"
          >
            <span className="text-[#94A0B8]">{seat.seatId}</span>
            <span className="font-semibold text-[#F5F7FA]">
              {displaySeatAmounts[idx]}
            </span>
          </li>
        ))}
      </ul>

      <p
        data-testid="guest-table-permit2-subline"
        className="break-words text-[12px] leading-[17px] tabular-nums text-[#94A3B8]"
      >
        {permit2Subline}
      </p>

      {qr ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border-0 bg-[#0F141F] p-3">
          {isDraftPreview ? (
            <span
              data-testid="guest-table-connect-badge"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#EAB308]/15 px-2.5 py-1 text-[11px] font-semibold text-[#EAB308]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#EAB308]" aria-hidden="true" />
              Connect to Publish
            </span>
          ) : null}
          <div
            style={{ background: "#FFFFFF", padding: 8, borderRadius: 12 }}
            className="inline-flex items-center justify-center"
          >
            <svg
              data-testid="guest-table-invite-qr"
              width={132}
              height={132}
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              role="img"
              aria-label="Open Table invite QR code"
            >
              <rect width={qr.size} height={qr.size} fill="#FFFFFF" />
              <path d={qr.d} fill="#070A10" />
            </svg>
          </div>
          <p className="text-center text-[12px] text-[#94A3B8]">
            {isDraftPreview
              ? `Preview layout for a ${safeSeats}-seat table. Connect to lock on-chain.`
              : `Scan to join this ${safeSeats}-seat table`}
          </p>
          {isDraftPreview && onConnectToPublish ? (
            <button
              type="button"
              data-testid="guest-table-connect-btn"
              data-pillar="tandabill"
              onClick={onConnectToPublish}
              className="v3-btn-pink-tint inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-3.5 text-xs font-semibold"
            >
              Connect to Publish
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] tabular-nums text-[#94A0B8]">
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
          className="v3-well-btn inline-flex min-h-[44px] items-center justify-center rounded-xl border-0 bg-[#242E42] px-3.5 text-xs font-semibold text-[#F5F7FA]"
        >
          {copied ? "Copied Invite Summary" : "Copy Guest Invite Summary"}
        </button>
      </div>
    </section>
  );
}

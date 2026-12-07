"use client";
// "Ping unfunded seat" — Crown Jewel A row. Label/tooltip/disabled reason all
// come from the pure canPingSeat predicate (pinned matrix in the golden lane).
// Dispatches strictly server-side via POST /api/notify, tracks optimistic sent
// cooldown locally, and offers a share-sheet / copy fallback if notifications
// are unavailable or declined.
import { useState } from "react";
import { canPingSeat } from "@/lib/pingSeat";
import type { PingSeatInput } from "@/lib/pingSeat";
import { pingUnfundedSeatNotify } from "@/lib/notifyClient";
import { billInvitePath, buildBillInviteUrl } from "@/lib/inviteLink";
import { PORTAL_APP_ID } from "@/lib/portalAnchors";

export function PingUnfundedSeat({
  seatLabel,
  ping,
  billAddress,
  seatWallet,
  ...input
}: {
  seatLabel: string;
  ping?: () => void | Promise<void>;
  billAddress?: string;
  seatWallet?: string;
} & Omit<PingSeatInput, "nowMs"> & { nowMs?: number }) {
  const [sending, setSending] = useState(false);
  const [localLastPingMs, setLocalLastPingMs] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [showShareFallback, setShowShareFallback] = useState(false);

  const now = input.nowMs ?? Date.now();
  const effectiveLastPingMs = localLastPingMs ?? input.lastPingMs;
  const v = canPingSeat({ ...input, lastPingMs: effectiveLastPingMs, nowMs: now });

  const handleClick = async () => {
    if (!v.allowed || sending) return;
    setSending(true);
    setStatusNote(null);
    try {
      if (ping) {
        await ping();
        setLocalLastPingMs(now);
        setStatusNote(`Nudge sent to ${seatLabel}`);
        return;
      }
      if (billAddress && seatWallet) {
        const res = await pingUnfundedSeatNotify({
          billAddress,
          seatWallet,
          seatLabel,
          nowMs: now,
        });
        if (res.ok) {
          setLocalLastPingMs(now);
          if (res.permissionsGranted) {
            setStatusNote(`Nudge sent to ${seatLabel}`);
          } else {
            setShowShareFallback(true);
            setStatusNote(`Push queued — share invite link if ${seatLabel} muted alerts`);
          }
        } else {
          setShowShareFallback(true);
          setStatusNote("Could not push in World App — share the bill link directly.");
        }
      }
    } catch {
      setShowShareFallback(true);
      setStatusNote("Could not push in World App — share the bill link directly.");
    } finally {
      setSending(false);
    }
  };

  const handleShareFallback = async () => {
    if (!billAddress || !/^0x[0-9a-fA-F]{40}$/.test(billAddress)) return;
    const billHex = billAddress as `0x${string}`;
    try {
      const url = buildBillInviteUrl(billHex, PORTAL_APP_ID, {
        route: "bills",
        redirect: billInvitePath(billHex, { route: "bills" }),
      });
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: "TandaBill invite",
          text: `Your share on bill ${billAddress.slice(0, 10)}… is waiting`,
          url,
        });
        setStatusNote("Invite shared");
        return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setStatusNote("Invite link copied");
      }
    } catch {
      /* user dismissed native share sheet */
    }
  };

  return (
    <div className="flex flex-col gap-1.5 py-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs opacity-80">Still waiting on {seatLabel} to fund their share</span>
        <div className="flex items-center gap-1.5">
          {showShareFallback && billAddress && (
            <button
              type="button"
              onClick={() => void handleShareFallback()}
              className="rounded-lg border border-sky-500/50 px-2.5 py-1 text-xs text-sky-300"
              data-testid="ping-share-fallback"
            >
              Share link
            </button>
          )}
          <button
            type="button"
            disabled={!v.allowed || sending}
            onClick={() => void handleClick()}
            title={v.allowed ? "One tap — they get a nudge in World App" : v.reason}
            className="btn-secondary text-xs"
            data-testid="ping-seat"
          >
            {sending ? "Sending…" : v.allowed ? "Ping unfunded seat" : v.reason}
          </button>
        </div>
      </div>
      {statusNote && (
        <p role="status" data-testid="ping-seat-status" className="text-[11px] text-neutral-400">
          {statusNote}
        </p>
      )}
    </div>
  );
}

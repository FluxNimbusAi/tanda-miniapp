"use client";
// "Ping unfunded seat" — Crown Jewel A row. Label/tooltip/disabled reason all
// come from the pure canPingSeat predicate (pinned matrix in the golden lane).
// Transport (World App push vs share-sheet) resolves at wiring time; this
// component stays transport-agnostic and never renders a lie: pending seat
// copy is money-honest only — no rewards, no streaks (charter §2).
import { canPingSeat } from "@/lib/pingSeat";
import type { PingSeatInput } from "@/lib/pingSeat";

export function PingUnfundedSeat({
  seatLabel,
  ping,
  ...input
}: {
  seatLabel: string;
  ping: () => void; // transport-agnostic; wired post-Gate-A
} & Omit<PingSeatInput, "nowMs"> & { nowMs?: number }) {
  const v = canPingSeat({ ...input, nowMs: input.nowMs ?? Date.now() });
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <span className="text-xs opacity-80">Still waiting on {seatLabel} to fund their share</span>
      <button
        type="button"
        disabled={!v.allowed}
        onClick={ping}
        title={v.allowed ? "One tap — they get a nudge in World App" : v.reason}
        className="btn-secondary text-xs"
        data-testid="ping-seat"
      >
        {v.allowed ? "Ping unfunded seat" : v.reason}
      </button>
    </div>
  );
}

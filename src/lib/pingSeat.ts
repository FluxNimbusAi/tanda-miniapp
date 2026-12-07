// Crown Jewel A logic — "Ping unfunded seat" eligibility, pure and testable.
// One tap inside /bills/[id] nudges a seat that was invited but never funded.
// The predicate is the contract UI will obey; the SERVER lane (rate limit +
// World App push via the invite link) is specced in docs/CROWN_JEWELS_UX.md.
// Anti-spam law lives here so no caller has to remember it: closed bills are
// pings into a void, self-pings are noise, and unknown state renders nothing.
export const PING_COOLDOWN_MS = 10 * 60_000; // per seat per bill, client hint

export type PingSeatInput = {
  /** oracle state shape from /api/bill-status; null while loading */
  state: "live" | "initiating" | "settled" | "refunded" | "expired" | "unknown";
  /** is the target seat funded? (wallet present AND amount received) */
  seatFunded: boolean;
  /** viewer's wallet vs the seat's wallet */
  isSelf: boolean;
  /** viewer participates in this bill (funder or listed payer) */
  viewerIsMember: boolean;
  /** epoch ms of last ping to THIS seat on THIS bill, if any */
  lastPingMs: number | null;
  nowMs: number;
};

export type PingVerdict = {
  allowed: boolean;
  reason: string;       // human words; doubles as the tooltip/label
  cooldownLeftMs: number;
};

export function canPingSeat(s: PingSeatInput): PingVerdict {
  const wait = s.lastPingMs === null ? 0 : Math.max(0, PING_COOLDOWN_MS - (s.nowMs - s.lastPingMs));
  if (s.state === "unknown") return no("Loading the bill first…", 0);
  if (s.isSelf) return no("That's your own seat — just fund it.", 0);
  if (s.seatFunded) return no("Already funded — nothing to ping.", 0);
  if (s.state === "settled") return no("This bill already settled.", 0);
  if (s.state === "refunded") return no("This bill was refunded — it's closed.", 0);
  if (s.state === "expired") return no("Window closed; seats can pull money back.", 0);
  if (!s.viewerIsMember) return no("Only people in the bill can nudge a seat.", 0);
  if (wait > 0) return no(`Nudge already sent — next one in ${Math.ceil(wait / 60_000)} min`, wait);
  return { allowed: true, reason: "Ping unfunded seat", cooldownLeftMs: 0 };
}

function no(reason: string, cooldownLeftMs: number): PingVerdict {
  return { allowed: false, reason, cooldownLeftMs };
}

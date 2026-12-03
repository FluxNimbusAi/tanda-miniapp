// M6B-WORLD-NATIVE-POLISH (t_9d4e6a12): the World App invite lane — shareContacts
// (one-tap friend picker) and chat (DM invite) behind the ONE capability gate.
// Precedent: lib/haptics.ts fireHaptic (merged #235): plain/eip1193 browsers do
// ZERO SDK work here; nothing in this file ever throws, ever writes console
// error, ever touches MiniKit outside 'worldapp'.
//
// SDK shapes verified against vendored @worldcoin/minikit-js 2.0.3
// (build/types-B3FhypWE.d.ts L438-463, L36-51): shareContacts opts
// {isMultiSelectEnabled, inviteMessage} -> data{status:'success', contacts:
// [{username, walletAddress, profilePictureUrl}], timestamp} | {status:'error',
// error_code: user_rejected|generic_error}; chat opts {message, to?: string[]}
// -> data{status:'success', count, timestamp} | error_code
// user_rejected|send_failed|generic_error. No invented flags.
import { MiniKit } from "@worldcoin/minikit-js";
import { probeCapability } from "./capability";
import { fireHaptic } from "./haptics";

export type InvitedContact = { username: string; walletAddress: string };

/** The one invite line: picker sheet message + chat DM body, pre-bill —
 *  rank-14 law forbids a fake bill link at create time (the invite with the
 *  real address baked in ships from InvitePanel once the bill is on-chain). */
export const DEFAULT_CONTACT_INVITE_MESSAGE =
  "Let\u2019s settle bills together on TandaBill \u2014 tap to open it in World App.";

export type PickOutcome =
  | { status: "picked"; contacts: InvitedContact[] }
  | { status: "cancelled" }
  | { status: "failed"; code: string };

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

/** Fail-closed sanitize: a contact without a real 0x address is a phantom
 *  seat and dies here. Duplicates (case-insensitive) collapse to first. */
function cleanContacts(raw: unknown): InvitedContact[] {
  if (!Array.isArray(raw)) return [];
  const out: InvitedContact[] = [];
  for (const c of raw) {
    const cand = c as { username?: unknown; walletAddress?: unknown };
    if (typeof cand?.walletAddress !== "string" || !ADDR_RE.test(cand.walletAddress)) continue;
    const a = cand.walletAddress.toLowerCase();
    if (out.some((x) => x.walletAddress.toLowerCase() === a)) continue;
    out.push({
      walletAddress: cand.walletAddress,
      username: typeof cand.username === "string" ? cand.username : "",
    });
  }
  return out;
}

/** The 2.0.3 envelope is {executedWith, data}; error payloads carry
 *  error_code, success payloads carry status — read BOTH generically so a
 *  future field shuffle fails closed, never crashes. */
function readData(res: unknown): Record<string, unknown> {
  return ((res as { data?: unknown } | undefined)?.data ?? {}) as Record<string, unknown>;
}

export async function pickInviteCircle(
  inviteMessage: string = DEFAULT_CONTACT_INVITE_MESSAGE,
): Promise<PickOutcome> {
  if (probeCapability() !== "worldapp") return { status: "failed", code: "no_worldapp" };
  try {
    if (typeof MiniKit.shareContacts !== "function") return { status: "failed", code: "no_sdk" };
    const res = await MiniKit.shareContacts({
      isMultiSelectEnabled: true,
      inviteMessage,
    });
    const data = readData(res);
    if (data.status === "success") {
      void fireHaptic("success");
      return { status: "picked", contacts: cleanContacts(data.contacts) };
    }
    if (data.error_code === "user_rejected") return { status: "cancelled" };
    return { status: "failed", code: typeof data.error_code === "string" ? data.error_code : "generic_error" };
  } catch {
    return { status: "failed", code: "generic_error" };
  }
}

export type ChatOutcome =
  | { status: "sent"; count: number }
  | { status: "cancelled" }
  | { status: "failed"; code: string };

export async function sendCircleInvites(
  usernames: string[],
  message: string = DEFAULT_CONTACT_INVITE_MESSAGE,
): Promise<ChatOutcome> {
  if (probeCapability() !== "worldapp") return { status: "failed", code: "no_worldapp" };
  // canonical @handle form: trim, strip a leading @ (chat.to takes bare names).
  const to = (Array.isArray(usernames) ? usernames : [])
    .map((u) => (typeof u === "string" ? u.trim().replace(/^@+/, "") : ""))
    .filter((u) => u !== "");
  if (to.length === 0) return { status: "failed", code: "no_recipients" };
  try {
    if (typeof MiniKit.chat !== "function") return { status: "failed", code: "no_sdk" };
    const res = await MiniKit.chat({ message, to });
    const data = readData(res);
    if (data.status === "success") {
      void fireHaptic("success");
      return { status: "sent", count: typeof data.count === "number" ? data.count : to.length };
    }
    if (data.error_code === "user_rejected") return { status: "cancelled" };
    return { status: "failed", code: typeof data.error_code === "string" ? data.error_code : "generic_error" };
  } catch {
    return { status: "failed", code: "generic_error" };
  }
}

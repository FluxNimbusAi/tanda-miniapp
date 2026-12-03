// M6-QR-AND-1TAP-SHARE (t_b6e1d2f4) G1/G2 — the ONE canonical share string.
//
// Contract (card-verbatim): QR and copy-link encode BYTE-IDENTICAL URLs —
// exactly `https://<host>/bills/<opaque-id>?invite=<short-token>`. The opaque
// id is the EIP-55 checksum bill address (deterministic for any pasted
// casing, same canonicalization law as lib/inviteLink.billInvitePath). The
// invite token is a SHORT OPAQUE join token: when absent (or malformed) the
// `?invite=` param is OMITTED entirely — never emptied, never guessed.
//
// ISSUANCE / REVOCATION IS SERVER-SIDE. This module only FORMATs a token the
// caller already holds (seat-join grants via /api/seat-grants carry the join
// evidence; an issuer lane may hand a short token as a prop/env in the
// future). Nothing here mints, extends, or revokes anything.
//
// PAYOUT AUTHORITY IS NEVER GRANTED BY THE INVITE TOKEN. The `invite` param
// is a READ-PATH affordance only: no signature/payment encoder in this repo
// reads it (m6QrShare.golden pins this with a source grep over every signing
// module + a fail-closed parseInviteParams check). Money legs still require
// a walletAuth session + on-chain seat + ConfirmPreview — a link is not a key.
//
// The world.org universal deep link (lib/inviteLink) REMAINS the World App
// entry; this canonical host form is what QR and copy-link carry, per the
// card. lib/inviteLink's existing outputs are untouched (legacy goldens).
import { getAddress, isAddress, type Address } from "viem";

/** Production canonical host — single source alongside layout.tsx
 *  openGraph.url and /bills/[id] generateMetadata (app.tandabill.world).
 *  NEXT_PUBLIC_SHARE_HOST overrides for previews; schemeless, lowercase. */
export const DEFAULT_SHARE_HOST = "app.tandabill.world";

/** Short opaque join-token shape: URL-safe, bounded. Anything else fails
 *  closed to "no param" — a malformed token must never leak into a QR. */
export const INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{6,32}$/;

export function shareHost(raw?: string): string {
  const h = (raw ?? process.env.NEXT_PUBLIC_SHARE_HOST ?? DEFAULT_SHARE_HOST)
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  // Hostname-shape gate: junk env values must not reach a share surface.
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(h)
    ? h
    : DEFAULT_SHARE_HOST;
}

/** Canonical absolute HTTPS share URL for one bill. EIP-55 address is the
 *  opaque id; invite param appears ONLY for a well-shaped token. */
export function canonicalShareUrl(args: {
  host?: string;
  bill: Address;
  inviteToken?: string | null;
}): string {
  if (!isAddress(args.bill))
    throw new RangeError(`shareCanonical: not a valid bill address: ${args.bill}`);
  const base = `https://${shareHost(args.host)}/bills/${getAddress(args.bill)}`;
  const token = args.inviteToken ?? null;
  return token !== null && INVITE_TOKEN_RE.test(token)
    ? `${base}?invite=${token}`
    : base;
}

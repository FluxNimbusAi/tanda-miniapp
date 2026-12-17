"use client";

// W2.5-4 (t_edd4a5e9) — one-tap invite share panel for a live bill.
// M6-QR-AND-1TAP-SHARE (t_b6e1d2f4) rework, card-verbatim gates:
//   G1: QR and copy-link encode BYTE-IDENTICAL canonical HTTPS URLs —
//       lib/shareCanonical is the single builder; the old world.org universal
//       deep link STAYS (World App users), but QR + Copy carry the canonical
//       https://<host>/bills/<EIP-55>?invite=<token> string.
//   G2: QR is CLIENT-RENDER ONLY (useEffect + qrcode svg renderer) from that
//       exact same string; no server route encodes anything (pinned golden).
//   G7: share order = native sheet -> (AbortError = NO fall-through, the
//       user's cancel is a decision, not a failure) -> clipboard + toast ->
//       reveal read-only input with the URL selected. A sheet and a toast are
//       NEVER both visible: the toast state is only ever set AFTER the native
//       promise settles.
// M6-MINIKIT-HAPTICS (t_e914a5c7): one decoration fireHaptic('success') on a
// completed native share, capability-gated no-op everywhere else.
// Pure UI/read lane — no bill writes, fully reversible; the invite token is
// presentation-only (issuance/revocation lives server-side, /api/seat-grants).
// P2A-DEVICE-1 (owner phone catch 12-15): the live World App webview showed an
// UNSCANNABLE solid-black square — the wrapper's `[&_path]:fill-black` CSS
// overrode the encoder's white background <path fill="#ffffff"> (CSS beats
// presentation attributes), painting the whole svg black. Now: explicit
// dark/light colors at the encoder + a SOLID WHITE quiet-zone wrapper
// (bg-white p-3 rounded-xl), zero path-level fill overrides. And the panel
// displays exactly ONE canonical link — the second (universal deep-link)
// input was a competing URL on screen; the deep link stays as the MiniKit
// share payload, never as visible text.
import {
  billInvitePath,
  buildBillInviteUrl,
  buildInviteShareText,
  INVITE_SHARE_TITLE,
} from "@/lib/inviteLink";
import { canonicalShareUrl } from "@/lib/shareCanonical";
import { probeCapability } from "@/lib/capability";
import { fireHaptic } from "@/lib/haptics";
import { PORTAL_APP_ID } from "@/lib/portalAnchors";
import { Button } from "@worldcoin/mini-apps-ui-kit-react";
import { MiniKit } from "@worldcoin/minikit-js";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { Address } from "viem";

export type ShareRoute = "minikit" | "web-share" | "clipboard" | "failed";

const STATUS_NOTE: Record<ShareRoute, string> = {
  minikit: "invite shared via World App ✓",
  "web-share": "invite shared via system sheet ✓",
  clipboard: "invite link copied to clipboard",
  failed: "share failed — copy the link instead",
};

/** G7 discriminator: DOMException AbortError (and any error shaped like it —
 *  test stubs may not carry the DOMException brand) means the user CANCELLED
 *  the native sheet. Cancel => no clipboard write, no toast, no reveal. */
export const isAbortError = (e: unknown): boolean =>
  (e as { name?: unknown })?.name === "AbortError";

export const InvitePanel = ({
  bill,
  appId = process.env.NEXT_PUBLIC_APP_ID ?? PORTAL_APP_ID,
  ownerUsername,
  usdc,
  inviteToken = null,
  shareHost,
}: {
  bill: Address;
  appId?: string;
  ownerUsername?: string;
  usdc?: string;
  /** short opaque join token from seat-join data; omitted when absent */
  inviteToken?: string | null;
  /** canonical host override (default app.tandabill.world) */
  shareHost?: string;
}) => {
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [qrSvg, setQrSvg] = useState("");
  const shareInputRef = useRef<HTMLInputElement>(null);

  let url: string | null = null;
  let buildError: string | null = null;
  try {
    // KAIZEN-1 (H1): the shared link carries the deal context - inviter
    // handle, escrow amount, safe internal redirect - so the invitee lands
    // already knowing who/what, before any indexer round-trip.
    // S-29B-2 (D6): invites land on /bills/[id] — the in-app detail route,
    // public-renderable (protected layout redirect is inert) so a signed-out
    // recipient keeps the deep link, and walletAuth now returns them there
    // after mid-invite sign-in.
    url = buildBillInviteUrl(bill, appId, {
      who: ownerUsername,
      amount: usdc,
      route: "bills",
      redirect: billInvitePath(bill, { route: "bills" }),
    });
  } catch (e) {
    buildError = (e as Error).message;
  }

  // G1: the ONE canonical string for QR + copy-link (byte-identical by
  // construction — both lanes read this same value, never a second builder).
  let canonical: string | null = null;
  try {
    canonical = canonicalShareUrl({ host: shareHost, bill, inviteToken });
  } catch {
    canonical = null;
  }

  // G2: client-render only. useEffect never runs on the server; the string
  // handed to the encoder is `qrSource` — the exact copy-link value. Hook
  // sits BEFORE the early return (rules-of-hooks).
  const qrSource = buildError === null && url !== null ? canonical ?? url : null;
  useEffect(() => {
    let live = true;
    setQrSvg("");
    if (qrSource === null) return;
    QRCode.toString(qrSource, {
      type: "svg",
      errorCorrectionLevel: "M",
      // P2A-DEVICE-1: dark-on-white is a contract, not a default — pin it at
      // the encoder so no theme/CSS layer can invert the quiet zone.
      color: { dark: "#000000", light: "#FFFFFF" },
    })
      .then((svg) => {
        if (live) setQrSvg(svg);
      })
      .catch(() => {
        if (live) setQrSvg("");
      });
    return () => {
      live = false;
    };
  }, [qrSource]);

  if (buildError !== null || url === null)
    return (
      <p className="text-xs opacity-60" data-testid="invite-unavailable">
        Invite links unavailable — {buildError ?? "set NEXT_PUBLIC_APP_ID"}.
      </p>
    );
  const link = url;
  const share = canonical ?? url;
  const text = buildInviteShareText(bill, { ownerUsername, usdc });

  const doCopy = async () => {
    try {
      await navigator.clipboard.writeText(share);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setShareNote("clipboard blocked — long-press the link to copy");
    }
  };

  /** G7 last two legs: clipboard + toast, else reveal the read-only input
   *  with the URL selected. Exactly one of these states ever shows. */
  const copyLane = async () => {
    try {
      await navigator.clipboard.writeText(share);
      setShareNote(STATUS_NOTE.clipboard);
    } catch {
      setShareNote(STATUS_NOTE.failed);
      const el = shareInputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    }
  };

  const doShare = async () => {
    const cap = probeCapability();
    try {
      if (cap === "worldapp" && typeof MiniKit.share === "function") {
        // World App users keep the universal deep link (rank-14 wire law);
        // NO `fallback` option: MiniKit's internal fallback would run the
        // clipboard leg a cancelled sheet already vetoed (G7).
        await MiniKit.share({ title: INVITE_SHARE_TITLE, text, url: link });
        setShareNote(STATUS_NOTE.minikit);
        void fireHaptic("success");
        return;
      }
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: INVITE_SHARE_TITLE, text, url: share });
        setShareNote(STATUS_NOTE["web-share"]);
        void fireHaptic("success");
        return;
      }
      await copyLane();
    } catch (e) {
      if (isAbortError(e)) return; // cancelled: sheet stays closed, nothing stacks
      await copyLane(); // native failed for a non-cancel reason -> clipboard + toast
    }
  };

  return (
    <div className="grid gap-1 border-t border-dashed pt-2">
      <p className="text-xs font-semibold opacity-70">Invite your bill</p>
      {/* G1/G2 canonical lane: this input and the QR below carry byte-identical
          strings, and the QR renders only from this exact value. */}
      <input
        ref={shareInputRef}
        readOnly
        value={share}
        aria-label="canonical bill link"
        data-testid="share-url"
        onFocus={(e) => e.currentTarget.select()}
        className="w-full rounded border p-2 font-mono text-[11px] opacity-80"
      />
      {qrSvg && (
        <div
          data-testid="invite-qr"
          role="img"
          aria-label={`QR code linking to ${share}`}
          // P2A-DEVICE-1: solid white quiet zone, dark modules only. The old
          // [&_path]:fill-black painted the white background path black (CSS
          // fill beats the svg's presentation attribute) -> unreadable square.
          className="flex justify-center py-1 [&_svg]:h-32 [&_svg]:w-32 [&_svg]:rounded-lg"
        >
          <div className="w-fit rounded-xl bg-white p-3" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        </div>
      )}
      {/* P2A-DEVICE-1: the duplicate `invite-url` input (world.org deep link)
          is GONE — one canonical link on screen. `link` stays the MiniKit
          share payload above (rank-14 wire law, untouched). */}
      <div className="flex gap-1">
        <Button onClick={() => void doCopy()} variant="tertiary" size="sm">
          {copied ? "Copied ✓" : "Copy link"}
        </Button>
        <Button onClick={() => void doShare()} variant="secondary" size="sm">
          Share invite
        </Button>
      </div>
      {/* G1-F viral chips: 1-tap WhatsApp / Telegram / X beside the native
          sheet. G1/G2 canonical share-url + invite-qr pins stay byte-identical. */}
      <div className="flex flex-wrap gap-1.5" data-testid="invite-share-chips">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(`${text} ${share}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          data-tap-tight
          data-testid="invite-share-whatsapp"
          className="inline-flex h-8 items-center rounded-lg bg-[#172554] px-2.5 text-[11px] font-semibold text-[#DBEAFE]"
        >
          WhatsApp
        </a>
        <a
          href={`https://t.me/share/url?url=${encodeURIComponent(share)}&text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noopener noreferrer"
          data-tap-tight
          data-testid="invite-share-telegram"
          className="inline-flex h-8 items-center rounded-lg bg-[#3B82F6] px-2.5 text-[11px] font-semibold text-white"
        >
          Telegram
        </a>
        <a
          href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(share)}`}
          target="_blank"
          rel="noopener noreferrer"
          data-tap-tight
          data-testid="invite-share-x"
          className="inline-flex h-8 items-center rounded-lg bg-[#93C5FD] px-2.5 text-[11px] font-semibold text-[#0B0D12]"
        >
          X
        </a>
      </div>
      {shareNote && (
        <p className="text-xs opacity-60" data-testid="invite-status">
          {shareNote}
        </p>
      )}
    </div>
  );
};

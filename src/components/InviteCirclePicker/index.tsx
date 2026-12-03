"use client";

// M6B-WORLD-NATIVE-POLISH (t_9d4e6a12): the 1-tap World App circle invite on
// /create. Renders ONLY when the ONE capability probe (lib/capability) says
// 'worldapp' — NO_DEAD_BUTTONS law: a plain browser sees nothing it could
// tap into a void; the manual @handle chip stays the only circle lane there.
// Lanes: shareContacts -> the parent's circle array (the on-chain wire,
// 1 tap, multi-select); chat -> DM invite to the just-picked @handles.
// A native-sheet CANCEL is a decision, not a failure: cancelled outcomes
// produce NO toast and NO state write (InvitePanel G7 AbortError-law
// analogue; pinned golden m6bWorldNative).
import { useEffect, useRef, useState } from "react";
import { probeCapability } from "@/lib/capability";
import {
  pickInviteCircle,
  sendCircleInvites,
  type InvitedContact,
} from "@/lib/worldInvite";
import { TopToast } from "@/components/TopToast";

export const InviteCirclePicker = ({
  onAdd,
  inviteMessage,
  chatMessage,
}: {
  /** dedupe + cap against the live circle; returns the seats actually added */
  onAdd: (contacts: InvitedContact[]) => number;
  inviteMessage?: string;
  chatMessage?: string;
}) => {
  const [inWA, setInWA] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<InvitedContact[]>([]);
  const [toast, setToast] = useState("");
  // Generation guard (CreateBillForm resolve-lane precedent): a rapid double
  // tap must never let an EARLIER native-sheet answer write state after a
  // newer one owns the surface.
  const genRef = useRef(0);

  useEffect(() => {
    setInWA(probeCapability() === "worldapp");
  }, []);

  if (!inWA) return null;

  async function openPicker() {
    if (busy) return;
    setBusy(true);
    const gen = ++genRef.current;
    const outcome = await pickInviteCircle(inviteMessage);
    if (gen !== genRef.current) return; // a newer flow owns the surface now
    setBusy(false);
    if (outcome.status === "cancelled") return; // cancel = no toast, no write
    if (outcome.status === "failed") {
      setToast("Couldn\u2019t open the World App friend picker — add them by hand.");
      return;
    }
    setPicked(outcome.contacts);
    const added = onAdd(outcome.contacts);
    setToast(
      added === 1
        ? "1 friend added to your circle"
        : added > 1
          ? `${added} friends added to your circle`
          : "Those friends are already in your circle",
    );
  }

  async function sendInvites() {
    if (busy) return;
    const handles = picked.map((c) => c.username).filter((u) => u !== "");
    if (handles.length === 0) return;
    setBusy(true);
    const outcome = await sendCircleInvites(handles, chatMessage);
    setBusy(false);
    if (outcome.status === "cancelled") return;
    if (outcome.status === "failed") {
      setToast("World App chat didn\u2019t confirm — your circle is still set.");
      return;
    }
    setToast(
      outcome.count === 1 ? "Invite sent to 1 friend" : `Invite sent to ${outcome.count} friends`,
    );
  }

  return (
    <div data-testid="invite-circle-picker" className="flex flex-wrap gap-2">
      <button
        type="button"
        data-testid="invite-picker-open"
        disabled={busy}
        onClick={() => void openPicker()}
        className="min-h-[44px] rounded-full border border-sky-500/60 px-4 text-sm font-semibold text-sky-300 disabled:opacity-60"
      >
        Invite circle from World App
      </button>
      {picked.some((c) => c.username !== "") && (
        <button
          type="button"
          data-testid="invite-chat-send"
          disabled={busy}
          onClick={() => void sendInvites()}
          className="min-h-[44px] rounded-full bg-sky-500/15 px-4 text-sm font-semibold text-sky-200 disabled:opacity-60"
        >
          Send invite in chat
        </button>
      )}
      <TopToast text={toast} onDismiss={() => setToast("")} />
    </div>
  );
};

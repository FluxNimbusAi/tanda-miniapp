"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { MiniKit } from "@worldcoin/minikit-js";
import { probeCapability } from "@/lib/capability";
import { CONFIG } from "@/lib/config";
import { fireHaptic } from "@/lib/haptics";
import {
  VALID_CE_LOCALES,
  VALID_FRICTION_TOPICS,
  type CeFrictionTopic,
  type CeLocale,
  type CeReaction,
} from "@/lib/ceKaizenAirlock";
import {
  deriveContactProfiles,
  readLocalContacts,
  type ContactPrefillProfile,
} from "@/lib/billContextMemory";
import { sendCircleInvites } from "@/lib/worldInvite";
import {
  VALID_DOORS,
  buildDualDoorInviteLinks,
  clearPersonalConciergeMemory,
  deriveUserLifecyclePlan,
  readConciergeMemory,
  readSavedKaizenReceipts,
  recordSavedKaizenReceipt,
  summarizePersonalConciergeMemory,
  writeConciergeMemory,
  type ConciergeMemorySummary,
  type SavedConciergeReceipt,
  type WelcomeDoor,
} from "@/lib/userConcierge";

export interface UserConciergeCardProps {
  variant?: "profile" | "welcome";
  verified?: boolean;
  walletAddress?: string | null;
  userHandle?: string | null;
  initialDoor?: WelcomeDoor;
  initialLocale?: CeLocale;
  invitedBy?: string | null;
  exploredSandbox?: boolean;
}

type BillRow = {
  bill_id?: string;
  status?: string;
  amount_units?: string | number | null;
  counterparty?: string;
  counterparty_name?: string;
  token?: string | null;
};

const DOOR_LABEL: Record<WelcomeDoor, string> = {
  both: "TandaBill + Trust",
  tandabill: "TandaBill Escrow",
  trust: "TandaHBS Trust",
};

const LOCALE_LABEL: Record<CeLocale, string> = {
  en: "EN",
  es: "ES",
  pt: "PT",
  id: "ID",
};

const REACTION_LABEL: Record<CeReaction, string> = {
  clear: "Clear flow",
  simpler: "Make simpler",
  idea: "Share idea",
  bot: "Agent / API",
};

const TOPIC_LABEL: Record<CeFrictionTopic, string> = {
  approvals: "Approvals",
  "refund-72h": "72h Rescue",
  "guest-limits": "Guest Limits",
  "invite-flow": "Invite Flow",
  "agent-json": "Agent / MCP",
  "hbs-progression": "HBS Bands & Contributions",
};

function isTerminalBill(status?: string): boolean {
  const s = (status ?? "").toLowerCase();
  return (
    s.includes("execut") ||
    s.includes("settl") ||
    s.includes("paid") ||
    s.includes("refund") ||
    s.includes("closed")
  );
}

function isActionableClaimOrRescue(status?: string): boolean {
  const s = (status ?? "").toLowerCase();
  return (
    s.includes("claim") ||
    s.includes("ready") ||
    s.includes("expir") ||
    s.includes("rescue") ||
    s.includes("confirm")
  );
}

export function UserConciergeCard({
  variant = "profile",
  verified = false,
  walletAddress = null,
  userHandle = null,
  initialDoor = "both",
  initialLocale = "en",
  invitedBy = null,
  exploredSandbox = false,
}: UserConciergeCardProps) {
  const baseId = useId();
  const [door, setDoor] = useState<WelcomeDoor>(initialDoor);
  const [locale, setLocale] = useState<CeLocale>(initialLocale);
  const [inWorldApp, setInWorldApp] = useState(false);

  const [openBillsCount, setOpenBillsCount] = useState(0);
  const [claimOrRescueCount, setClaimOrRescueCount] = useState(0);
  const [settledBillsCount, setSettledBillsCount] = useState(0);
  const [circlePeers, setCirclePeers] = useState<ContactPrefillProfile[]>([]);

  const [savedReceipts, setSavedReceipts] = useState<SavedConciergeReceipt[]>([]);
  const [memSummary, setMemSummary] = useState<ConciergeMemorySummary>({
    hasConciergeProfile: false,
    savedReceiptsCount: 0,
    billContextsCount: 0,
    contactsCount: 0,
    totalLocalItems: 0,
  });

  const [qrSvg, setQrSvg] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [copyVisible, setCopyVisible] = useState(false);
  const lastCopyTextRef = useRef("");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [shareNote, setShareNote] = useState("");

  const [chatHandle, setChatHandle] = useState("");
  const [chatTouched, setChatTouched] = useState(false);
  const [chatStatus, setChatStatus] = useState("");

  const [reaction, setReaction] = useState<CeReaction>("clear");
  const [frictionTopic, setFrictionTopic] = useState<CeFrictionTopic>("invite-flow");
  const [note, setNote] = useState("");
  const [noteTouched, setNoteTouched] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const [wipeStatus, setWipeStatus] = useState("");
  const [wipeVisible, setWipeVisible] = useState(false);

  useEffect(() => {
    setInWorldApp(probeCapability() === "worldapp");
    const existing = readConciergeMemory();
    const resolvedDoor = existing?.preferredDoor ?? initialDoor;
    const resolvedLocale = initialLocale !== "en" ? initialLocale : existing?.locale ?? initialLocale;
    setDoor(resolvedDoor);
    setLocale(resolvedLocale);
    writeConciergeMemory({
      preferredDoor: resolvedDoor,
      locale: resolvedLocale,
      invitedBy: invitedBy ?? existing?.invitedBy ?? null,
      exploredSandbox: exploredSandbox || existing?.exploredSandbox || false,
    });
    setSavedReceipts(readSavedKaizenReceipts());
    setCirclePeers(
      deriveContactProfiles({
        bills: [],
        localContacts: readLocalContacts(walletAddress),
        excludeWallet: walletAddress,
      }).slice(0, 4),
    );
    setMemSummary(summarizePersonalConciergeMemory());

    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [exploredSandbox, initialDoor, initialLocale, invitedBy, walletAddress]);

  useEffect(() => {
    if (!walletAddress || !/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
      setOpenBillsCount(0);
      setClaimOrRescueCount(0);
      setSettledBillsCount(0);
      return;
    }
    let active = true;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    fetch(`/api/bills-for?address=${encodeURIComponent(walletAddress)}&live=1`, {
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { bills?: BillRow[] } | null) => {
        if (!active || !data || !Array.isArray(data.bills)) return;
        let open = 0;
        let actionable = 0;
        let settled = 0;
        for (const row of data.bills) {
          if (isTerminalBill(row.status)) {
            settled += 1;
          } else {
            open += 1;
            if (isActionableClaimOrRescue(row.status)) actionable += 1;
          }
        }
        setOpenBillsCount(open);
        setClaimOrRescueCount(actionable);
        setSettledBillsCount(settled);
        setCirclePeers(
          deriveContactProfiles({
            bills: data.bills,
            localContacts: readLocalContacts(walletAddress),
            excludeWallet: walletAddress,
          }).slice(0, 4),
        );
      })
      .catch(() => {
        /* fail-soft when offline or sandboxed */
      })
      .finally(() => {
        clearTimeout(timer);
      });
    return () => {
      active = false;
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [walletAddress]);

  const inviteLinks = useMemo(
    () =>
      buildDualDoorInviteLinks({
        door,
        inviterHandle: userHandle ?? invitedBy,
        locale,
      }),
    [door, invitedBy, locale, userHandle],
  );

  useEffect(() => {
    let live = true;
    setQrSvg("");
    QRCode.toString(inviteLinks.canonicalWelcomeUrl, {
      type: "svg",
      errorCorrectionLevel: "M",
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
  }, [inviteLinks.canonicalWelcomeUrl]);

  const plan = useMemo(
    () =>
      deriveUserLifecyclePlan({
        signedIn: verified || Boolean(walletAddress),
        locale,
        preferredDoor: door,
        invitedBy,
        exploredSandbox,
        openBillsCount,
        claimOrRescueCount,
        settledBillsCount,
        savedReceipts,
      }),
    [
      claimOrRescueCount,
      door,
      exploredSandbox,
      invitedBy,
      locale,
      openBillsCount,
      savedReceipts,
      settledBillsCount,
      verified,
      walletAddress,
    ],
  );

  const chatHandleClean = chatHandle.trim().replace(/^@+/, "");
  const chatHandleInvalid =
    chatTouched &&
    chatHandleClean.length > 0 &&
    !/^[A-Za-z0-9_.-]{1,32}$/.test(chatHandleClean);

  const trimmedNote = note.trim();
  const noteInvalid =
    noteTouched && trimmedNote.length > 0 && trimmedNote.length < 12;

  function onSelectDoor(nextDoor: WelcomeDoor) {
    setDoor(nextDoor);
    writeConciergeMemory({ preferredDoor: nextDoor });
    setMemSummary(summarizePersonalConciergeMemory());
  }

  function onSelectLocale(nextLocale: CeLocale) {
    setLocale(nextLocale);
    writeConciergeMemory({ locale: nextLocale });
    setMemSummary(summarizePersonalConciergeMemory());
  }

  function announceCopy(ok: boolean) {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    const baseMsg = ok ? "Invite link copied" : "Copy blocked — select link above";
    const msg =
      lastCopyTextRef.current === baseMsg ? `${baseMsg}\u00A0` : baseMsg;
    lastCopyTextRef.current = baseMsg;
    setCopyStatus(msg);
    setCopyVisible(true);
    copyTimerRef.current = setTimeout(() => {
      setCopyVisible(false);
    }, 2200);
  }

  async function onCopyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLinks.canonicalWelcomeUrl);
      announceCopy(true);
    } catch {
      announceCopy(false);
    }
  }

  async function onShareInvite() {
    setShareNote("");
    try {
      if (inWorldApp && typeof MiniKit.share === "function") {
        await MiniKit.share({
          title: inviteLinks.shareTitle,
          text: inviteLinks.shareText,
          url: inviteLinks.worldAppUniversalUrl,
        });
        setShareNote("Shared inside World App ✓");
        void fireHaptic("success");
        return;
      }
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: inviteLinks.shareTitle,
          text: inviteLinks.shareText,
          url: inviteLinks.canonicalWelcomeUrl,
        });
        setShareNote("Shared via system sheet ✓");
        void fireHaptic("success");
        return;
      }
      await onCopyInvite();
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      await onCopyInvite();
    }
  }

  async function onSendWorldChat() {
    setChatTouched(true);
    setChatStatus("");
    if (!chatHandleClean || !/^[A-Za-z0-9_.-]{1,32}$/.test(chatHandleClean)) {
      setChatStatus("Enter a valid World @username first.");
      return;
    }
    const outcome = await sendCircleInvites(
      [chatHandleClean],
      `${inviteLinks.shareText} ${inviteLinks.worldAppUniversalUrl}`,
    );
    if (outcome.status === "sent") {
      setChatStatus(`Invited @${chatHandleClean} in World Chat ✓`);
      setChatHandle("");
    } else if (outcome.status === "cancelled") {
      setChatStatus("World Chat invite cancelled.");
    } else {
      setChatStatus("World Chat unavailable here — copy or share the invite link instead.");
    }
  }

  async function onSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    setNoteTouched(true);
    setFeedbackBanner(null);
    setFeedbackError(null);
    if (trimmedNote.length > 0 && trimmedNote.length < 12) {
      setFeedbackError("Please write at least 12 characters or leave the note blank for a 1-tap pulse.");
      return;
    }
    setSubmittingFeedback(true);
    try {
      const res = await fetch("/api/ce-kaizen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          track: variant === "welcome" ? "quick" : "epic",
          persona: "everyday",
          reaction,
          focusStep: plan.stageNumber,
          frictionTopic,
          locale,
          handle: userHandle ? `@${userHandle}` : walletAddress ?? "anonymous",
          note: trimmedNote,
          interaction: {
            stepsVisited: 3,
            chaptersVisited: 1,
            testedRescue: true,
            checkedPeer: true,
            personaSwitches: 0,
            dwellBucket: trimmedNote.length >= 12 ? "engaged" : "glance",
          },
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            error?: string;
            record?: {
              receiptId: string;
              reaction: CeReaction;
              persona: "everyday" | "venture" | "agent";
              frictionTopic?: CeFrictionTopic | null;
              createdAtIso: string;
              stewardshipEligibility: string;
            };
          }
        | null;
      if (!res.ok || !data?.ok || !data.record) {
        setFeedbackError(
          data?.error ?? "Unable to log feedback right now — email support@fluxnimbusai.com anytime.",
        );
        return;
      }
      const nextReceipts = recordSavedKaizenReceipt({
        receiptId: data.record.receiptId,
        reaction: data.record.reaction,
        persona: data.record.persona,
        frictionTopic: data.record.frictionTopic ?? frictionTopic,
        createdAtIso: data.record.createdAtIso,
        eligibility: data.record.stewardshipEligibility,
      });
      setSavedReceipts(nextReceipts);
      setMemSummary(summarizePersonalConciergeMemory());
      setNote("");
      setNoteTouched(false);
      setFeedbackBanner(
        `Logged ${data.record.receiptId} (0 immediate HBS points; Swarm reviews within 24h).`,
      );
    } catch {
      setFeedbackError(
        "Network hiccup while submitting — write to support@fluxnimbusai.com anytime.",
      );
    } finally {
      setSubmittingFeedback(false);
    }
  }

  function onClearLocalMemory() {
    const updated = clearPersonalConciergeMemory();
    setSavedReceipts([]);
    setCirclePeers([]);
    setMemSummary(updated);
    setWipeStatus("Local concierge and circle memory cleared; Chain-480 receipts stay intact.");
    setWipeVisible(true);
  }

  const chatErrorId = `${baseId}-chat-err`;
  const noteHintId = `${baseId}-note-hint`;
  const noteErrorId = `${baseId}-note-err`;
  const welcomeTitle =
    userHandle && userHandle.trim()
      ? `Personal Concierge · @${userHandle.replace(/^@+/, "")}`
      : invitedBy
        ? `Personal Concierge · Invited by @${invitedBy.replace(/^@+/, "")}`
        : "Personal Users & Retention Concierge";

  return (
    <article
      data-testid="user-concierge-card"
      aria-labelledby={`${baseId}-concierge-title`}
      className="w-full rounded-2xl border border-card-edge/40 bg-surface p-4 text-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="concierge-stage-badge"
              className="inline-flex items-center rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-400"
            >
              {plan.stageLabel}
            </span>
            <span className="text-[11px] text-slate-400">24h Swarm reply · $0.00 MVP fee</span>
          </div>
          <h2 id={`${baseId}-concierge-title`} className="mt-1.5 text-base font-bold text-foreground">
            {welcomeTitle}
          </h2>
          <p className="mt-0.5 text-xs font-medium text-sky-400">{plan.headline}</p>
        </div>

        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label="Concierge language"
          data-testid="concierge-locale-bar"
        >
          {VALID_CE_LOCALES.map((loc) => (
            <button
              key={loc}
              type="button"
              aria-pressed={locale === loc}
              data-testid={`concierge-lang-${loc}`}
              onClick={() => onSelectLocale(loc)}
              className="min-h-[44px] rounded-lg px-2.5 text-xs font-semibold"
            >
              {LOCALE_LABEL[loc]}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-300">{plan.summary}</p>

      {(openBillsCount > 0 || claimOrRescueCount > 0 || settledBillsCount > 0) && (
        <div
          data-testid="concierge-circle-metrics"
          className="mt-3 grid grid-cols-3 gap-2 text-center"
        >
          <div className="rounded-xl border border-white/10 bg-surface-2 px-2 py-2">
            <p className="text-[11px] text-slate-400">Open</p>
            <p className="money text-sm font-bold text-foreground">{openBillsCount}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-surface-2 px-2 py-2">
            <p className="text-[11px] text-slate-400">Action Ready</p>
            <p className="money text-sm font-bold text-sky-400">{claimOrRescueCount}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-surface-2 px-2 py-2">
            <p className="text-[11px] text-slate-400">Resolved</p>
            <p className="money text-sm font-bold text-emerald-400">{settledBillsCount}</p>
          </div>
        </div>
      )}

      {circlePeers.length > 0 && (
        <div className="mt-3" data-testid="concierge-trusted-peers">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Quick-Split Trusted Circle
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {circlePeers.map((peer) => {
              const targetToken = peer.username ? `@${peer.username}` : peer.address;
              const amtParam = peer.halfAmount ?? peer.lastAmount ?? "";
              const href = amtParam
                ? `/create?to=${encodeURIComponent(targetToken)}&amount=${encodeURIComponent(amtParam)}`
                : `/create?to=${encodeURIComponent(targetToken)}`;
              return (
                <Link
                  key={peer.address}
                  href={href}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-sky-500/40 bg-sky-500/10 px-3 text-xs font-medium text-sky-300"
                >
                  {peer.displayLabel}
                  {amtParam ? ` · ${amtParam} ${peer.tokenSym}` : ""}
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Link
          href={plan.primaryCtaHref}
          data-testid="concierge-next-cta"
          style={{ color: "var(--background)" }}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-rose-500 px-4 text-center text-xs font-bold text-background"
        >
          {plan.primaryCtaLabel}
        </Link>
        {plan.secondaryCtaHref.startsWith("https://") ? (
          <a
            href={plan.secondaryCtaHref}
            target="_blank"
            rel="noreferrer"
            data-testid="concierge-secondary-cta"
            style={{ color: "var(--background)" }}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-sky-500 px-4 text-center text-xs font-bold text-background"
          >
            {plan.secondaryCtaLabel}
          </a>
        ) : (
          <Link
            href={plan.secondaryCtaHref}
            data-testid="concierge-secondary-cta"
            style={{ color: "var(--background)" }}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-sky-500 px-4 text-center text-xs font-bold text-background"
          >
            {plan.secondaryCtaLabel}
          </Link>
        )}
      </div>

      {/* Dual-Door Invite Studio (native <details>; no headings inside <summary>) */}
      <details
        data-testid="concierge-invite-drawer"
        open={variant === "welcome"}
        className="mt-3 rounded-xl border border-white/10 bg-surface-2 p-3"
      >
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-foreground">
          <span>Invite Friends to TandaBill or TandaHBS Trust</span>
          <span aria-hidden="true" className="text-sky-400">
            ▾
          </span>
        </summary>

        <div className="mt-3 flex flex-col gap-2.5 border-t border-white/10 pt-3">
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Choose invite door">
            {VALID_DOORS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={door === d}
                data-testid={`concierge-door-${d}`}
                onClick={() => onSelectDoor(d)}
                className="min-h-[44px] rounded-lg px-2 text-[11px] font-semibold leading-tight"
              >
                {DOOR_LABEL[d]}
              </button>
            ))}
          </div>

          <p className="text-xs leading-relaxed text-slate-300">{inviteLinks.shareText}</p>

          <label htmlFor={`${baseId}-share-url`} className="sr-only">
            Shareable dual-door welcome link
          </label>
          <input
            id={`${baseId}-share-url`}
            readOnly
            value={inviteLinks.canonicalWelcomeUrl}
            data-testid="concierge-share-url"
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-lg font-mono text-[11px] text-slate-200"
          />

          {qrSvg && (
            <div
              data-testid="concierge-invite-qr"
              role="img"
              aria-label={`QR code for ${inviteLinks.canonicalWelcomeUrl}`}
              className="flex justify-center py-1 [&_svg]:h-32 [&_svg]:w-32"
            >
              <div
                className="w-fit rounded-xl bg-white p-3"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="concierge-copy-btn"
              onClick={() => void onCopyInvite()}
              className="min-h-[44px] rounded-xl px-4 text-xs font-semibold"
            >
              Copy invite link
            </button>
            <span
              role="status"
              data-testid="concierge-copy-status"
              className={`text-xs text-emerald-400 transition-opacity duration-200 ${
                copyVisible ? "opacity-100" : "opacity-0"
              }`}
            >
              {copyStatus}
            </span>
            <button
              type="button"
              data-btn-tone="sky"
              data-testid="concierge-share-btn"
              onClick={() => void onShareInvite()}
              className="ml-auto min-h-[44px] rounded-xl px-4 text-xs font-bold"
            >
              Share invite
            </button>
          </div>
          {shareNote && (
            <p className="text-xs text-sky-400" data-testid="concierge-share-note">
              {shareNote}
            </p>
          )}

          {inWorldApp && (
            <div className="mt-1 border-t border-white/10 pt-2.5">
              <p id={`${baseId}-chat-hint`} className="mb-1 text-[11px] text-slate-400">
                Direct World Chat invite (format: @username)
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={chatHandle}
                  onChange={(e) => setChatHandle(e.target.value)}
                  onBlur={() => setChatTouched(true)}
                  placeholder="@friend"
                  aria-label="Friend World username"
                  aria-invalid={chatHandleInvalid ? "true" : "false"}
                  aria-describedby={
                    chatHandleInvalid
                      ? `${baseId}-chat-hint ${chatErrorId}`
                      : `${baseId}-chat-hint`
                  }
                  data-testid="concierge-chat-input"
                  className="min-w-0 flex-1 rounded-lg text-xs"
                />
                <button
                  type="button"
                  data-testid="concierge-chat-send"
                  onClick={() => void onSendWorldChat()}
                  className="min-h-[44px] shrink-0 rounded-lg px-3 text-xs font-semibold"
                >
                  Send Chat
                </button>
              </div>
              {chatHandleInvalid && (
                <p id={chatErrorId} className="mt-1 text-xs text-rose-400">
                  Error: Enter letters, numbers, dots, underscores, or hyphens.
                </p>
              )}
              {chatStatus && (
                <p className="mt-1 text-xs text-sky-400" data-testid="concierge-chat-status">
                  {chatStatus}
                </p>
              )}
            </div>
          )}
        </div>
      </details>

      {/* Personal Feedback & Closed-Loop Manager (no headings inside <summary>) */}
      <details
        data-testid="concierge-feedback-drawer"
        className="mt-2.5 rounded-xl border border-white/10 bg-surface-2 p-3"
      >
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-foreground">
          <span>Feedback, 24h Support &amp; You Said, We Shipped</span>
          <span aria-hidden="true" className="text-sky-400">
            ▾
          </span>
        </summary>

        <form onSubmit={(e) => void onSubmitFeedback(e)} className="mt-3 flex flex-col gap-2.5 border-t border-white/10 pt-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Feedback reaction">
            {(["clear", "simpler", "idea", "bot"] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={reaction === r}
                data-testid={`concierge-react-${r}`}
                onClick={() => setReaction(r)}
                className="min-h-[44px] rounded-lg px-2.5 text-[11px] font-semibold"
              >
                {REACTION_LABEL[r]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Feedback topic">
            {VALID_FRICTION_TOPICS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={frictionTopic === t}
                data-testid={`concierge-topic-${t}`}
                onClick={() => setFrictionTopic(t)}
                className="min-h-[44px] rounded-lg px-2.5 text-[11px] font-medium"
              >
                {TOPIC_LABEL[t]}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor={`${baseId}-fb-note`} className="block text-xs font-semibold text-foreground">
              Personal note to the Swarm (optional)
            </label>
            <p id={noteHintId} className="mb-1 mt-0.5 text-[11px] text-slate-400">
              Write 12+ characters to qualify your receipt for Swarm PR triage (0 immediate HBS points on submit).
            </p>
            <textarea
              id={`${baseId}-fb-note`}
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => setNoteTouched(true)}
              aria-invalid={noteInvalid ? "true" : "false"}
              aria-describedby={noteInvalid ? `${noteHintId} ${noteErrorId}` : noteHintId}
              placeholder="Tell us what felt confusing or what would help your group most..."
              data-testid="concierge-feedback-note"
              className="w-full rounded-lg py-2 text-xs"
            />
            {noteInvalid && (
              <p id={noteErrorId} className="mt-1 text-xs text-rose-400">
                Error: Add at least 12 characters or clear the text box for a 1-tap pulse.
              </p>
            )}
          </div>

          <button
            type="submit"
            data-cta=""
            disabled={submittingFeedback}
            data-testid="concierge-feedback-submit"
            className="min-h-[44px] w-full rounded-xl text-xs font-bold"
          >
            {submittingFeedback ? "Sending to Gate-0 Airlock…" : "Send Feedback & Save Receipt"}
          </button>

          {feedbackBanner && (
            <p role="status" data-testid="concierge-feedback-ok" className="text-xs text-emerald-400">
              {feedbackBanner}
            </p>
          )}
          {feedbackError && (
            <p role="alert" data-testid="concierge-feedback-err" className="text-xs text-rose-400">
              {feedbackError}
            </p>
          )}

          {savedReceipts.length > 0 && (
            <div data-testid="concierge-saved-receipts" className="rounded-lg border border-white/10 bg-background/60 p-2.5">
              <p className="text-[11px] font-semibold text-sky-400">Your Saved Gate-0 Receipts</p>
              <ul className="mt-1 space-y-1">
                {savedReceipts.slice(0, 4).map((r) => (
                  <li key={r.receiptId} className="font-mono text-[11px] text-slate-300">
                    {r.receiptId} · {r.reaction}
                    {r.frictionTopic ? ` · ${r.frictionTopic}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div data-testid="concierge-shipped-loops" className="rounded-lg border border-white/10 bg-background/60 p-2.5">
            <p className="text-[11px] font-semibold text-emerald-400">You Said, We Shipped</p>
            <ul className="mt-1.5 space-y-1.5">
              {plan.matchedShippedLoops.map((loop) => (
                <li key={loop.id} className="text-[11px] leading-snug text-slate-300">
                  <span className="font-semibold text-foreground">{loop.id}:</span> {loop.title} ({loop.source})
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href={`mailto:${CONFIG.social.email}`}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 font-medium text-sky-300"
            >
              Email {CONFIG.social.email}
            </a>
            <a
              href={CONFIG.supportUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 font-medium text-sky-300"
            >
              Support Center
            </a>
          </div>

          <div
            data-testid="concierge-memory-controls"
            className="border-t border-white/10 pt-2.5"
          >
            <p className="text-[11px] text-slate-400">
              Device memory sovereignty: {memSummary.totalLocalItems} local item(s) ({memSummary.savedReceiptsCount} receipt(s), {memSummary.contactsCount} circle contact(s)). Chain-480 receipts stay immutable on-chain.
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="concierge-clear-memory"
                onClick={onClearLocalMemory}
                className="min-h-[44px] rounded-lg px-3 text-xs font-medium text-slate-200"
              >
                Clear local concierge memory
              </button>
              <span
                role="status"
                data-testid="concierge-wipe-status"
                className={`text-xs text-sky-400 transition-opacity duration-200 ${
                  wipeVisible ? "opacity-100" : "opacity-0"
                }`}
              >
                {wipeStatus}
              </span>
            </div>
          </div>
        </form>
      </details>
    </article>
  );
}

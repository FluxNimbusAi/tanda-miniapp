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
  CONCIERGE_UI_COPY,
  VALID_DOORS,
  buildDualDoorInviteLinks,
  clearPersonalConciergeMemory,
  deriveUserLifecyclePlan,
  getAllLifecycleStages,
  previewLifecycleStagePlan,
  readConciergeMemory,
  readSavedKaizenReceipts,
  recordSavedKaizenReceipt,
  summarizePersonalConciergeMemory,
  writeConciergeMemory,
  type ConciergeMemorySummary,
  type SavedConciergeReceipt,
  type UserLifecycleStage,
  type WelcomeDoor,
} from "@/lib/userConcierge";

export interface UserConciergeCardProps {
  variant?: "profile" | "welcome";
  verified?: boolean;
  walletAddress?: string | null;
  userHandle?: string | null;
  initialDoor?: WelcomeDoor;
  initialLocale?: CeLocale;
  localeOverride?: CeLocale;
  onLocaleChange?: (nextLocale: CeLocale) => void;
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

const LOCALE_LABEL: Record<CeLocale, string> = {
  en: "EN",
  es: "ES",
  pt: "PT",
  id: "ID",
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
  localeOverride,
  onLocaleChange,
  invitedBy = null,
  exploredSandbox = false,
}: UserConciergeCardProps) {
  const baseId = useId();
  const [door, setDoor] = useState<WelcomeDoor>(initialDoor);
  const [locale, setLocale] = useState<CeLocale>(localeOverride ?? initialLocale);
  const [inWorldApp, setInWorldApp] = useState(false);

  const [openBillsCount, setOpenBillsCount] = useState(0);
  const [claimOrRescueCount, setClaimOrRescueCount] = useState(0);
  const [settledBillsCount, setSettledBillsCount] = useState(0);
  const [circlePeers, setCirclePeers] = useState<ContactPrefillProfile[]>([]);
  const [previewStage, setPreviewStage] = useState<UserLifecycleStage | null>(null);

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
    if (localeOverride) {
      setLocale(localeOverride);
    }
  }, [localeOverride]);

  useEffect(() => {
    setInWorldApp(probeCapability() === "worldapp");
    const existing = readConciergeMemory();
    const resolvedDoor = existing?.preferredDoor ?? initialDoor;
    const resolvedLocale =
      localeOverride ??
      (initialLocale !== "en" ? initialLocale : existing?.locale ?? initialLocale);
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
  }, [exploredSandbox, initialDoor, initialLocale, invitedBy, localeOverride, walletAddress]);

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

  const ui = CONCIERGE_UI_COPY[locale];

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

  const livePlan = useMemo(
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

  const displayedPlan = useMemo(() => {
    if (!previewStage || previewStage === livePlan.stage) return livePlan;
    return previewLifecycleStagePlan(previewStage, {
      locale,
      preferredDoor: door,
      invitedBy,
      savedReceipts,
    });
  }, [door, invitedBy, livePlan, locale, previewStage, savedReceipts]);

  const allStages = useMemo(() => getAllLifecycleStages(locale), [locale]);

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
    onLocaleChange?.(nextLocale);
  }

  function announceCopy(ok: boolean) {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    const baseMsg = ok ? ui.copiedOk : ui.copyBlocked;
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
        setShareNote(ui.sharedWa);
        void fireHaptic("success");
        return;
      }
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: inviteLinks.shareTitle,
          text: inviteLinks.shareText,
          url: inviteLinks.canonicalWelcomeUrl,
        });
        setShareNote(ui.sharedSys);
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
      setChatStatus(ui.chatInvalid);
      return;
    }
    const outcome = await sendCircleInvites(
      [chatHandleClean],
      `${inviteLinks.shareText} ${inviteLinks.worldAppUniversalUrl}`,
    );
    if (outcome.status === "sent") {
      setChatStatus(`${ui.chatSentPrefix} @${chatHandleClean} in World Chat ✓`);
      setChatHandle("");
    } else if (outcome.status === "cancelled") {
      setChatStatus(ui.chatCancelled);
    } else {
      setChatStatus(ui.chatUnavailable);
    }
  }

  async function onSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    setNoteTouched(true);
    setFeedbackBanner(null);
    setFeedbackError(null);
    if (trimmedNote.length > 0 && trimmedNote.length < 12) {
      setFeedbackError(ui.noteInvalid);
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
          focusStep: displayedPlan.stageNumber,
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
          data?.error ?? `Unable to log right now — email ${CONFIG.social.email} anytime.`,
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
        `Network hiccup while submitting — write to ${CONFIG.social.email} anytime.`,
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
    setWipeStatus(ui.wipedStatus);
    setWipeVisible(true);
  }

  const chatErrorId = `${baseId}-chat-err`;
  const noteHintId = `${baseId}-note-hint`;
  const noteErrorId = `${baseId}-note-err`;
  const welcomeTitle =
    userHandle && userHandle.trim()
      ? `${ui.titleWithHandle} · @${userHandle.replace(/^@+/, "")}`
      : invitedBy
        ? `${ui.titleInvitedBy} @${invitedBy.replace(/^@+/, "")}`
        : ui.titleDefault;
  const isPreviewingOtherStage =
    previewStage !== null && previewStage !== livePlan.stage;

  return (
    <article
      data-testid="user-concierge-card"
      aria-labelledby={`${baseId}-concierge-title`}
      className="w-full rounded-2xl border border-card-edge/40 bg-surface p-4 text-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-[14rem] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="concierge-stage-badge"
              className="inline-flex items-center rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-400"
            >
              {displayedPlan.stageLabel}
            </span>
            <span className="text-[11px] text-slate-400">{ui.slaBadge}</span>
          </div>
          <h2 id={`${baseId}-concierge-title`} className="mt-1.5 text-base font-bold text-foreground">
            {welcomeTitle}
          </h2>
          <p className="mt-0.5 text-xs font-medium text-sky-400">{displayedPlan.headline}</p>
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
              className={`min-h-[44px] rounded-lg px-2.5 text-xs font-semibold ${
                locale === loc ? "border-sky-500/60 bg-sky-500/15 text-sky-300" : ""
              }`}
            >
              {LOCALE_LABEL[loc]}
            </button>
          ))}
        </div>
      </div>

      {/* Native semantic progress + interactive 6-stage milestone stepper */}
      <div className="mt-2.5" data-testid="concierge-stage-stepper">
        <progress
          max={6}
          value={displayedPlan.stageNumber}
          aria-label={ui.stepperLabel}
          data-testid="concierge-stage-progress"
          className="h-2 w-full overflow-clip rounded-full bg-surface-2 accent-sky-500"
        />
        <div
          role="group"
          aria-label={ui.stepperLabel}
          className="mt-2 flex gap-1.5 overflow-x-auto pb-1"
        >
          {allStages.map((s) => {
            const isSelected = displayedPlan.stage === s.stage;
            const isLive = livePlan.stage === s.stage;
            const isDone = s.stageNumber < livePlan.stageNumber;
            const marker = isLive ? "●" : isDone ? "✓" : String(s.stageNumber);
            return (
              <button
                key={s.stage}
                type="button"
                aria-pressed={isSelected}
                data-testid={`concierge-stage-step-${s.stageNumber}`}
                onClick={() =>
                  setPreviewStage(s.stage === livePlan.stage ? null : s.stage)
                }
                className={`min-h-[44px] flex-none whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-semibold ${
                  isSelected
                    ? "border-sky-400 border-b-2 bg-sky-500/15 text-sky-300"
                    : "border-white/10 bg-surface-2 text-slate-300"
                }`}
              >
                {`${marker} ${s.shortLabel}`}
              </button>
            );
          })}
        </div>
        {isPreviewingOtherStage && (
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px]">
            <span className="text-sky-300">{ui.previewBanner}</span>
            <button
              type="button"
              data-tap-tight=""
              data-testid="concierge-reset-preview"
              onClick={() => setPreviewStage(null)}
              className="min-h-[32px] rounded-md px-2 text-[11px] font-semibold text-foreground underline underline-offset-2"
            >
              {ui.returnToLiveLabel}
            </button>
          </div>
        )}
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-300">{displayedPlan.summary}</p>

      {(openBillsCount > 0 || claimOrRescueCount > 0 || settledBillsCount > 0) && (
        <div
          data-testid="concierge-circle-metrics"
          className="mt-3 grid grid-cols-3 gap-2 text-center"
        >
          <div className="rounded-xl border border-white/10 bg-surface-2 px-2 py-2">
            <p className="text-[11px] text-slate-400">{ui.openMetric}</p>
            <p className="money text-sm font-bold text-foreground">{openBillsCount}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-surface-2 px-2 py-2">
            <p className="text-[11px] text-slate-400">{ui.readyMetric}</p>
            <p className="money text-sm font-bold text-sky-400">{claimOrRescueCount}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-surface-2 px-2 py-2">
            <p className="text-[11px] text-slate-400">{ui.resolvedMetric}</p>
            <p className="money text-sm font-bold text-emerald-400">{settledBillsCount}</p>
          </div>
        </div>
      )}

      {circlePeers.length > 0 && (
        <div className="mt-3" data-testid="concierge-trusted-peers">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            {ui.trustedCircleHeading}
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
          href={displayedPlan.primaryCtaHref}
          data-testid="concierge-next-cta"
          style={{ color: "var(--background)" }}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-rose-500 px-4 text-center text-xs font-bold text-background"
        >
          {displayedPlan.primaryCtaLabel}
        </Link>
        {displayedPlan.secondaryCtaHref.startsWith("https://") ? (
          <a
            href={displayedPlan.secondaryCtaHref}
            target="_blank"
            rel="noreferrer"
            data-testid="concierge-secondary-cta"
            style={{ color: "var(--background)" }}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-sky-500 px-4 text-center text-xs font-bold text-background"
          >
            {displayedPlan.secondaryCtaLabel}
          </a>
        ) : (
          <Link
            href={displayedPlan.secondaryCtaHref}
            data-testid="concierge-secondary-cta"
            style={{ color: "var(--background)" }}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-sky-500 px-4 text-center text-xs font-bold text-background"
          >
            {displayedPlan.secondaryCtaLabel}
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
          <span>{ui.inviteSummary}</span>
          <span aria-hidden="true" className="text-sky-400">
            ▾
          </span>
        </summary>

        <div className="mt-3 flex flex-col gap-2.5 border-t border-white/10 pt-3">
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={ui.chooseDoorLabel}>
            {VALID_DOORS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={door === d}
                data-testid={`concierge-door-${d}`}
                onClick={() => onSelectDoor(d)}
                className={`min-h-[44px] rounded-lg px-2 text-[11px] font-semibold leading-tight ${
                  door === d ? "border-sky-400 bg-sky-500/15 text-sky-300" : ""
                }`}
              >
                {door === d ? `✓ ${ui.doorLabels[d]}` : ui.doorLabels[d]}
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
              {ui.copyInviteBtn}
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
              {ui.shareInviteBtn}
            </button>
          </div>
          {shareNote && (
            <p className="text-xs text-sky-400" data-testid="concierge-share-note">
              {shareNote}
            </p>
          )}
          <a
            href={`https://fluxnimbusai.com/tandabill/invite/?lang=${locale}${
              userHandle || invitedBy
                ? `&who=${encodeURIComponent((userHandle ?? invitedBy ?? "").replace(/^@+/, ""))}`
                : ""
            }`}
            target="_blank"
            rel="noreferrer"
            data-testid="concierge-printable-kit-link"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 text-xs font-semibold text-sky-300"
          >
            {locale === "es"
              ? "Abrir Kit Imprimible QR y Mesa ↗"
              : locale === "pt"
                ? "Abrir Kit Imprimivel QR e Mesa ↗"
                : locale === "id"
                  ? "Buka Kit Cetak QR Meja & Grup ↗"
                  : "Open Printable QR Table-Tent & Group Invite Kit ↗"}
          </a>

          {inWorldApp && (
            <div className="mt-1 border-t border-white/10 pt-2.5">
              <p id={`${baseId}-chat-hint`} className="mb-1 text-[11px] text-slate-400">
                {ui.chatHint}
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={chatHandle}
                  onChange={(e) => {
                    setChatHandle(e.target.value);
                    if (chatTouched) setChatTouched(false);
                  }}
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
                  {ui.chatSendBtn}
                </button>
              </div>
              {chatHandleInvalid && (
                <p id={chatErrorId} className="mt-1 text-xs text-rose-400">
                  {ui.chatInvalid}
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
          <span>{ui.feedbackSummary}</span>
          <span aria-hidden="true" className="text-sky-400">
            ▾
          </span>
        </summary>

        <form onSubmit={(e) => void onSubmitFeedback(e)} className="mt-3 flex flex-col gap-2.5 border-t border-white/10 pt-3">
          <p
            data-testid="concierge-presence-promise"
            className="rounded-lg border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-[11px] leading-relaxed text-sky-200"
          >
            {ui.presencePromise}
          </p>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Feedback reaction">
            {(["clear", "simpler", "idea", "bot"] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={reaction === r}
                data-testid={`concierge-react-${r}`}
                onClick={() => setReaction(r)}
                className={`min-h-[44px] rounded-lg px-2.5 text-[11px] font-semibold ${
                  reaction === r ? "border-sky-400 bg-sky-500/15 text-sky-300" : ""
                }`}
              >
                {reaction === r ? `✓ ${ui.reactionLabels[r]}` : ui.reactionLabels[r]}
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
                className={`min-h-[44px] rounded-lg px-2.5 text-[11px] font-medium ${
                  frictionTopic === t ? "border-sky-400 bg-sky-500/15 text-sky-300" : ""
                }`}
              >
                {frictionTopic === t ? `✓ ${ui.topicLabels[t]}` : ui.topicLabels[t]}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor={`${baseId}-fb-note`} className="block text-xs font-semibold text-foreground">
              {ui.noteLabel}
            </label>
            <p id={noteHintId} className="mb-1 mt-0.5 text-[11px] text-slate-400">
              {ui.noteHint}
            </p>
            <textarea
              id={`${baseId}-fb-note`}
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                if (noteTouched && e.target.value.trim().length >= 12) {
                  setNoteTouched(false);
                }
              }}
              onBlur={() => setNoteTouched(true)}
              aria-invalid={noteInvalid ? "true" : "false"}
              aria-describedby={noteInvalid ? `${noteHintId} ${noteErrorId}` : noteHintId}
              placeholder={ui.notePlaceholder}
              data-testid="concierge-feedback-note"
              className="w-full rounded-lg py-2 text-xs"
            />
            {noteInvalid && (
              <p id={noteErrorId} className="mt-1 text-xs text-rose-400">
                {ui.noteInvalid}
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
            {submittingFeedback ? ui.submitBtnBusy : ui.submitBtnIdle}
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
              <p className="text-[11px] font-semibold text-sky-400">{ui.savedReceiptsHeading}</p>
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
            <p className="text-[11px] font-semibold text-emerald-400">{ui.shippedLoopsHeading}</p>
            <ul className="mt-1.5 space-y-1.5">
              {displayedPlan.matchedShippedLoops.map((loop) => (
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
              {ui.supportCenterLabel}
            </a>
          </div>

          <div
            data-testid="concierge-memory-controls"
            className="border-t border-white/10 pt-2.5"
          >
            <p className="text-[11px] text-slate-400">
              {ui.memoryLabelPrefix} {memSummary.totalLocalItems} item(s) ({memSummary.savedReceiptsCount} receipt(s), {memSummary.contactsCount} contact(s)). {ui.memoryLabelSuffix}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="concierge-clear-memory"
                onClick={onClearLocalMemory}
                className="min-h-[44px] rounded-lg px-3 text-xs font-medium text-slate-200"
              >
                {ui.clearMemoryBtn}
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

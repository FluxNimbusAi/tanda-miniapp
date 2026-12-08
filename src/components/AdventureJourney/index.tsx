"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { signInAtIntent } from "@/lib/signInIntent";
import { SHIPPED_CE_LOOPS, type CeDwellBucket } from "@/lib/ceKaizenAirlock";

export type AdventureTrack = "quick" | "epic";
export type AdventurePersona = "everyday" | "venture" | "agent";
export type FeedbackReaction = "clear" | "simpler" | "idea" | "bot";

export interface AdventureJourneyProps {
  signedIn?: boolean;
  userHandle?: string | null;
  walletAddress?: string | null;
  defaultOpen?: boolean;
}

interface SimStep {
  label: string;
  actorNote: string;
  contractState: string;
  protectionNote: string;
}

const PERSONA_META: Record<
  AdventurePersona,
  {
    title: string;
    subtitle: string;
    sampleTotal: string;
    perSeat: string;
    steps: SimStep[];
    rescueCopy: string;
    agentSnippet?: string;
  }
> = {
  everyday: {
    title: "Everyday Split",
    subtitle: "Friends, dinner, cat food · $0.02–$50 USDC",
    sampleTotal: "0.02 USDC starter (or $24 dinner)",
    perSeat: "0.01 USDC per seat",
    steps: [
      {
        label: "1. Drafted by @username",
        actorNote: "You enter @friend or a 0x address and set an equal split.",
        contractState: "BillCreated (0 funds moved yet)",
        protectionNote: "Zero cost until you review the seat math and choose to lock.",
      },
      {
        label: "2. Exact 5-Min Approval Lock",
        actorNote: "Your wallet signs a Permit2 approval scoped ONLY to your exact share.",
        contractState: "Escrow Funded · Exact-Amount Guard",
        protectionNote: "No infinite token allowances; signature expires in 5 minutes.",
      },
      {
        label: "3. All Seats Confirmed + 1h Safety Hold",
        actorNote: "Every seat confirms cleanly; 1-hour dispute window starts automatically.",
        contractState: "Executable · 1h Safety Hold Clear",
        protectionNote: "TandaBill never holds your keys; neutral contract enforces the terms.",
      },
      {
        label: "4. Pulled via claimSettlement()",
        actorNote: "Each seat claims 100% of its payout cleanly ($0.00 / 0 bps protocol fee).",
        contractState: "Settled ✓ · Zero Fee MVP",
        protectionNote: "Honest closes strengthen your TandaHBS standing across diverse circles.",
      },
    ],
    rescueCopy:
      "72h Self-Rescue Active: If anyone ghosts past 72 hours, any participant calls refundExpired() permissionlessly for a 100% refund with strictly zero TandaHBS penalty.",
  },
  venture: {
    title: "Pro & Multi-Sign Escrow",
    subtitle: "Milestones, freelancers & syndicates · up to $15,000 USDC (B5)",
    sampleTotal: "1,500 USDC milestone (or $0.02 rehearsal)",
    perSeat: "Per-seat deterministic split",
    steps: [
      {
        label: "1. Milestone & Counterparty Verification",
        actorNote: "Verify counterparty standing via World @username or 0x before locking funds.",
        contractState: "BillCreated · Roster Pinned",
        protectionNote: "Positive-Sum Trust Inequality keeps Band caps below earned on-chain receipts.",
      },
      {
        label: "2. Exact Milestone Funding",
        actorNote: "Capital sits in non-custodial TandaBillV2 escrow on World Chain (480).",
        contractState: "Funded · Non-Custodial Contract",
        protectionNote: "FounderExcluded invariant guarantees FluxNimbusAi holds zero custody.",
      },
      {
        label: "3. Group Confirmation & Audit",
        actorNote: "All signers confirm deliverable receipt plus the mandatory 1-hour safety hold.",
        contractState: "Fully Confirmed · Ready to Claim",
        protectionNote: "Full audit trail + Worldscan QR Living Receipt on every state transition.",
      },
      {
        label: "4. Per-Seat Pull via claimSettlement()",
        actorNote: "Each beneficiary pulls funds straight to their treasury ($0.00 MVP protocol fee).",
        contractState: "Settled ✓ · Permanent Proof",
        protectionNote: "Distinct-counterparty closes compound TandaHBS Band progression toward B5 ($15,000).",
      },
    ],
    rescueCopy:
      "72h Commercial Deadlock Escape: Unfinished deals unwind after 72 hours via refundExpired() with zero arbiter fee and zero TandaHBS stain on the party that exited cleanly.",
  },
  agent: {
    title: "AI Agent & Bot Rail",
    subtitle: "Good bots welcome · JSON calldata & bounded HBA caps ($250 standalone)",
    sampleTotal: "0.02 USDC API micro-escrow",
    perSeat: "0.01 USDC per agent seat",
    steps: [
      {
        label: "1. Bounded Mandate Preflight",
        actorNote: "Bot inspects min(mandate, band, rolling 24h / n) via /api/hbs-standing.",
        contractState: "Band Checked · Standalone Cap $250",
        protectionNote: "Good bots operate smoothly; human sponsors can revoke agent mandate to $0 immediately.",
      },
      {
        label: "2. Machine-Readable Coordinates",
        actorNote: "Bill page exposes clean JSON chain_id=480, bill router, and exact calldata hints.",
        contractState: "Escrow Funded · Exact Permit2",
        protectionNote: "Exact-amount locks prevent prompt-injection or runaway bot drains.",
      },
      {
        label: "3. Deterministic Quorum & Hold",
        actorNote: "Human or peer agent confirms output delivery; 1h safety window runs silently.",
        contractState: "Executable · Verified Quorum",
        protectionNote: "Sybil loop protection nets circular A -> B -> A penny-washing to zero weight.",
      },
      {
        label: "4. Agent Pull via claimSettlement()",
        actorNote: "Destination claims exact micro-USDC share with $0.00 protocol cut.",
        contractState: "Settled ✓ · Receipt Indexed",
        protectionNote: "First Handshake bills (<$1) verify connectivity without gaming volume bands.",
      },
    ],
    rescueCopy:
      "72h Bot Failsafe: Stalled autonomous jobs never lock capital forever — either counterparty triggers refundExpired() after 72h for 100% principal return.",
    agentSnippet:
      '{"chainId":480,"entry":"TandaRouter / TandaBillFactory.callBill","pullFn":"claimSettlement()","rescueFn":"refundExpired()","standaloneCapUsdc":250}',
  },
};

const EPIC_CHAPTERS: Array<{
  title: string;
  headline: string;
  body: string;
  personaTakeaway: Record<AdventurePersona, string>;
}> = [
  {
    title: "Ch 1 · Exact-Amount 5-Min Locks",
    headline: "Why TandaBill refuses unlimited wallet approvals",
    body: "Traditional apps request infinite ERC-20 spending caps that stay open forever. Every TandaBill escrow uses a strict Permit2 single-bill signature expiring in 5 minutes.",
    personaTakeaway: {
      everyday: "Approve $0.01 or $24 once — your savings balance is never exposed.",
      venture: "Run $1,500+ milestone escrows from a working wallet without infinite risk.",
      agent: "Bounding bot permissions per bill defeats prompt-injection wallet drains.",
    },
  },
  {
    title: "Ch 2 · 1-Hour Hold & claimSettlement()",
    headline: "Neutral smart-contract custody until every seat confirms",
    body: "Money moves only after all participants confirm and a 1-hour safety hold clears. Every recipient then pulls their share directly with claimSettlement().",
    personaTakeaway: {
      everyday: "No single friend or host holds the cash in Venmo or a personal wallet.",
      venture: "Clear quorum logs + sharable Living Receipts prove settlement for bookkeeping.",
      agent: "Asynchronous pull payouts prevent push-payment gas griefing across agents.",
    },
  },
  {
    title: "Ch 3 · 72h refundExpired() Mercy",
    headline: "Stalled circles unlock 100% principal with zero penalty",
    body: "If someone forgets or disappears, waiting past 72 hours lets any participant trigger refundExpired() directly on Chain 480. Victims pay zero TandaHBS standing penalty.",
    personaTakeaway: {
      everyday: "Proven live on Mainnet Bill D1 — stranded USDC came straight back home.",
      venture: "Unconfirmed deals never sit stuck waiting for support tickets.",
      agent: "Timed-out bot workflows recover working capital deterministically.",
    },
  },
  {
    title: "Ch 4 · 5-Pillar TandaHBS Standing",
    headline: "No bans, start at Band 1, positive work outpaces gaming",
    body: "Your 5 standing pillars track reliability, peer diversity, A4 stewardship, verification tier, and community contributions under a proprietary AI model that cannot be gamed or spun around on fresh wallets.",
    personaTakeaway: {
      everyday: "Guests split up to $500 USDC cleanly; World ID opens B1–B5 up to $15,000.",
      venture: "Consistent closes across unique peers unlock higher escrow limits naturally.",
      agent: "Good bots cap safely at $250 standalone or scale cleanly inside human mandates.",
    },
  },
  {
    title: "Ch 5 · Community River & Kaizen Loop",
    headline: "Shape TandaBill and earn verified Ecosystem Value",
    body: "Protocol bills cost $0.00 (0 bps) today. Constructive bug catches, PRs, translations, and actionable onboarding insights reviewed by the Swarm strengthen the Community Contributions pillar.",
    personaTakeaway: {
      everyday: "Flag confusing wording below -> when shipped, your handle earns real credit.",
      venture: "Suggest multi-sign UX improvements straight into the Swarm backlog.",
      agent: "Request missing JSON endpoints or SDK bindings through the Kaizen receipt below.",
    },
  },
];

const REACTION_OPTIONS: Array<{ id: FeedbackReaction; label: string; tag: string }> = [
  { id: "clear", label: "Crystal clear — ready to try", tag: "positive" },
  { id: "simpler", label: "Make a step simpler", tag: "ux-friction" },
  { id: "idea", label: "Feature or scenario idea", tag: "idea" },
  { id: "bot", label: "Bot / Agent integration need", tag: "agent-sdk" },
];

function sanitizeFeedback(raw: string, maxLen: number): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/</g, "\uFF1C")
    .replace(/>/g, "\uFF1E")
    .trim()
    .slice(0, maxLen);
}

function stableReceiptSuffix(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0").slice(0, 6).toUpperCase();
}

export function AdventureJourney({
  signedIn = false,
  userHandle = null,
  walletAddress = null,
  defaultOpen = false,
}: AdventureJourneyProps) {
  const router = useRouter();
  const baseId = useId();
  const [track, setTrack] = useState<AdventureTrack>("quick");
  const [persona, setPersona] = useState<AdventurePersona>("everyday");
  const [simStep, setSimStep] = useState<number>(0);
  const [rescuePreview, setRescuePreview] = useState<boolean>(false);
  const [chapterIdx, setChapterIdx] = useState<number>(0);

  const [reaction, setReaction] = useState<FeedbackReaction>("clear");
  const [handleInput, setHandleInput] = useState<string>(
    userHandle ? `@${userHandle}` : walletAddress ?? "",
  );
  const [noteInput, setNoteInput] = useState<string>("");
  const [receiptStatus, setReceiptStatus] = useState<string | null>(null);
  const mountedAtRef = useRef<number>(Date.now());
  const prevPersonaRef = useRef<AdventurePersona>("everyday");
  const [visitedSteps, setVisitedSteps] = useState<string[]>(["everyday:0"]);
  const [visitedChapters, setVisitedChapters] = useState<number[]>([0]);
  const [testedRescueEver, setTestedRescueEver] = useState<boolean>(false);
  const [personaSwitches, setPersonaSwitches] = useState<number>(0);
  const [submittingDirect, setSubmittingDirect] = useState<boolean>(false);
  const [directResult, setDirectResult] = useState<{
    ok: boolean;
    message: string;
    sha256?: string;
  } | null>(null);

  useEffect(() => {
    const key = `${persona}:${simStep}`;
    setVisitedSteps((prev) => (prev.includes(key) ? prev : [...prev, key]));
  }, [persona, simStep]);

  useEffect(() => {
    if (track === "epic") {
      setVisitedChapters((prev) => (prev.includes(chapterIdx) ? prev : [...prev, chapterIdx]));
    }
  }, [track, chapterIdx]);

  useEffect(() => {
    if (rescuePreview) setTestedRescueEver(true);
  }, [rescuePreview]);

  useEffect(() => {
    if (prevPersonaRef.current !== persona) {
      prevPersonaRef.current = persona;
      setPersonaSwitches((c) => c + 1);
    }
  }, [persona]);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("track");
      const p = sp.get("persona");
      if (t === "epic" || t === "quick") setTrack(t);
      if (p === "everyday" || p === "venture" || p === "agent") setPersona(p);
    } catch {
      /* ignore URL read failure */
    }
  }, []);

  useEffect(() => {
    setSimStep(0);
    setRescuePreview(false);
  }, [persona]);

  const currentPersona = PERSONA_META[persona];
  const activeStep = currentPersona.steps[Math.min(simStep, currentPersona.steps.length - 1)];
  const activeChapter = EPIC_CHAPTERS[Math.min(chapterIdx, EPIC_CHAPTERS.length - 1)];
  const personaStepsExplored = visitedSteps.filter((s) => s.startsWith(`${persona}:`)).length;

  const kaizenPacket = useMemo(() => {
    const cleanHandle = sanitizeFeedback(handleInput, 64) || "anonymous";
    const cleanNote = sanitizeFeedback(noteInput, 500);
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = String(now.getUTCDate()).padStart(2, "0");
    const receiptId = `KZ-${y}${m}${d}-${reaction.toUpperCase()}-${stableReceiptSuffix(`${track}|${persona}|${reaction}|${cleanHandle}|${cleanNote}`)}`;
    const reactionLabel = REACTION_OPTIONS.find((r) => r.id === reaction)?.label ?? reaction;
    const body = [
      `### TandaBill Kaizen Onboarding Pulse (${receiptId})`,
      `- Track: ${track === "epic" ? "Epic Journey" : "Quick Show Me More"}`,
      `- Persona: ${currentPersona.title}`,
      `- Radial Signal: ${reactionLabel}`,
      `- Responder World @username or Wallet: ${cleanHandle}`,
      `- Insight / Suggestion: ${cleanNote || "(Quick radial signal — no extra text)"}`,
      "",
      "Note: Raw pulse clicks earn 0 score to block click-farming. Verified feedback that ships as a TandaBill improvement qualifies for TandaHBS Community & Ecosystem Value standing.",
    ].join("\n");
    return { receiptId, cleanHandle, cleanNote, body, reactionLabel };
  }, [handleInput, noteInput, reaction, track, persona, currentPersona.title]);

  async function submitCeDirect() {
    setSubmittingDirect(true);
    const elapsedMs = Date.now() - mountedAtRef.current;
    const dwellBucket: CeDwellBucket =
      elapsedMs >= 45_000 ? "deep" : elapsedMs >= 10_000 || visitedSteps.length >= 2 ? "engaged" : "glance";
    try {
      const res = await fetch("/api/ce-kaizen", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          track,
          persona,
          reaction,
          focusStep: track === "epic" ? chapterIdx : simStep,
          handle: handleInput,
          note: noteInput,
          interaction: {
            stepsVisited: Math.max(1, visitedSteps.length),
            chaptersVisited: visitedChapters.length,
            testedRescue: testedRescueEver,
            personaSwitches,
            dwellBucket,
          },
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        deduped?: boolean;
        error?: string;
        record?: { receiptId?: string; evidenceSha256?: string };
      } | null;
      if (!res.ok || !body?.ok) {
        setDirectResult({
          ok: false,
          message: body?.error || "Unable to send CE pulse right now.",
        });
      } else {
        const rid = body.record?.receiptId ?? kaizenPacket.receiptId;
        const sha = body.record?.evidenceSha256;
        setDirectResult({
          ok: true,
          sha256: sha,
          message: `${rid} received by Gate-0 Airlock (${body.deduped ? "deduped" : "logged"}, 0 raw pts until shipped).`,
        });
      }
    } catch {
      setDirectResult({ ok: false, message: "Network error reaching /api/ce-kaizen." });
    } finally {
      setSubmittingDirect(false);
    }
  }

  async function launchMicroPractice() {
    const dest = `/create?preset=micro&persona=${encodeURIComponent(persona)}`;
    if (signedIn) {
      router.push(dest);
      return;
    }
    await signInAtIntent(dest);
  }

  return (
    <section
      id="adventure-journey"
      data-testid="adventure-journey"
      aria-labelledby={`${baseId}-heading`}
      className="shield-rim w-full rounded-2xl bg-neutral-900/70 p-4 text-neutral-100"
    >
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${baseId}-heading`} className="text-base font-bold text-neutral-50">
            Choose Your Own Adventure
          </h2>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            Humans &amp; Good Bots · $0.00 Fee
          </span>
        </div>
        <p className="text-xs leading-relaxed text-neutral-300">
          Pick a 60-second realistic walkthrough or explore the full Epic Journey, try an unscammable 0.01 USDC-share starter split, and shape our Kaizen roadmap.
        </p>
      </header>

      <div
        data-testid="ce-progress-strip"
        className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/25 bg-neutral-950/60 px-3 py-2 text-[11px]"
      >
        <span className="font-semibold text-sky-200 tabular-nums">
          {track === "epic"
            ? `${visitedChapters.length}/${EPIC_CHAPTERS.length} chapters read`
            : `${personaStepsExplored}/${currentPersona.steps.length} steps explored`}
          {testedRescueEver ? " · 72h rescue tested ✓" : ""}
        </span>
        <span className="text-neutral-400">
          Earn-to-Burn: 0 raw click pts · Shipped fixes &amp; settled splits earn HBS
        </span>
      </div>

      {/* Track Tabs following Modern Web Guidance (aria-selected + border-b-2 shape indicator) */}
      <div
        role="tablist"
        aria-label="Onboarding track"
        className="mt-3 flex gap-2 border-b border-neutral-800"
      >
        <button
          type="button"
          role="tab"
          id={`${baseId}-tab-quick`}
          data-testid="track-quick"
          aria-selected={track === "quick"}
          onClick={() => setTrack("quick")}
          className={`relative min-h-[44px] flex-1 px-2 text-center text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 focus-visible:outline-offset-2 ${
            track === "quick"
              ? "text-sky-300 after:absolute after:inset-x-2 after:bottom-0 after:border-b-2 after:border-sky-400"
              : "text-neutral-400 hover:text-neutral-200"
          }`}
        >
          I&apos;m Interested · Show Me More
        </button>
        <button
          type="button"
          role="tab"
          id={`${baseId}-tab-epic`}
          data-testid="track-epic"
          aria-selected={track === "epic"}
          onClick={() => setTrack("epic")}
          className={`relative min-h-[44px] flex-1 px-2 text-center text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 focus-visible:outline-offset-2 ${
            track === "epic"
              ? "text-sky-300 after:absolute after:inset-x-2 after:bottom-0 after:border-b-2 after:border-sky-400"
              : "text-neutral-400 hover:text-neutral-200"
          }`}
        >
          Epic Journey (5 Chapters)
        </button>
      </div>

      {/* Persona Selector */}
      <div className="mt-3">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
          Pick Your Realistic Scenario
        </p>
        <div
          role="radiogroup"
          aria-label="Choose your scenario"
          className="grid grid-cols-1 gap-2 sm:grid-cols-3"
        >
          {(["everyday", "venture", "agent"] as const).map((key) => {
            const meta = PERSONA_META[key];
            const selected = persona === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`persona-${key}`}
                onClick={() => setPersona(key)}
                className={`min-h-[44px] rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 focus-visible:outline-offset-2 ${
                  selected
                    ? "border-sky-400 bg-sky-500/15 text-neutral-50"
                    : "border-neutral-800 bg-neutral-950/60 text-neutral-300 hover:border-neutral-700"
                }`}
              >
                <span className="flex items-center justify-between gap-1 text-xs font-semibold">
                  <span>{meta.title}</span>
                  <span aria-hidden className={selected ? "text-sky-300" : "text-neutral-600"}>
                    {selected ? "●" : "○"}
                  </span>
                </span>
                <span className="mt-0.5 block text-[11px] text-neutral-400">{meta.subtitle}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Track A: 60s Quick Realistic Walkthrough */}
      {track === "quick" && (
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-quick`}
          data-testid="panel-quick"
          className="mt-3 flex flex-col gap-2.5 rounded-xl border border-neutral-800 bg-neutral-950/75 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-sky-300">
              Live Simulation · {currentPersona.sampleTotal}
            </span>
            <span className="font-mono text-neutral-400 tabular-nums">
              Step {simStep + 1} / {currentPersona.steps.length}
            </span>
          </div>

          <progress
            className="hbs-meter"
            max={currentPersona.steps.length}
            value={simStep + 1}
            aria-label="Quick scenario progress"
          />

          <div
            data-testid="adventure-sim-stage"
            className={`rounded-lg border p-3 ${
              rescuePreview
                ? "border-amber-500/50 bg-amber-950/20"
                : "border-neutral-800 bg-neutral-900/70"
            }`}
          >
            {rescuePreview ? (
              <>
                <p className="text-xs font-bold text-amber-200">
                  72h Auto-Exit Preview · refundExpired() ✓
                </p>
                <p className="mt-1 text-xs leading-relaxed text-neutral-200">
                  {currentPersona.rescueCopy}
                </p>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <p className="text-xs font-bold text-neutral-50">{activeStep.label}</p>
                  <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-300">
                    {activeStep.contractState}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-neutral-200">
                  {activeStep.actorNote}
                </p>
                <p className="mt-1 text-[11px] text-emerald-300">{activeStep.protectionNote}</p>
              </>
            )}
          </div>

          {persona === "agent" && currentPersona.agentSnippet && (
            <pre className="overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-900 px-2.5 py-2 font-mono text-[10px] text-sky-200">
              {currentPersona.agentSnippet}
            </pre>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="adventure-sim-next"
              onClick={() => {
                setRescuePreview(false);
                setSimStep((prev) => (prev + 1) % currentPersona.steps.length);
              }}
              className="min-h-[44px] flex-1 rounded-full bg-sky-500 px-4 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-sky-300 focus-visible:outline-offset-2"
            >
              {simStep + 1 < currentPersona.steps.length
                ? "Simulate Next Step →"
                : "Replay Step 1 ↺"}
            </button>
            <button
              type="button"
              data-testid="adventure-sim-rescue"
              aria-pressed={rescuePreview}
              onClick={() => setRescuePreview((prev) => !prev)}
              className="min-h-[44px] rounded-full border border-neutral-700 bg-neutral-900 px-3 text-xs font-semibold text-neutral-200 hover:border-amber-400 focus-visible:outline-2 focus-visible:outline-sky-300 focus-visible:outline-offset-2"
            >
              {rescuePreview ? "Back to Step" : "Test 72h Self-Rescue"}
            </button>
          </div>
        </div>
      )}

      {/* Track B: 5-Chapter Epic Journey */}
      {track === "epic" && (
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-epic`}
          data-testid="panel-epic"
          className="mt-3 flex flex-col gap-2.5 rounded-xl border border-neutral-800 bg-neutral-950/75 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-sky-300">{activeChapter.title}</span>
            <span className="font-mono text-neutral-400 tabular-nums">
              {chapterIdx + 1} / {EPIC_CHAPTERS.length}
            </span>
          </div>
          <progress
            className="hbs-meter"
            max={EPIC_CHAPTERS.length}
            value={chapterIdx + 1}
            aria-label="Epic journey chapter progress"
          />
          <div data-testid="epic-chapter-body" className="rounded-lg border border-neutral-800 bg-neutral-900/70 p-3">
            <p className="text-xs font-bold text-neutral-50">{activeChapter.headline}</p>
            <p className="mt-1 text-xs leading-relaxed text-neutral-300">{activeChapter.body}</p>
            <p className="mt-2 rounded-lg border border-sky-500/30 bg-sky-950/25 px-2.5 py-2 text-[11px] text-sky-200">
              <b>For {currentPersona.title}:</b> {activeChapter.personaTakeaway[persona]}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              data-testid="epic-prev"
              disabled={chapterIdx === 0}
              onClick={() => setChapterIdx((c) => Math.max(0, c - 1))}
              className="min-h-[44px] rounded-full border border-neutral-700 bg-neutral-900 px-4 text-xs font-semibold text-neutral-200 disabled:opacity-45"
            >
              ← Prev
            </button>
            <button
              type="button"
              data-testid="epic-next"
              onClick={() => setChapterIdx((c) => (c + 1) % EPIC_CHAPTERS.length)}
              className="min-h-[44px] flex-1 rounded-full bg-sky-500 px-4 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400"
            >
              {chapterIdx + 1 < EPIC_CHAPTERS.length
                ? "Next Chapter →"
                : "Restart Chapter 1 ↺"}
            </button>
          </div>
        </div>
      )}

      {/* Real 0.01 USDC First-Handshake Action */}
      <div className="mt-3 rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3">
        <p className="text-xs font-bold text-emerald-200">
          Ready for a Real On-Chain Handshake? Try 0.01 USDC Per Share
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-neutral-300">
          Pre-fills a 0.02 USDC split (0.01 USDC each · $0.00 / 0 bps fee) so you can verify exact approvals, claim 100% back via{" "}
          <code>claimSettlement()</code>, or unwind via <code>refundExpired()</code>. Concave Sybil weights stop bots from farming standing by looping pennies.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="adventure-try-micro"
            onClick={() => void launchMicroPractice()}
            className="min-h-[44px] flex-1 rounded-full bg-emerald-500 px-4 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-emerald-300 focus-visible:outline-offset-2"
          >
            Try 0.01 USDC Practice Split →
          </button>
          <Link
            href="/profile"
            data-testid="adventure-standing-link"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 px-3 text-xs font-semibold text-sky-300 hover:border-sky-400"
          >
            Lookup @name Standing
          </Link>
        </div>
      </div>

      {/* Collapsible Radial + Text Kaizen Feedback Pulse */}
      <details
        open={defaultOpen}
        data-testid="kaizen-feedback-box"
        className="mt-3 rounded-xl border border-neutral-800 bg-neutral-950/65 px-3 py-1"
      >
        <summary className="flex min-h-[44px] cursor-pointer items-center justify-between text-xs font-semibold text-sky-300">
          <span>Quick Kaizen Pulse · Shape Updates &amp; Earn Verified TandaHBS</span>
          <span aria-hidden className="text-neutral-500">↓</span>
        </summary>
        <div className="flex flex-col gap-2.5 pb-3 pt-1">
          <div
            role="radiogroup"
            aria-label="Quick reaction"
            className="grid grid-cols-1 gap-1.5 sm:grid-cols-2"
          >
            {REACTION_OPTIONS.map((opt) => {
              const active = reaction === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`kaizen-react-${opt.id}`}
                  onClick={() => setReaction(opt.id)}
                  className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 text-left text-xs font-medium transition-colors ${
                    active
                      ? "border-sky-400 bg-sky-500/15 text-neutral-50"
                      : "border-neutral-800 bg-neutral-900/70 text-neutral-300"
                  }`}
                >
                  <span>{opt.label}</span>
                  <span aria-hidden className={active ? "text-sky-300" : "text-neutral-600"}>
                    {active ? "●" : "○"}
                  </span>
                </button>
              );
            })}
          </div>

          <label className="flex flex-col gap-1 text-[11px] font-medium text-neutral-300">
            World @username or 0x wallet (optional — links credit if shipped)
            <input
              type="text"
              data-testid="kaizen-handle-input"
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
              placeholder="@username or 0x…"
              maxLength={64}
              autoComplete="off"
              spellCheck={false}
              className="min-h-[44px] rounded-xl border border-neutral-700 bg-neutral-900 px-3 font-mono text-xs text-neutral-100 placeholder:text-neutral-500"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] font-medium text-neutral-300">
            Optional floating note (bugs, UX friction, or scenario wishes)
            <textarea
              data-testid="kaizen-note-input"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="What helped you or tripped you up? Humans & agents read every note…"
              className="rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-500"
            />
          </label>

          <p data-testid="kaizen-receipt-preview" className="font-mono text-[11px] text-neutral-400">
            Receipt: <span className="text-sky-300">{kaizenPacket.receiptId}</span> · Raw taps = 0 pts (anti-bot); shipped improvements earn verified TandaHBS credit.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="kaizen-submit-direct"
              aria-busy={submittingDirect}
              onClick={() => void submitCeDirect()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-emerald-300 focus-visible:outline-offset-2"
            >
              {submittingDirect ? "Screening & Sending…" : "Submit Instant CE Pulse"}
            </button>
            <a
              href={`https://github.com/FluxNimbusAi/tanda/issues/new?title=${encodeURIComponent(`[KAIZEN] ${kaizenPacket.receiptId}: ${kaizenPacket.reactionLabel}`)}&body=${encodeURIComponent(kaizenPacket.body)}`}
              target="_blank"
              rel="noreferrer"
              data-testid="kaizen-submit-github"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              Send to Swarm Board
            </a>
            <button
              type="button"
              data-testid="kaizen-copy-btn"
              onClick={() => {
                void navigator.clipboard?.writeText(kaizenPacket.body);
                setReceiptStatus(`Copied ${kaizenPacket.receiptId} to clipboard.`);
              }}
              className="min-h-[44px] rounded-full border border-neutral-700 bg-neutral-900 px-3 text-xs font-semibold text-neutral-200"
            >
              Copy Pulse
            </button>
            <a
              href={`mailto:support@fluxnimbusai.com?subject=${encodeURIComponent(kaizenPacket.receiptId)}&body=${encodeURIComponent(kaizenPacket.body)}`}
              data-testid="kaizen-email-link"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 px-3 text-xs font-semibold text-neutral-200"
            >
              Email Swarm
            </a>
          </div>
          {directResult && (
            <div
              data-testid="ce-direct-receipt"
              role="status"
              className={`rounded-xl border px-3 py-2 text-[11px] leading-relaxed ${
                directResult.ok
                  ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                  : "border-amber-500/40 bg-amber-950/30 text-amber-200"
              }`}
            >
              <p>{directResult.message}</p>
              {directResult.sha256 && (
                <p className="mt-0.5 font-mono text-[10px] text-emerald-300">
                  SHA-256: {directResult.sha256.slice(0, 16)}…
                </p>
              )}
            </div>
          )}
          {receiptStatus && (
            <p data-testid="kaizen-copy-status" role="status" className="text-[11px] text-emerald-300">
              {receiptStatus}
            </p>
          )}
        </div>
      </details>

      <details
        data-testid="ce-shipped-loop"
        className="mt-2.5 rounded-xl border border-neutral-800 bg-neutral-950/65 px-3 py-1"
      >
        <summary className="flex min-h-[44px] cursor-pointer items-center justify-between text-xs font-semibold text-emerald-300">
          <span>Recently Shipped From Community CEs 🥑</span>
          <span aria-hidden className="text-neutral-500">↓</span>
        </summary>
        <ul className="flex flex-col gap-2 pb-3 pt-1 text-[11px] text-neutral-300">
          {SHIPPED_CE_LOOPS.map((item) => (
            <li
              key={item.id}
              className="rounded-lg border border-neutral-800/80 bg-neutral-900/60 p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-semibold text-neutral-100">{item.title}</span>
                <span className="font-mono text-[10px] text-sky-300">{item.id}</span>
              </div>
              <p className="mt-0.5 text-neutral-400">{item.summary}</p>
              <p className="mt-0.5 font-mono text-[10px] text-emerald-300">{item.source}</p>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

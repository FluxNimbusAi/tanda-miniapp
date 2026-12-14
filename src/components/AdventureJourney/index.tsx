"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { signInAtIntent } from "@/lib/signInIntent";
import {
  SHIPPED_CE_LOOPS,
  VALID_FRICTION_TOPICS,
  type CeDwellBucket,
  type CeFrictionTopic,
  type CeLocale,
} from "@/lib/ceKaizenAirlock";
import { formatUnits6 } from "@/lib/settlementVector";
import { splitEvenly } from "@/lib/splitMath";
import { HbsContributionLab } from "./HbsContributionLab";

export type AdventureTrack = "quick" | "epic";
export type AdventurePersona = "everyday" | "venture" | "agent";
export type AdventureMission = "escrow" | "rescue" | "boss";
export type BossChoice = "guard" | "honest" | null;
export type FeedbackReaction = "clear" | "simpler" | "idea" | "bot";

export interface AdventureJourneyProps {
  signedIn?: boolean;
  userHandle?: string | null;
  walletAddress?: string | null;
  defaultOpen?: boolean;
  compactOnHome?: boolean;
  steppedScreens?: boolean;
  headingAs?: "h1" | "h2";
  /** Pre-set guide locale (e.g. from /try?lang=es) so first paint is already
   * in the requested language; defaults to "en". */
  initialLocale?: CeLocale;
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
    classTag: string;
    title: string;
    subtitle: string;
    statLine: string;
    shieldBar: number;
    sampleTotal: string;
    perSeat: string;
    steps: SimStep[];
    rescueCopy: string;
    bossGuardResult: string;
    bossHonestResult: string;
    agentSnippet?: string;
  }
> = {
  everyday: {
    classTag: "ROLE 01 · HUMAN & GUEST",
    title: "Everyday Split",
    subtitle: "Friends, dinner, cat food · $0.02–$50 USDC",
    statLine: "Caps $50–$15k · Guest $25–$500",
    shieldBar: 96,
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
        label: "4. Pulled with one-tap claims",
        actorNote: "Each seat claims 100% of its payout cleanly ($0.00 protocol fee).",
        contractState: "Settled ✓ · Zero Fee",
        protectionNote: "Honest closes strengthen your TandaHBS standing across diverse circles.",
      },
    ],
    rescueCopy:
      "72h Self-Rescue Active: If anyone ghosts past 72 hours, any participant triggers the automatic refund permissionlessly for a 100% refund with strictly zero TandaHBS penalty.",
    bossGuardResult:
      "SHIELD DEFLECTED · 0 HBS GAINED: Repeating two friend wallets A↔B to inflate volume hits concave Sybil weights (log-bounded to ~0), while Permit2 single-bill signatures prevent over-approval exposure.",
    bossHonestResult:
      "VALUE VERIFIED · EARN-TO-BURN UNLOCKED: Settling across real distinct peers + shipping helpful Kaizen feedback grows your cap ($50 -> $15,000) while keeping Guest guests welcome ($25 -> $500).",
  },
  venture: {
    classTag: "ROLE 02 · VENTURE ARCHITECT",
    title: "Pro & Multi-Sign Escrow",
    subtitle: "Milestones, freelancers & syndicates · up to $15,000 USDC (top tier)",
    statLine: "$15,000 Cap · Quorum + QR Proof",
    shieldBar: 99,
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
        label: "4. Per-Seat Pull with one-tap claims",
        actorNote: "Each beneficiary pulls funds straight to their treasury ($0.00 protocol fee).",
        contractState: "Settled ✓ · Permanent Proof",
        protectionNote: "Distinct-counterparty closes compound TandaHBS Band progression toward the $15,000 cap.",
      },
    ],
    rescueCopy:
      "72h Commercial Deadlock Escape: Unfinished deals unwind after 72 hours via the 72h automatic refund with zero arbiter fee and zero TandaHBS stain on the party that exited cleanly.",
    bossGuardResult:
      "SHIELD DEFLECTED · 0 HBS GAINED: Closed-loop syndicates or repeated transfers cannot outrun TandaHBS's earn-to-burn cost curve, and FounderExcluded guarantees zero insider override or custody.",
    bossHonestResult:
      "VALUE VERIFIED · EARN-TO-BURN UNLOCKED: Verified multi-sign closes and permissionless network stewardship closeouts build durable treasury standing toward the $15,000 cap.",
  },
  agent: {
    classTag: "ROLE 03 · GOOD BOT",
    title: "AI Agent & Bot Rail",
    subtitle: "Good bots welcome · JSON calldata & bounded agent caps ($250 standalone)",
    statLine: "Solo $250 · Sponsored $2,500",
    shieldBar: 94,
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
        protectionNote: "Exact-amount locks bound bot spending cleanly per bill.",
      },
      {
        label: "3. Deterministic Quorum & Hold",
        actorNote: "Human or peer agent confirms output delivery; 1h safety window runs silently.",
        contractState: "Executable · Verified Quorum",
        protectionNote: "Circular-loop deduplication nets A -> B -> A penny transfers to zero weight.",
      },
      {
        label: "4. Agent Pull with one-tap claims",
        actorNote: "Destination claims exact micro-USDC share with $0.00 protocol cut.",
        contractState: "Settled ✓ · Receipt Indexed",
        protectionNote: "First Handshake bills (<$1) verify connectivity without inflating volume bands.",
      },
    ],
    rescueCopy:
      "72h Bot Failsafe: Stalled autonomous jobs never lock capital forever — either counterparty triggers the automatic refund after 72h for 100% principal return.",
    bossGuardResult:
      "SHIELD DEFLECTED · 0 HBS GAINED: Unscreened feedback inputs are filtered at Gate-0 (HTTP 422), raw bot clicks earn 0 score, and circular agent transfers net to 0.",
    bossHonestResult:
      "VALUE VERIFIED · EARN-TO-BURN UNLOCKED: Honest bots run deterministic JSON calldata, join 10min QCFix Stewardship sweeps, and scale safely up to $250 solo or $2,500 sponsored.",
    agentSnippet:
      '{"chainId":480,"entry":"TandaRouter / TandaBillFactory.callBill","pullFn":"claimSettlement()","rescueFn":"refundExpired()","standaloneCapUsdc":250}',
  },
};

function PersonaEmblem({ persona }: { persona: AdventurePersona }) {
  if (persona === "venture") {
    return (
      <svg viewBox="0 0 36 36" width={36} height={36} aria-hidden="true" className="shrink-0">
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#171C2B" stroke="#56CCF2" strokeWidth="1.5" />
        <path d="M18 6 L28 11 V19 C28 24.5 23.5 28.8 18 30 C12.5 28.8 8 24.5 8 19 V11 Z" fill="#090B10" stroke="#FF3B9A" strokeWidth="1.5" />
        <circle cx="18" cy="17" r="3.2" fill="#56CCF2" />
        <path d="M15 24 H21" stroke="#2DD4BF" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  if (persona === "agent") {
    return (
      <svg viewBox="0 0 36 36" width={36} height={36} aria-hidden="true" className="shrink-0">
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#171C2B" stroke="#2DD4BF" strokeWidth="1.5" />
        <rect x="9" y="11" width="18" height="14" rx="4" fill="#090B10" stroke="#56CCF2" strokeWidth="1.5" />
        <circle cx="14.5" cy="18" r="2" fill="#56CCF2" />
        <circle cx="21.5" cy="18" r="2" fill="#FF3B9A" />
        <path d="M18 6 V11 M12 27 H24" stroke="#2DD4BF" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" width={36} height={36} aria-hidden="true" className="shrink-0">
      <rect x="2" y="2" width="32" height="32" rx="8" fill="#171C2B" stroke="#56CCF2" strokeWidth="1.5" />
      <circle cx="14" cy="15" r="4" fill="#56CCF2" />
      <circle cx="22.5" cy="16" r="3.5" fill="#FF3B9A" />
      <path d="M8 26 C8.5 22 11.5 20.5 14.5 20.5 C17.5 20.5 20 22 20.5 26" stroke="#2DD4BF" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M19 26 C19.5 23 21.5 21.5 23.8 21.5 C26 21.5 27.5 23 28 26" stroke="#56CCF2" strokeWidth="1.75" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function MissionIcon({ mission }: { mission: AdventureMission }) {
  if (mission === "rescue") {
    return (
      <svg viewBox="0 0 36 36" width={36} height={36} aria-hidden="true" className="shrink-0">
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#171C2B" stroke="#FBBF24" strokeWidth="1.5" />
        <circle cx="18" cy="18" r="8" fill="none" stroke="#FBBF24" strokeWidth="1.75" />
        <path d="M18 13 V18.5 L22 20.5" stroke="#56CCF2" strokeWidth="2" strokeLinecap="round" fill="none" />
      </svg>
    );
  }
  if (mission === "boss") {
    return (
      <svg viewBox="0 0 36 36" width={36} height={36} aria-hidden="true" className="shrink-0">
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#171C2B" stroke="#FF3B9A" strokeWidth="1.5" />
        <path d="M18 7 L28 18 L18 29 L8 18 Z" fill="#090B10" stroke="#FF3B9A" strokeWidth="1.5" />
        <path d="M15 18 L17.5 20.5 L22 15.5" stroke="#2DD4BF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" width={36} height={36} aria-hidden="true" className="shrink-0">
      <rect x="2" y="2" width="32" height="32" rx="8" fill="#171C2B" stroke="#2DD4BF" strokeWidth="1.5" />
      <path d="M10 18 L16 24 L26 12" stroke="#2DD4BF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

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
    title: "Ch 2 · 1-Hour Hold & one-tap claim",
    headline: "Neutral smart-contract custody until every seat confirms",
    body: "Money moves only after all participants confirm and a 1-hour safety hold clears. Every recipient then pulls their share directly with one-tap claims.",
    personaTakeaway: {
      everyday: "No single friend or host holds the cash in Venmo or a personal wallet.",
      venture: "Clear quorum logs + sharable Living Receipts prove settlement for bookkeeping.",
      agent: "Asynchronous pull payouts prevent push-payment transaction fee delays across agents.",
    },
  },
  {
    title: "Ch 3 · 72h automatic refund Mercy",
    headline: "Stalled circles unlock 100% principal with zero penalty",
    body: "If someone forgets or disappears, waiting past 72 hours lets any participant trigger the 72h automatic refund directly on the network. Victims pay zero TandaHBS standing penalty.",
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
      everyday: "Guests split up to $500 USDC cleanly; World ID opens caps up to $15,000.",
      venture: "Consistent closes across unique peers unlock higher escrow limits naturally.",
      agent: "Good bots cap safely at $250 standalone or scale cleanly inside human mandates.",
    },
  },
  {
    title: "Ch 5 · Community River & Kaizen Loop",
    headline: "Shape TandaBill and earn verified Ecosystem Value",
    body: "Protocol bills cost $0.00 today. Constructive bug catches, PRs, translations, and actionable onboarding insights reviewed by the Swarm strengthen the Community Contributions pillar.",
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

const LOCALE_META: Record<
  CeLocale,
  {
    code: string;
    label: string;
    culturalTag: string;
    bridgeLine: string;
    stepPrompt: string;
    quickTabLabel: string;
    epicTabLabel: string;
    stepLabels: readonly [string, string, string];
    guidePillLabel: string;
  }
> = {
  en: {
    code: "EN",
    label: "English (Shared Tabs)",
    culturalTag: "Shared Tabs & Splits",
    bridgeLine:
      "Split dinner, tickets, or group bills in 3 quick screens. Zero custody (TandaBill holds $0), exact 5-min share approval, and 72h 100% refund exit if someone ghosts.",
    stepPrompt:
      "Pick a role, test a split, and practice 72h self-rescue — zero wallet needed.",
    quickTabLabel: "I'm Interested · Show Me More",
    epicTabLabel: "Epic Journey (5 Chapters)",
    stepLabels: ["1 · Character", "2 · Mission", "3 · Play & Pulse"],
    guidePillLabel: "Cultural guide — watch your cap grow",
  },
  es: {
    code: "ES",
    label: "Español (Tandas)",
    culturalTag: "Tandas y Cuentas Compartidas",
    bridgeLine:
      "Divide cenas, boletos o tandas en 3 pasos claros. Cero custodia (TandaBill retiene $0), aprobacion exacta de 5 min y salida 100% en 72h si alguien falla.",
    stepPrompt:
      "Elige un rol, prueba una cuenta y practica el rescate de 72h — sin wallet.",
    quickTabLabel: "Explorar en 60s · 3 Pasos",
    epicTabLabel: "Guia Completa (5 Capitulos)",
    stepLabels: ["1 · Perfil", "2 · Mision", "3 · Simular"],
    guidePillLabel: "Guía cultural — mira crecer tu tope",
  },
  pt: {
    code: "PT",
    label: "Português (Vaquinhas)",
    culturalTag: "Vaquinhas e Divisao Justa",
    bridgeLine:
      "Divida jantares, ingressos ou vaquinhas em 3 telas simples. Zero custodia (TandaBill guarda $0), aprovacao exata de 5 min e resgate 100% em 72h se alguem sumir.",
    stepPrompt:
      "Escolha um perfil, simule uma divisão e teste o resgate em 72h — sem carteira.",
    quickTabLabel: "Explorar em 60s · 3 Passos",
    epicTabLabel: "Guia Completo (5 Capitulos)",
    stepLabels: ["1 · Perfil", "2 · Missao", "3 · Simular"],
    guidePillLabel: "Guia cultural — veja seu limite crescer",
  },
  id: {
    code: "ID",
    label: "Bahasa Indonesia (Arisan)",
    culturalTag: "Arisan & Patungan Bersama",
    bridgeLine:
      "Bagi tagihan makan, tiket, atau arisan dalam 3 layar ringkas. Nol kustodi (TandaBill pegang $0), izin tepat 5 menit, dan refund 100% setelah 72 jam jika ada yang menghilang.",
    stepPrompt:
      "Pilih peran, coba patungan, dan latih refund 72 jam — tanpa dompet.",
    quickTabLabel: "Jelajahi 60d · 3 Langkah",
    epicTabLabel: "Panduan Lengkap (5 Bab)",
    stepLabels: ["1 · Peran", "2 · Misi", "3 · Simulasi"],
    guidePillLabel: "Panduan budaya — lihat batas Anda tumbuh",
  },
};

const FRICTION_TOPIC_LABELS: Record<CeFrictionTopic, string> = {
  approvals: "5m Approval & Permit2",
  "refund-72h": "72h Exit & 1h Hold",
  "guest-limits": "Guest / Band Caps",
  "invite-flow": "@name & Invite Link",
  "agent-json": "Agent JSON / Mandate",
  "hbs-progression": "HBS Bands & Contributions",
};

const NOTE_PLACEHOLDERS: Record<FeedbackReaction, string> = {
  clear: "What built your trust most? Tell us what felt crystal clear...",
  simpler: "Which step, term, or button slowed you down? Humans & agents read every note...",
  idea: "What group split, currency, or circle scenario should TandaBill support next?",
  bot: "Which JSON endpoint, MCP tool, or agent mandate guard would help your agent rail?",
};

const SAVED_RECEIPTS_KEY = "tandabill.kaizen.receipts.v1";
const PEER_PREFILL_RE = /^(@[a-zA-Z0-9_.-]{1,32}|0x[a-fA-F0-9]{40})$/;

type SandboxPresetId = "micro" | "dinner" | "cabin" | "milestone";

function formatSandboxUnits6(units: bigint): string {
  const raw = formatUnits6(units);
  const [whole, frac = "000000"] = raw.split(".");
  const trimmed = frac.replace(/0+$/, "");
  const padded = trimmed.length >= 2 ? trimmed : trimmed.padEnd(2, "0");
  return `${whole}.${padded}`;
}

function formatSandboxPerSeat(total: number, seats: number): string {
  const preview = splitEvenly(total.toFixed(2), seats);
  if (!preview) return `${total.toFixed(2)} USDC/seat`;
  if (preview.exact) {
    return `${formatSandboxUnits6(preview.base)} USDC/seat`;
  }
  const r = Number(preview.remainder);
  const hi = formatSandboxUnits6(preview.payouts[0]);
  const lo = formatSandboxUnits6(preview.payouts[preview.payouts.length - 1]);
  const firstSeats = r === 1 ? "Seat 1" : `Seats 1–${r}`;
  const restCount = seats - r;
  const restSeats = restCount === 1 ? `Seat ${seats}` : `Seats ${r + 1}–${seats}`;
  return `${firstSeats}: ${hi} · ${restSeats}: ${lo} USDC`;
}

const SANDBOX_PRESETS: ReadonlyArray<{
  id: SandboxPresetId;
  label: string;
  total: number;
  defaultSeats: number;
}> = [
  { id: "micro", label: "0.02 Practice", total: 0.02, defaultSeats: 2 },
  { id: "dinner", label: "$24 Dinner", total: 24, defaultSeats: 3 },
  { id: "cabin", label: "$120 Trip", total: 120, defaultSeats: 4 },
  { id: "milestone", label: "$1,500 Milestone", total: 1500, defaultSeats: 2 },
];

interface PeerTrustPreview {
  ok: boolean;
  display: string;
  bandLabel?: string;
  score?: number;
  classificationLabel?: string;
  queryTarget?: string;
  guestCap?: number;
  humanCap?: number;
  entityLabel?: string;
  caution?: string | null;
}

interface SavedKaizenReceipt {
  receiptId: string;
  reaction: FeedbackReaction;
  persona: AdventurePersona;
  createdAtIso: string;
  eligibility: string;
}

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
  compactOnHome = false,
  steppedScreens = false,
  headingAs = "h2",
  initialLocale = "en",
}: AdventureJourneyProps) {
  const HeadingTag = headingAs;
  const router = useRouter();
  const baseId = useId();
  const [track, setTrack] = useState<AdventureTrack>("quick");
  const [persona, setPersona] = useState<AdventurePersona>("everyday");
  const [mission, setMission] = useState<AdventureMission>("escrow");
  const [locale, setLocale] = useState<CeLocale>(initialLocale);
  const [activeScreen, setActiveScreen] = useState<1 | 2 | 3>(1);
  const [invitedTester, setInvitedTester] = useState<boolean>(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [bossChoice, setBossChoice] = useState<BossChoice>(null);
  const [simStep, setSimStep] = useState<number>(0);
  const [rescuePreview, setRescuePreview] = useState<boolean>(false);
  const [chapterIdx, setChapterIdx] = useState<number>(0);
  const [sandboxPreset, setSandboxPreset] = useState<SandboxPresetId>("micro");
  const [sandboxSeats, setSandboxSeats] = useState<number>(2);

  const [reaction, setReaction] = useState<FeedbackReaction>("clear");
  const [frictionTopic, setFrictionTopic] = useState<CeFrictionTopic | null>(null);
  const [handleInput, setHandleInput] = useState<string>(
    userHandle ? `@${userHandle}` : walletAddress ?? "",
  );
  const [noteInput, setNoteInput] = useState<string>("");
  const [peerPrefill, setPeerPrefill] = useState<string>("");
  const [prefillHint, setPrefillHint] = useState<string | null>(null);
  const [peerCheckBusy, setPeerCheckBusy] = useState<boolean>(false);
  const [checkedPeerEver, setCheckedPeerEver] = useState<boolean>(false);
  const [peerTrustResult, setPeerTrustResult] = useState<PeerTrustPreview | null>(null);
  const [receiptStatus, setReceiptStatus] = useState<string | null>(null);
  const [savedReceipts, setSavedReceipts] = useState<SavedKaizenReceipt[]>([]);
  const mountedAtRef = useRef<number>(Date.now());
  const prevPersonaRef = useRef<AdventurePersona>("everyday");
  const kaizenDetailsRef = useRef<HTMLDetailsElement | null>(null);
  const kaizenNoteRef = useRef<HTMLTextAreaElement | null>(null);
  const [visitedSteps, setVisitedSteps] = useState<string[]>(["everyday:0"]);
  const [visitedChapters, setVisitedChapters] = useState<number[]>([0]);
  const [testedRescueEver, setTestedRescueEver] = useState<boolean>(false);
  const [testedBossEver, setTestedBossEver] = useState<boolean>(false);
  const [simulatedHbsEver, setSimulatedHbsEver] = useState<boolean>(false);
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
    if (bossChoice !== null) setTestedBossEver(true);
  }, [bossChoice]);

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
      const lang = sp.get("lang");
      const inv = sp.get("invited");
      const tst = sp.get("tester");
      if (t === "epic" || t === "quick") setTrack(t);
      if (p === "everyday" || p === "venture" || p === "agent") setPersona(p);
      if (lang === "en" || lang === "es" || lang === "pt" || lang === "id") setLocale(lang);
      if (inv === "1" || inv === "true" || tst === "1") setInvitedTester(true);
    } catch {
      /* ignore URL read failure */
    }
    try {
      const rawSaved = window.localStorage?.getItem(SAVED_RECEIPTS_KEY);
      if (rawSaved) {
        const parsed = JSON.parse(rawSaved);
        if (Array.isArray(parsed)) {
          setSavedReceipts(
            parsed
              .filter(
                (item): item is SavedKaizenReceipt =>
                  !!item && typeof item.receiptId === "string" && typeof item.reaction === "string",
              )
              .slice(0, 5),
          );
        }
      }
    } catch {
      /* ignore storage read failure */
    }
  }, []);

  // i18n (t_de9af756): keep <html lang> in sync with the active guide locale —
  // the URL ?lang= pre-set (initialLocale) or an in-page locale pill tap.
  useEffect(() => {
    try {
      document.documentElement.lang = locale;
    } catch {
      /* SSR or torn-down document — nothing to sync */
    }
  }, [locale]);

  useEffect(() => {
    setSimStep(0);
    setRescuePreview(false);
    setMission("escrow");
    setBossChoice(null);
  }, [persona]);

  const currentPersona = PERSONA_META[persona];
  const activeStep = currentPersona.steps[Math.min(simStep, currentPersona.steps.length - 1)];
  const activeChapter = EPIC_CHAPTERS[Math.min(chapterIdx, EPIC_CHAPTERS.length - 1)];
  const personaStepsExplored = visitedSteps.filter((s) => s.startsWith(`${persona}:`)).length;
  const activeLocale = LOCALE_META[locale];
  const activePreset = SANDBOX_PRESETS.find((p) => p.id === sandboxPreset) ?? SANDBOX_PRESETS[0];
  const perSeatSummary = formatSandboxPerSeat(activePreset.total, sandboxSeats);
  const tierFitLine =
    activePreset.total <= 25
      ? "Tier Fit: Guest ($25-$500), Human ($50-$15,000), & Solo Bot ($250) ✓"
      : activePreset.total <= 250
        ? "Tier Fit: Guest+ ($100-$500), Human ($250-$15,000), & Solo Bot ($250) ✓"
        : activePreset.total <= 500
          ? "Tier Fit: Guest ceiling ($500) & Verified Human ($1,500-$15,000) ✓"
          : "Tier Fit: Verified Human ($1,500-$15,000) or Sponsored Agent ($2,500) · Above $500 Guest cap";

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
      `- Locale: ${locale.toUpperCase()}`,
      `- Radial Signal: ${reactionLabel}`,
      ...(frictionTopic ? [`- Topic Focus: ${frictionTopic}`] : []),
      `- Responder World @username or Wallet: ${cleanHandle}`,
      `- Insight / Suggestion: ${cleanNote || "(Quick radial signal — no extra text)"}`,
      "",
      "Note: Raw pulse clicks earn 0 score to block click-farming. Verified feedback that ships as a TandaBill improvement qualifies for TandaHBS Community & Ecosystem Value standing.",
    ].join("\n");
    return { receiptId, cleanHandle, cleanNote, body, reactionLabel };
  }, [handleInput, noteInput, reaction, frictionTopic, locale, track, persona, currentPersona.title]);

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
          frictionTopic,
          locale,
          handle: handleInput,
          note: noteInput,
          interaction: {
            stepsVisited: Math.max(1, visitedSteps.length),
            chaptersVisited: visitedChapters.length,
            testedRescue: testedRescueEver,
            testedBoss: testedBossEver,
            checkedPeer: checkedPeerEver,
            simulatedHbsGrowth: simulatedHbsEver,
            personaSwitches,
            dwellBucket,
          },
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        deduped?: boolean;
        error?: string;
        record?: {
          receiptId?: string;
          evidenceSha256?: string;
          stewardshipEligibility?: string;
          createdAtIso?: string;
        };
      } | null;
      if (!res.ok || !body?.ok) {
        setDirectResult({
          ok: false,
          message: body?.error || "Unable to send CE pulse right now.",
        });
      } else {
        const rid = body.record?.receiptId ?? kaizenPacket.receiptId;
        const sha = body.record?.evidenceSha256;
        const eligibility =
          body.record?.stewardshipEligibility ??
          (noteInput.trim().length >= 12 ? "eligible_on_merged_kaizen_pr" : "telemetry_signal_only");
        setDirectResult({
          ok: true,
          sha256: sha,
          message: `${rid} received by Gate-0 Airlock (${body.deduped ? "deduped" : "logged"}, 0 raw pts until shipped).`,
        });
        const nextEntry: SavedKaizenReceipt = {
          receiptId: rid,
          reaction,
          persona,
          createdAtIso: body.record?.createdAtIso ?? new Date().toISOString(),
          eligibility,
        };
        setSavedReceipts((prev) => {
          const updated = [nextEntry, ...prev.filter((item) => item.receiptId !== rid)].slice(0, 5);
          try {
            window.localStorage?.setItem(SAVED_RECEIPTS_KEY, JSON.stringify(updated));
          } catch {
            /* ignore storage failure */
          }
          return updated;
        });
      }
    } catch {
      setDirectResult({ ok: false, message: "Network error reaching /api/ce-kaizen." });
    } finally {
      setSubmittingDirect(false);
    }
  }

  async function checkPeerStanding() {
    const cleanPeer = peerPrefill.trim();
    if (!cleanPeer || !PEER_PREFILL_RE.test(cleanPeer)) {
      setPrefillHint("Enter @username (with @) or a 42-char 0x address to preview live TandaHBS standing.");
      return;
    }
    setPrefillHint(null);
    setPeerCheckBusy(true);
    try {
      const res = await fetch(`/api/hbs-standing?address=${encodeURIComponent(cleanPeer)}`, {
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        address?: string;
        worldHandle?: string | null;
        trustScore?:
          | number
          | {
              score100?: number;
              classification?: string;
              classificationLabel?: string;
            };
        isContract?: boolean | null;
        cautionIndicators?: Array<{ label?: string }>;
        band?: {
          id?: string;
          label?: string;
          guestCapUsdc?: number;
          humanCapUsdc?: number;
        };
      } | null;
      if (!res.ok || !body?.band) {
        setPeerTrustResult({
          ok: false,
          display: body?.error || "Could not resolve handle or wallet right now.",
        });
        return;
      }
      setCheckedPeerEver(true);
      const shortAddr = body.address
        ? `${body.address.slice(0, 6)}...${body.address.slice(-4)}`
        : cleanPeer;
      const numericScore =
        typeof body.trustScore === "number"
          ? body.trustScore
          : typeof body.trustScore?.score100 === "number"
            ? body.trustScore.score100
            : undefined;
      const classificationLabel =
        typeof body.trustScore === "object" &&
        body.trustScore &&
        typeof body.trustScore.classificationLabel === "string"
          ? body.trustScore.classificationLabel
          : undefined;
      const queryTarget = body.worldHandle || body.address || cleanPeer;
      setPeerTrustResult({
        ok: true,
        display: body.worldHandle || shortAddr,
        bandLabel: `${body.band.label ?? "Starter"}`,
        score: numericScore,
        classificationLabel,
        queryTarget,
        guestCap: body.band.guestCapUsdc,
        humanCap: body.band.humanCapUsdc,
        entityLabel: body.isContract ? "Smart Contract / AA" : "Standard Wallet",
        caution:
          Array.isArray(body.cautionIndicators) && body.cautionIndicators.length > 0
            ? "Caution indicator present: start with <= $25 USDC."
            : null,
      });
    } catch {
      setPeerTrustResult({
        ok: false,
        display: "Network error checking /api/hbs-standing right now.",
      });
    } finally {
      setPeerCheckBusy(false);
    }
  }

  async function inviteTester() {
    const shareUrl = `https://app.tandabill.world/try?invited=1&persona=${encodeURIComponent(persona)}`;
    const inviteText = `Can you test this 60-second TandaBill escrow walkthrough on mobile and drop one UX note? No wallet needed: ${shareUrl}`;
    try {
      const mkMod = await import("@worldcoin/minikit-js").catch(() => null);
      const mk = mkMod?.MiniKit;
      if (mk?.isInstalled?.() && typeof mk.share === "function") {
        await mk.share({
          title: "Test TandaBill · 60s Escrow Quest",
          text: "Can you test this 60-second TandaBill walkthrough and drop one UX note? No wallet needed.",
          url: shareUrl,
        });
        setShareStatus("Tester invite link ready to share ✓");
        return;
      }
    } catch {
      /* fall through to Web Share / Clipboard */
    }
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: "Test TandaBill · 60s Escrow Quest",
          text: "Can you test this 60-second TandaBill walkthrough and drop one UX note? No wallet needed.",
          url: shareUrl,
        });
        setShareStatus("Tester invite link ready to share ✓");
        return;
      }
    } catch {
      /* fall through to clipboard */
    }
    try {
      await navigator.clipboard?.writeText(inviteText);
    } catch {
      /* ignore clipboard refusal */
    }
    setShareStatus(`Tester invite link ready to share ✓ (${shareUrl})`);
  }

  async function launchMicroPractice() {
    const cleanPeer = peerPrefill.trim();
    if (cleanPeer && !PEER_PREFILL_RE.test(cleanPeer)) {
      setPrefillHint("Enter @username (with @) or a 42-char 0x address, or clear the box to prefill amount only.");
      return;
    }
    setPrefillHint(null);
    const toQuery = cleanPeer ? `&to=${encodeURIComponent(cleanPeer)}` : "";
    const dest = `/create?preset=micro&persona=${encodeURIComponent(persona)}${toQuery}`;
    if (signedIn) {
      router.push(dest);
      return;
    }
    await signInAtIntent(dest);
  }

  if (compactOnHome) {
    return (
      <section
        id="adventure-journey"
        data-testid="adventure-journey"
        aria-labelledby={`${baseId}-heading`}
        className="shield-rim w-full rounded-2xl bg-neutral-900/70 p-3.5 text-neutral-100"
      >
        <header className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={`${baseId}-heading`} className="text-sm font-bold text-neutral-50">
              The 60-Second Demo Quest
            </h2>
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              $0 · No Wallet
            </span>
          </div>
          <p className="text-xs leading-snug text-neutral-300">
            Pick a role to practice a split, test the 72-hour automatic refund, and share feedback — no wallet needed.
          </p>
        </header>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {(["everyday", "venture", "agent"] as const).map((key) => {
            const label =
              key === "everyday"
                ? "Everyday"
                : key === "venture"
                  ? "Milestones"
                  : "AI Agent";
            return (
              <Link
                key={key}
                href={`/learn?persona=${key}`}
                data-testid={`home-demo-chip-${key}`}
                className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-surface-2/80 px-1.5 py-1.5 text-center text-[11px] font-semibold text-sky-200 hover:border-sky-400"
              >
                <PersonaEmblem persona={key} />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Link
            href="/learn"
            data-btn-tone="sky"
            data-testid="home-launch-try"
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-sky-500 px-3 text-xs font-bold text-background hover:bg-sky-400"
          >
            Try the 60-Second Demo →
          </Link>
          <Link
            href="/create?preset=micro"
            data-testid="home-launch-micro"
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-neutral-700 bg-neutral-900/70 px-3 text-xs font-semibold text-emerald-300 hover:border-emerald-400"
          >
            0.01 USDC Practice Split
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      id="adventure-journey"
      data-testid="adventure-journey"
      aria-labelledby={`${baseId}-heading`}
      className={`shield-rim w-full rounded-2xl bg-neutral-900/70 text-neutral-100 ${steppedScreens ? "p-3" : "p-4"}`}
    >
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <HeadingTag
            id={`${baseId}-heading`}
            className={headingAs === "h1" ? "text-xl font-bold text-neutral-50" : "text-base font-bold text-neutral-50"}
          >
            The 60-Second Demo Quest
          </HeadingTag>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            Humans, Guests &amp; Good Bots · $0.00 Fee
          </span>
        </div>
        <p className="text-xs leading-relaxed text-neutral-300">
          {activeLocale.stepPrompt}
        </p>
      </header>

      <div
        data-testid="demo-locale-bar"
        role="group"
        aria-label="Guide language"
        className={`${steppedScreens ? "mt-1.5" : "mt-2.5"} grid grid-cols-4 gap-1.5`}
      >
        {(["en", "es", "pt", "id"] as const).map((loc) => (
          <button
            key={loc}
            type="button"
            data-testid={`demo-locale-${loc}`}
            aria-label={`${LOCALE_META[loc].code} · ${LOCALE_META[loc].label}`}
            aria-pressed={locale === loc}
            onClick={() => setLocale(loc)}
            className="min-h-[44px] rounded-xl text-center text-xs font-semibold transition-colors"
          >
            {LOCALE_META[loc].code}
          </button>
        ))}
      </div>

      {invitedTester && (
        <p
          data-testid="demo-invited-banner"
          className="mt-1.5 rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-3 py-1.5 text-[11px] leading-relaxed text-emerald-200"
        >
          Friendly Tester Mode · Walk through 3 quick screens (~60s) and tap a reaction below. No wallet or login required.
        </p>
      )}

      <details
        data-testid="demo-context-drawer"
        open={!steppedScreens}
        className={`group ${steppedScreens ? "mt-1.5" : "mt-2"} rounded-xl border border-sky-500/25 bg-neutral-950/60 px-3 py-0.5 text-[11px] open:pb-2.5`}
      >
        <summary
          data-testid="ce-progress-strip"
          className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden"
        >
          <span className="font-semibold text-sky-200 tabular-nums">
            {track === "epic"
              ? `${visitedChapters.length}/${EPIC_CHAPTERS.length} chapters read`
              : `${personaStepsExplored}/${currentPersona.steps.length} steps explored`}
            {testedRescueEver ? " · 72h rescue tested ✓" : ""}
            {testedBossEver ? " · shield tested ✓" : ""}
          </span>
          <span className="flex items-center gap-1 text-right text-neutral-400">
            <span>clicks never move your score · {activeLocale.guidePillLabel}</span>
            <span aria-hidden className="text-sky-400 transition-transform duration-200 group-open:rotate-180">
              &#9662;
            </span>
          </span>
        </summary>
        <div className="space-y-2 border-t border-neutral-800/80 pt-2">
          <div
            data-testid="demo-cultural-bridge"
            className="leading-relaxed text-neutral-200"
          >
            <span className="mr-1.5 inline-block rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 font-semibold text-sky-300">
              {activeLocale.culturalTag}
            </span>
            <span>{activeLocale.bridgeLine}</span>
          </div>
          <div
            data-testid="adventure-stage-strip"
            className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-amber-100"
          >
            <span className="font-semibold text-amber-300">
              TandaHBS Path: $50 → $250 → $1,500 → $5,000 → $15,000
            </span>
            <span className="text-neutral-300">
              Real settlements &amp; shipped ideas build standing
            </span>
          </div>
        </div>
      </details>

      {/* Track Tabs following Modern Web Guidance (aria-selected + border-b-2 shape indicator) */}
      <div
        role="tablist"
        aria-label="Onboarding track"
        className={`${steppedScreens ? "mt-1.5" : "mt-2"} flex gap-2 border-b border-neutral-800`}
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
          {activeLocale.quickTabLabel}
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
          {activeLocale.epicTabLabel}
        </button>
      </div>

      {steppedScreens && track === "quick" && (
        <div
          data-testid="demo-screen-stepper"
          role="group"
          aria-label="Quest screens"
          className="mt-1.5 grid grid-cols-3 gap-1.5"
        >
          {[
            { n: 1 as const, label: activeLocale.stepLabels[0] },
            { n: 2 as const, label: activeLocale.stepLabels[1] },
            { n: 3 as const, label: activeLocale.stepLabels[2] },
          ].map((s) => (
            <button
              key={s.n}
              type="button"
              data-testid={`demo-step-btn-${s.n}`}
              aria-pressed={activeScreen === s.n}
              onClick={() => setActiveScreen(s.n)}
              className={`min-h-[44px] rounded-xl px-2 text-center text-[11px] font-semibold leading-tight transition-colors ${
                activeScreen === s.n
                  ? "border border-sky-400/70 bg-sky-500/15 text-sky-200"
                  : "border border-neutral-800 bg-neutral-950/60 text-neutral-400 hover:text-neutral-200"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}

      {/* Level 1: Graphical Character Select Arcade */}
      {(() => {
        const avatarArcade = (
          <div className={steppedScreens ? "pt-1" : "mt-3"} data-testid="demo-avatar-arcade">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                Level 1 · Character Select
              </p>
              <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-neutral-400">
                Escrow safety active · {currentPersona.shieldBar}%
              </span>
            </div>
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
                    data-arcade-card="true"
                    data-arcade-selected={selected ? "true" : "false"}
                    onClick={() => {
                      setPersona(key);
                      if (steppedScreens && track === "quick") setActiveScreen(2);
                    }}
                    className="flex min-h-[44px] flex-col gap-1.5 rounded-xl p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 focus-visible:outline-offset-2"
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <PersonaEmblem persona={key} />
                        <span className="min-w-0">
                          <span className="block font-mono text-[9px] font-bold uppercase tracking-wider text-sky-300">
                            {meta.classTag}
                          </span>
                          <span className="block text-xs font-bold text-neutral-50">
                            {meta.title}
                          </span>
                        </span>
                      </span>
                      <span aria-hidden className={selected ? "text-sky-300" : "text-neutral-600"}>
                        {selected ? "●" : "○"}
                      </span>
                    </span>
                    <span className="block text-[11px] leading-snug text-neutral-300">
                      {meta.subtitle}
                    </span>
                    <span className="inline-flex w-fit rounded-full border border-neutral-700/80 bg-neutral-950/70 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                      {meta.statLine}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );

        if (steppedScreens) {
          return (
            <details
              data-testid="demo-screen-1"
              open={track === "epic" || activeScreen === 1}
              className="mt-1.5 rounded-xl border border-neutral-800 bg-neutral-950/60 px-3 py-0.5"
            >
              <summary
                onClick={(e) => {
                  e.preventDefault();
                  setActiveScreen(1);
                }}
                className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-sky-300"
              >
                <span>Screen 1 · Character: {currentPersona.title} ✓</span>
                <span className="font-mono text-[10px] text-neutral-400">
                  {activeScreen === 1 ? "Open" : "Tap to change"}
                </span>
              </summary>
              <div className="pb-3">{avatarArcade}</div>
            </details>
          );
        }
        return avatarArcade;
      })()}

      {/* Level 2 + Level 3: Quick Mission Classification & Interactive Quest Stage */}
      {track === "quick" && (() => {
        const missionTitle =
          mission === "rescue"
            ? "72h Ghosted Peer Rescue"
            : mission === "boss"
              ? "Ungameable Shield Check"
              : "Standard Escrow Run";

        const missionGrid = (
          <div data-testid="demo-mission-grid" className={steppedScreens ? "pt-1" : undefined}>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
              Level 2 · Tap a Mission Classification
            </p>
            <div
              role="radiogroup"
              aria-label="Mission classification"
              className="grid grid-cols-1 gap-2 sm:grid-cols-3"
            >
              {[
                {
                  id: "escrow" as const,
                  idx: 0,
                  title: "Standard Escrow Run",
                  desc: "Draft -> 5m Lock -> Claim",
                },
                {
                  id: "rescue" as const,
                  idx: 1,
                  title: "72h Ghosted Peer Rescue",
                  desc: "100% Principal Unwind",
                },
                {
                  id: "boss" as const,
                  idx: 2,
                  title: "Ungameable Shield Check",
                  desc: "Verify Permit2 & Graph Math",
                },
              ].map((m) => {
                const activeMission = mission === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={activeMission}
                    data-testid={`demo-mission-${m.idx}`}
                    data-arcade-card="true"
                    data-arcade-selected={activeMission ? "true" : "false"}
                    onClick={() => {
                      setMission(m.id);
                      if (m.id === "rescue") {
                        setRescuePreview(true);
                      } else {
                        setRescuePreview(false);
                      }
                      if (steppedScreens) setActiveScreen(3);
                    }}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-xl p-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 focus-visible:outline-offset-2"
                  >
                    <MissionIcon mission={m.id} />
                    <span className="min-w-0">
                      <span className="block text-xs font-bold text-neutral-100">{m.title}</span>
                      <span className="block text-[10px] text-neutral-400">{m.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );

        const questStage = (
          <div data-testid="demo-quest-screen" className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-sky-300">
                Level 3 · Live Simulation · {currentPersona.sampleTotal}
              </span>
              <span className="font-mono text-neutral-400 tabular-nums">
                Step {simStep + 1} / {currentPersona.steps.length}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5" aria-label="Quest levels">
              {currentPersona.steps.map((step, idx) => {
                const activeNode = mission === "escrow" && !rescuePreview && simStep === idx;
                return (
                  <button
                    key={step.label}
                    type="button"
                    data-testid={`demo-level-node-${idx}`}
                    data-arcade-card="true"
                    data-arcade-selected={activeNode ? "true" : "false"}
                    onClick={() => {
                      setMission("escrow");
                      setRescuePreview(false);
                      setSimStep(idx);
                    }}
                    className="min-h-[44px] rounded-lg px-2 py-1 text-center font-mono text-[10px] font-bold text-neutral-200"
                  >
                    Step {idx + 1}
                  </button>
                );
              })}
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
                  : mission === "boss"
                    ? "border-rose-500/50 bg-rose-950/15"
                    : "border-neutral-800 bg-neutral-900/70"
              }`}
            >
              {rescuePreview ? (
                <>
                  <p className="text-xs font-bold text-amber-200">
                    72h Auto-Exit Preview · the 72h automatic refund ✓
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-200">
                    {currentPersona.rescueCopy}
                  </p>
                </>
              ) : mission === "boss" ? (
                <div data-testid="demo-boss-fork" className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="text-xs font-bold text-rose-200">
                      Shield Verification · Ungameable Value Guard
                    </p>
                    <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-200">
                      Earn-to-Burn Invariant
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-neutral-200">
                    Compare how TandaHBS code evaluates repeated transfers versus distinct real contribution:
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      data-testid="demo-choice-guard"
                      data-arcade-card="true"
                      data-arcade-selected={bossChoice === "guard" ? "true" : "false"}
                      onClick={() => setBossChoice("guard")}
                      className="min-h-[44px] rounded-xl p-2.5 text-left text-xs font-semibold text-rose-200"
                    >
                      Test Circular Loop &amp; Allowance Guard
                    </button>
                    <button
                      type="button"
                      data-testid="demo-choice-honest"
                      data-arcade-card="true"
                      data-arcade-selected={bossChoice === "honest" ? "true" : "false"}
                      onClick={() => setBossChoice("honest")}
                      className="min-h-[44px] rounded-xl p-2.5 text-left text-xs font-semibold text-emerald-200"
                    >
                      Complete Distinct Split &amp; Stewardship
                    </button>
                  </div>
                  {bossChoice !== null && (
                    <p
                      data-testid="demo-boss-outcome"
                      role="status"
                      className={`rounded-lg border px-2.5 py-2 text-xs leading-relaxed ${
                        bossChoice === "guard"
                          ? "border-amber-500/40 bg-amber-950/30 text-amber-200"
                          : "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                      }`}
                    >
                      {bossChoice === "guard"
                        ? currentPersona.bossGuardResult
                        : currentPersona.bossHonestResult}
                    </p>
                  )}
                </div>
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

            {/* Live Seat & Zero-Custody Lockbox Visualizer */}
            {(() => {
              const flowNodes = rescuePreview
                ? [
                    { title: "1. Your Seat", state: "100% Refunded", tone: "text-emerald-300 border-emerald-500/35" },
                    { title: "2. Bill Contract", state: "0 Custody · 72h Exit", tone: "text-amber-300 border-amber-500/35" },
                    { title: "3. Peer Seat", state: "Ghosted · 0 Penalty", tone: "text-neutral-300 border-neutral-700" },
                  ]
                : mission === "boss"
                  ? [
                      {
                        title: "1. Wallet A",
                        state: bossChoice === "guard" ? "Loop A -> B -> A" : "Unique Peer Split",
                        tone: "text-sky-300 border-sky-500/35",
                      },
                      {
                        title: "2. Permit2 + HBS",
                        state: bossChoice === "guard" ? "0 HBS · Concave Cap" : "0 Custody · Verified",
                        tone: bossChoice === "guard" ? "text-amber-300 border-amber-500/35" : "text-emerald-300 border-emerald-500/35",
                      },
                      {
                        title: "3. Wallet B",
                        state: bossChoice === "guard" ? "Wash Net = ~0" : "Settled Cleanly ✓",
                        tone: bossChoice === "guard" ? "text-rose-300 border-rose-500/35" : "text-emerald-300 border-emerald-500/35",
                      },
                    ]
                  : simStep === 0
                    ? [
                        { title: "1. Your Seat", state: "Drafted ($0 spent)", tone: "text-sky-300 border-sky-500/35" },
                        { title: "2. Bill Contract", state: "0 Custody Ready", tone: "text-neutral-200 border-neutral-700" },
                        { title: "3. Peer Seat", state: "Invited (@name / 0x)", tone: "text-neutral-300 border-neutral-700" },
                      ]
                    : simStep === 1
                      ? [
                          { title: "1. Your Seat", state: "5m Exact Approval", tone: "text-sky-300 border-sky-500/35" },
                          { title: "2. Bill Contract", state: "Exact Share Locked ($0 Fee)", tone: "text-sky-200 border-sky-500/35" },
                          { title: "3. Peer Seat", state: "Funding Match", tone: "text-amber-300 border-amber-500/35" },
                        ]
                      : simStep === 2
                        ? [
                            { title: "1. Your Seat", state: "Confirmed + 1h Hold", tone: "text-emerald-300 border-emerald-500/35" },
                            { title: "2. Bill Contract", state: "Quorum Clear (0 Custody)", tone: "text-sky-300 border-sky-500/35" },
                            { title: "3. Peer Seat", state: "Confirmed + 1h Hold", tone: "text-emerald-300 border-emerald-500/35" },
                          ]
                        : [
                            { title: "1. Your Seat", state: "Pulled with one-tap claims", tone: "text-emerald-300 border-emerald-500/35" },
                            { title: "2. Bill Contract", state: "Settled ✓ · $0 Held", tone: "text-emerald-300 border-emerald-500/35" },
                            { title: "3. Peer Seat", state: "Pulled 100% Share", tone: "text-emerald-300 border-emerald-500/35" },
                          ];

              return (
                <div
                  data-testid="demo-seat-visualizer"
                  className="grid grid-cols-3 gap-1.5"
                  aria-label="Live escrow seat flow"
                >
                  {flowNodes.map((node) => (
                    <div
                      key={node.title}
                      className={`rounded-lg border bg-neutral-950/70 px-2 py-1.5 text-center ${node.tone}`}
                    >
                      <p className="font-mono text-[10px] font-bold text-neutral-300">{node.title}</p>
                      <p className="mt-0.5 text-[10px] font-semibold leading-tight">{node.state}</p>
                    </div>
                  ))}
                </div>
              );
            })()}

            <div
              data-testid="demo-split-sandbox"
              className="mt-2.5 rounded-xl border border-neutral-800 bg-neutral-950/70 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  Try Your Real Split Math
                </p>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                  $0.00 fee
                </span>
              </div>
              <div
                role="group"
                aria-label="Choose split preset amount"
                className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4"
              >
                {SANDBOX_PRESETS.map((preset) => {
                  const selected = sandboxPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`demo-sandbox-preset-${preset.id}`}
                      aria-pressed={selected}
                      onClick={() => {
                        setSandboxPreset(preset.id);
                        setSandboxSeats(preset.defaultSeats);
                      }}
                      className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition-colors ${
                        selected
                          ? "border-sky-400 bg-sky-400 text-slate-950 font-bold"
                          : "border-neutral-700 bg-neutral-900 text-neutral-200 hover:border-sky-400/60"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-neutral-300">
                  Participants ({sandboxSeats} seats)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="demo-seats-minus"
                    aria-label="Decrease seats"
                    data-tap-tight="true"
                    disabled={sandboxSeats <= 2}
                    onClick={() => setSandboxSeats((prev) => Math.max(2, prev - 1))}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-neutral-700 bg-neutral-900 px-3 text-sm font-bold text-neutral-100 hover:border-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    -
                  </button>
                  <span
                    data-testid="demo-seats-value"
                    className="min-w-[64px] text-center font-mono text-xs font-bold text-neutral-100"
                  >
                    {sandboxSeats} seats
                  </span>
                  <button
                    type="button"
                    data-testid="demo-seats-plus"
                    aria-label="Increase seats"
                    data-tap-tight="true"
                    disabled={sandboxSeats >= 5}
                    onClick={() => setSandboxSeats((prev) => Math.min(5, prev + 1))}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-neutral-700 bg-neutral-900 px-3 text-sm font-bold text-neutral-100 hover:border-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>
              <div
                data-testid="demo-sandbox-breakdown"
                className="mt-2 rounded-lg border border-neutral-800 bg-neutral-900/75 px-2.5 py-2 text-[11px] text-neutral-200"
              >
                <p className="font-mono font-bold text-emerald-200">
                  {perSeatSummary} · {activePreset.total.toFixed(2)} USDC total ({sandboxSeats} seats)
                </p>
                <p className="mt-0.5 text-neutral-300">
                  5m Exact Permit2 Lock · $0.00 fee
                </p>
                <p className="mt-0.5 text-sky-200">{tierFitLine}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="adventure-sim-next"
                data-btn-tone="sky"
                onClick={() => {
                  setMission("escrow");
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
                onClick={() => {
                  setRescuePreview((prev) => {
                    const next = !prev;
                    setMission(next ? "rescue" : "escrow");
                    return next;
                  });
                }}
                className="min-h-[44px] rounded-full border border-neutral-700 bg-neutral-900 px-3 text-xs font-semibold text-neutral-200 hover:border-amber-400 focus-visible:outline-2 focus-visible:outline-sky-300 focus-visible:outline-offset-2"
              >
                {rescuePreview ? "Back to Step" : "Test 72h Self-Rescue"}
              </button>
            </div>

            <div
              data-testid="demo-live-proofs"
              className="grid grid-cols-1 gap-1.5 sm:grid-cols-2"
            >
              <Link
                href="/bills/0xc0901cFD785c31DCB7c4f93620f46EAd11910222"
                data-testid="demo-proof-settled"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-800 bg-neutral-950/70 px-3 text-center text-[11px] font-semibold text-sky-300 hover:border-sky-400"
              >
                Verify Real Settled Bill (DF1) ↗
              </Link>
              <Link
                href="/bills/0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe"
                data-testid="demo-proof-rescued"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-800 bg-neutral-950/70 px-3 text-center text-[11px] font-semibold text-amber-200 hover:border-amber-400"
              >
                Verify Real 72h Self-Rescue (D1) ↗
              </Link>
            </div>
          </div>
        );

        return (
          <div
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-quick`}
            data-testid="panel-quick"
            className="mt-3 flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-950/75 p-3"
          >
            {steppedScreens ? (
              <>
                <details
                  data-testid="demo-screen-2"
                  open={activeScreen === 2}
                  className="rounded-xl border border-neutral-800 bg-neutral-950/60 px-3 py-1"
                >
                  <summary
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveScreen(2);
                    }}
                    className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-sky-300"
                  >
                    <span>Screen 2 · Mission: {missionTitle} ✓</span>
                    <span className="font-mono text-[10px] text-neutral-400">
                      {activeScreen === 2 ? "Open" : "Tap to change"}
                    </span>
                  </summary>
                  <div className="pb-3">{missionGrid}</div>
                </details>
                <details
                  data-testid="demo-screen-3"
                  open={activeScreen === 3}
                  className="rounded-xl border border-neutral-800 bg-neutral-950/60 px-3 py-1"
                >
                  <summary
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveScreen(3);
                    }}
                    className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-sky-300"
                  >
                    <span>Screen 3 · Play &amp; Test Outcomes</span>
                    <span className="font-mono text-[10px] text-neutral-400">
                      {activeScreen === 3 ? "Open" : "Tap to open"}
                    </span>
                  </summary>
                  <div className="pb-3 pt-1">{questStage}</div>
                </details>
              </>
            ) : (
              <>
                {missionGrid}
                {questStage}
              </>
            )}
          </div>
        );
      })()}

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
              data-btn-tone="sky"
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

      {/* Real 0.01 USDC First-Handshake Action + Confidence Readiness Card */}
      <div
        data-testid="demo-confidence-card"
        className="mt-3 rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3"
      >
        <p className="text-xs font-bold text-emerald-200">
          Ready for a Real On-Chain Handshake? Try 0.01 USDC Per Share
        </p>
        <div
          data-testid="demo-confidence-meter"
          className="mt-2 grid grid-cols-2 gap-1.5 text-[10px]"
        >
          <span
            className={`rounded-lg border px-2 py-1 text-center font-semibold ${
              personaStepsExplored >= 2
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-neutral-800 bg-neutral-950/60 text-neutral-300"
            }`}
          >
            Escrow Flow ({personaStepsExplored}/{currentPersona.steps.length})
          </span>
          <span
            className={`rounded-lg border px-2 py-1 text-center font-semibold ${
              testedRescueEver
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-neutral-800 bg-neutral-950/60 text-neutral-300"
            }`}
          >
            72h Exit ({testedRescueEver ? "Verified ✓" : "Tap Rescue above"})
          </span>
          <span
            className={`rounded-lg border px-2 py-1 text-center font-semibold ${
              testedBossEver
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-neutral-800 bg-neutral-950/60 text-neutral-300"
            }`}
          >
            Anti-Sybil ({testedBossEver ? "Verified ✓" : "Optional Boss check"})
          </span>
          <span
            className={`rounded-lg border px-2 py-1 text-center font-semibold ${
              checkedPeerEver
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-neutral-800 bg-neutral-950/60 text-neutral-300"
            }`}
          >
            Peer Trust ({checkedPeerEver ? "Verified ✓" : "Optional @peer check"})
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-neutral-300">
          Pre-fills a 0.02 USDC split (0.01 USDC each · $0.00 fee) so you can verify exact approvals, claim 100% of your confirmed share directly, or refund 100% after 72 hours with zero penalty. Concave Sybil weights stop bots from farming standing by looping pennies.
        </p>
        <p
          data-testid="demo-safe-promise"
          className="mt-1.5 rounded-lg border border-sky-500/25 bg-neutral-950/55 px-2.5 py-1.5 text-[11px] text-sky-200"
        >
          Safe Prefill Only: tapping below opens a 0.02 USDC test transaction (0.01 USDC per seat, $0.00 fee) and never auto-signs or moves funds.
        </p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1 text-[11px] font-medium text-neutral-300">
            Optional: pre-fill or verify a friend&apos;s @username or 0x address
            <input
              type="text"
              data-testid="demo-prefill-peer"
              value={peerPrefill}
              onChange={(e) => {
                setPeerPrefill(e.target.value);
                if (prefillHint) setPrefillHint(null);
              }}
              placeholder="@friend or 0x... (optional)"
              maxLength={42}
              autoComplete="off"
              spellCheck={false}
              className="min-h-[44px] rounded-xl border border-neutral-700 bg-neutral-900 px-3 font-mono text-xs text-neutral-100 placeholder:text-neutral-500"
            />
          </label>
          <button
            type="button"
            data-testid="demo-check-peer-btn"
            disabled={peerCheckBusy}
            onClick={() => void checkPeerStanding()}
            className="min-h-[44px] shrink-0 rounded-xl border border-sky-500/45 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-200 transition-colors hover:border-sky-300 disabled:opacity-50"
          >
            {peerCheckBusy ? "Checking..." : "Check @peer Standing"}
          </button>
        </div>
        {prefillHint && (
          <p data-testid="demo-prefill-hint" role="status" className="mt-1 text-[11px] text-amber-300">
            {prefillHint}
          </p>
        )}
        {peerTrustResult && (
          <div
            data-testid="demo-peer-trust-preview"
            role="status"
            className={`mt-2 rounded-xl border px-3 py-2 text-[11px] ${
              peerTrustResult.ok
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-100"
                : "border-amber-500/40 bg-amber-500/10 text-amber-200"
            }`}
          >
            {peerTrustResult.ok ? (
              <div className="space-y-0.5">
                <p className="font-semibold text-emerald-200">
                  {peerTrustResult.display} · {peerTrustResult.bandLabel}
                  {peerTrustResult.classificationLabel ? ` · ${peerTrustResult.classificationLabel}` : ""}
                  {typeof peerTrustResult.score === "number" ? ` (Trust ${peerTrustResult.score})` : ""}
                </p>
                <p className="text-neutral-200">
                  Guest cap ${peerTrustResult.guestCap ?? 25} · Human cap ${peerTrustResult.humanCap ?? 50} ·{" "}
                  {peerTrustResult.entityLabel}
                </p>
                {peerTrustResult.caution && (
                  <p className="font-medium text-amber-200">{peerTrustResult.caution}</p>
                )}
                {peerTrustResult.queryTarget && (
                  <Link
                    href={`/trust?q=${encodeURIComponent(peerTrustResult.queryTarget)}`}
                    data-testid="demo-peer-trust-open-dossier"
                    className="inline-flex min-h-[44px] items-center font-semibold text-sky-300 underline underline-offset-4 hover:text-sky-200"
                  >
                    Inspect full 6-chain Trust Score →
                  </Link>
                )}
              </div>
            ) : (
              <p>{peerTrustResult.display}</p>
            )}
          </div>
        )}
        <div className="mt-2.5 flex flex-col gap-2">
          <button
            type="button"
            data-testid="adventure-try-micro"
            data-btn-tone="emerald"
            onClick={() => void launchMicroPractice()}
            className="min-h-[44px] w-full rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-emerald-300 focus-visible:outline-offset-2"
          >
            Try 0.01 USDC Practice Split →
          </button>
          {sandboxPreset !== "micro" && (
            <Link
              href={`/create?amount=${activePreset.total}${
                PEER_PREFILL_RE.test(peerPrefill.trim())
                  ? `&to=${encodeURIComponent(peerPrefill.trim())}`
                  : ""
              }`}
              data-testid="demo-draft-scenario"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-sky-400/50 bg-sky-500/15 px-4 text-xs font-semibold text-sky-200 transition-colors hover:border-sky-300"
            >
              Draft {activePreset.label} Split ({perSeatSummary} · {sandboxSeats} seats) →
            </Link>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/profile"
              data-testid="adventure-standing-link"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-700 bg-neutral-900 px-3 text-center text-xs font-semibold text-sky-300 hover:border-sky-400"
            >
              Lookup @name Standing
            </Link>
            <Link
              href="/bills"
              data-testid="demo-stewardship-quest"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 text-center text-xs font-semibold text-sky-200 hover:border-sky-400"
            >
              Stewardship Quests (/bills)
            </Link>
          </div>
        </div>
      </div>

      <HbsContributionLab
        locale={locale}
        savedReceipts={savedReceipts}
        onSimulatedGrowth={() => setSimulatedHbsEver(true)}
        onJumpToKaizenIdea={(topic) => {
          setReaction("idea");
          setFrictionTopic(topic);
          if (kaizenDetailsRef.current) {
            kaizenDetailsRef.current.open = true;
          }
          kaizenNoteRef.current?.focus();
        }}
      />

      {/* Collapsible Radial + Text Kaizen Feedback Pulse */}
      <details
        ref={kaizenDetailsRef}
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

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-neutral-300">
              Optional topic focus (routes straight to matching App screen)
            </span>
            <div
              data-testid="kaizen-topic-chips"
              role="group"
              aria-label="Friction topic focus"
              className="flex flex-wrap gap-1.5"
            >
              {VALID_FRICTION_TOPICS.map((topic) => {
                const pressed = frictionTopic === topic;
                return (
                  <button
                    key={topic}
                    type="button"
                    data-testid={`kaizen-topic-${topic}`}
                    aria-pressed={pressed}
                    onClick={() => setFrictionTopic((prev) => (prev === topic ? null : topic))}
                    className="min-h-[44px] rounded-full px-3 text-[11px] font-semibold transition-colors"
                  >
                    {FRICTION_TOPIC_LABELS[topic]}
                  </button>
                );
              })}
            </div>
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
              ref={kaizenNoteRef}
              data-testid="kaizen-note-input"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder={NOTE_PLACEHOLDERS[reaction]}
              className="rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-500"
            />
          </label>

          <p data-testid="kaizen-eligibility-hint" className="text-[11px] text-neutral-300">
            {noteInput.trim().length >= 12
              ? "PR-review ready: this note qualifies for verified TandaHBS credit if shipped."
              : `Add ${12 - noteInput.trim().length} more characters for Swarm PR-credit eligibility (quick taps still guide hotspots at 0 raw pts).`}
          </p>

          <p data-testid="kaizen-receipt-preview" className="font-mono text-[11px] text-neutral-400">
            Receipt: <span className="text-sky-300">{kaizenPacket.receiptId}</span> · Raw taps = 0 pts (anti-bot); shipped improvements earn verified TandaHBS credit.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="kaizen-submit-direct"
              data-btn-tone="emerald"
              aria-busy={submittingDirect}
              onClick={() => void submitCeDirect()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-emerald-300 focus-visible:outline-offset-2"
            >
              {submittingDirect ? "Screening & Sending…" : "Submit Instant CE Pulse"}
            </button>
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
          {savedReceipts.length > 0 && (
            <div
              data-testid="demo-saved-receipts"
              className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-2.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-sky-300">
                  Your Recent Saved Receipts ({savedReceipts.length})
                </span>
                <a
                  href="https://fluxnimbusai.com/tandabill/rewards/#contribute"
                  target="_blank"
                  rel="noreferrer"
                  data-testid="demo-portal-link"
                  className="font-semibold text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
                >
                  Full Contributions Portal ↗
                </a>
              </div>
              <ul className="mt-1.5 flex flex-col gap-1 font-mono text-[10px] text-neutral-300">
                {savedReceipts.map((item) => (
                  <li key={item.receiptId} className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-sky-200">{item.receiptId}</span>
                    <span className="text-neutral-400">
                      {item.persona} · {item.eligibility === "eligible_on_merged_kaizen_pr" ? "PR-review eligible" : "signal"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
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

      <div
        data-testid="demo-tester-invite"
        className="mt-2.5 flex flex-col gap-2 rounded-xl border border-neutral-800 bg-neutral-950/65 p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-sky-200">
            Grow the Community · Invite a Friendly Tester
          </span>
          <span className="text-[10px] text-neutral-400">60s check · No wallet needed</span>
        </div>
        <button
          type="button"
          data-testid="demo-share-tester"
          onClick={() => void inviteTester()}
          className="min-h-[44px] w-full rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 text-xs font-semibold text-sky-200 hover:border-sky-400"
        >
          Invite a Friend to Test &amp; Review ↗
        </button>
        {shareStatus && (
          <p data-testid="demo-share-status" role="status" className="font-mono text-[10px] text-emerald-300 break-all">
            {shareStatus}
          </p>
        )}
      </div>
    </section>
  );
}

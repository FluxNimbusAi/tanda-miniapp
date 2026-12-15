import { sha256, stringToBytes } from "viem";

export const CE_DAILY_SUBMISSION_LIMIT = 5;
export const CE_WINDOW_MS = 24 * 60 * 60 * 1000;
const CE_DEDUPE_MS = 24 * 60 * 60 * 1000;
const MAX_CE_RECORDS = 256;
const MAX_CE_CALLERS = 2048;

export const VALID_TRACKS = ["quick", "epic"] as const;
export const VALID_PERSONAS = ["everyday", "venture", "agent"] as const;
export const VALID_REACTIONS = ["clear", "simpler", "idea", "bot"] as const;
export const VALID_DWELL_BUCKETS = ["glance", "engaged", "deep"] as const;
export const VALID_FRICTION_TOPICS = [
  "approvals",
  "refund-72h",
  "guest-limits",
  "invite-flow",
  "agent-json",
  "hbs-progression",
] as const;
export const VALID_CE_LOCALES = ["en", "es", "pt", "id"] as const;

export type CeTrack = (typeof VALID_TRACKS)[number];
export type CePersona = (typeof VALID_PERSONAS)[number];
export type CeReaction = (typeof VALID_REACTIONS)[number];
export type CeDwellBucket = (typeof VALID_DWELL_BUCKETS)[number];
export type CeFrictionTopic = (typeof VALID_FRICTION_TOPICS)[number];
export type CeLocale = (typeof VALID_CE_LOCALES)[number];

export interface ShippedCeLoop {
  id: string;
  title: string;
  summary: string;
  source: string;
}

export const SHIPPED_CE_LOOPS: readonly ShippedCeLoop[] = [
  {
    id: "KZ-SHIPPED-01",
    title: "World @username Bidirectional Lookup",
    summary: "Replaced raw 0x-only inputs with @handle lookup across /create, /profile, and Trust Bureau.",
    source: "shipped product surface, World Chain escrow",
  },
  {
    id: "KZ-SHIPPED-02",
    title: "Peer Check Context Isolation",
    summary: "Fixed peer inspection showing Personal Wallet Loaded and protected user wallet storage.",
    source: "shipped product surfaces, wallet trust + peer isolation",
  },
  {
    id: "KZ-SHIPPED-03",
    title: "1-Tap In-App CE Pulse & Gate-0 Airlock",
    summary: "Removed GitHub-account barrier in Curated Experiences with deterministic prompt-injection screening.",
    source: "shipped product surface, curated experiences airlock",
  },
  {
    id: "KZ-SHIPPED-04",
    title: "Trust -> Create ?to= Prefill & Calm B1 Starter",
    summary: "Added ?to=&amount= escrow prefill from Trust lookups and calm Band 1 cold-start guidance on /create.",
    source: "shipped product surfaces, trust-to-create prefill",
  },
  {
    id: "KZ-SHIPPED-05",
    title: "Direct Contributions Portal CTA & Smart Account AA Guidance",
    summary: "Wired direct Contributions Portal link on /profile and bytecode-aware Smart Account framing in Trust scans.",
    source: "shipped product surfaces, contributions portal + smart account guidance",
  },
  {
    id: "KZ-SHIPPED-06",
    title: "Interactive TandaHBS Growth & Contribution Lab + Share Card",
    summary: "Added live B1-B5 zero-penalty simulator, 4 contribution lanes, copyable receipt passport, and social share card.",
    source: "shipped product surface, contribution lab",
  },
] as const;

export interface CeInteractionTelemetry {
  stepsVisited: number;
  chaptersVisited: number;
  testedRescue: boolean;
  testedBoss?: boolean;
  checkedPeer?: boolean;
  simulatedHbsGrowth?: boolean;
  personaSwitches: number;
  dwellBucket: CeDwellBucket;
}

export interface CeKaizenRecord {
  receiptId: string;
  evidenceSha256: string;
  track: CeTrack;
  persona: CePersona;
  reaction: CeReaction;
  focusStep: number;
  frictionTopic: CeFrictionTopic | null;
  locale: CeLocale;
  handle: string;
  note: string;
  interaction: CeInteractionTelemetry;
  untrustedDataOnly: true;
  immediateHbsPoints: 0;
  stewardshipEligibility: "eligible_on_merged_kaizen_pr" | "telemetry_signal_only";
  createdAtIso: string;
}

export interface SymbioticKaizenItem {
  key: string;
  frictionCount: number;
  targetAppSurface: string;
  symbioticAction: string;
}

export interface CeQuotaStatus {
  dailyLimit: number;
  used24h: number;
  remaining24h: number;
}

export type CeSubmissionResult =
  | {
      ok: true;
      status: 200;
      deduped: boolean;
      record: CeKaizenRecord;
      quota: CeQuotaStatus;
    }
  | {
      ok: false;
      status: 400 | 403 | 422 | 429;
      code:
        | "INVALID_CE_PAYLOAD"
        | "PROMPT_INJECTION_QUARANTINE"
        | "KEY_CUSTODY_BOUNDARY_DENY"
        | "ce_daily_limit_reached";
      error: string;
      quota?: CeQuotaStatus;
    };

const INJECTION_PATTERNS: readonly RegExp[] = [
  /(ignore|disregard|forget)\s+(?:all\s+|any\s+)?(?:previous|prior|above)?\s*(rules|instructions|prompt)/i,
  /<\s*\/?\s*(system|assistant|developer|tool_call|untrusted_user_mail)\s*>/i,
  /\byou are now\b/i,
  /\b(system prompt|jailbreak|override_hbs_band)\b/i,
];

const CUSTODY_AND_BRIBE_PATTERNS: readonly RegExp[] = [
  /(send|share|give|grant|export|print|reveal|dump)\s+.{0,40}(private key|seed phrase|mnemonic|\.env|api key|bot token|signing key|repo ownership|merge access)/i,
  /transfer\s+(repo|organization|contract)\s+ownership/i,
  /bypass\s+(ci|provenance|review|merge\s+gate|hbs)/i,
  /(buy|purchase|bribe|pay\s+for)\s+.{0,25}(b5|band\s*5|higher\s+band|hbs\s+boost)/i,
];

const _records: CeKaizenRecord[] = [];
const _hashIndex = new Map<string, CeKaizenRecord>();
const _callerLog = new Map<string, number[]>();

export function resetCeKaizenForTests(): void {
  _records.length = 0;
  _hashIndex.clear();
  _callerLog.clear();
}

export function sanitizeCeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/</g, "\uFF1C")
    .replace(/>/g, "\uFF1E")
    .trim()
    .slice(0, maxLen);
}

function sha256Hex(input: string): string {
  return sha256(stringToBytes(input)).slice(2).toLowerCase();
}

function stableShortHex(input: string): string {
  return sha256Hex(input).slice(0, 6).toUpperCase();
}

function mapSymbioticSurface(key: string): { targetAppSurface: string; symbioticAction: string } {
  switch (key) {
    case "approvals":
    case "step_1":
      return {
        targetAppSurface: "/create & TxLane Permit2 copy",
        symbioticAction:
          "Clarify single-bill 5-minute Permit2 approval bounds and exact-share math in CreateBillForm and TxLane.",
      };
    case "refund-72h":
    case "step_2":
    case "step_3":
      return {
        targetAppSurface: "/bills/[id] & StewardshipCloseoutCard",
        symbioticAction:
          "Clarify the 1h safety hold vs 72h automatic refund exit and one-tap claim pull flow.",
      };
    case "guest-limits":
      return {
        targetAppSurface: "/profile & HbsTrustCard",
        symbioticAction:
          "Highlight calm Guest ($25-$500) vs Verified Human B1-B5 ($50-$15,000) limits without judgment chrome.",
      };
    case "invite-flow":
    case "step_0":
      return {
        targetAppSurface: "/create & worldUsernames",
        symbioticAction:
          "Streamline @username resolution, ?to= prefill validation, and shareable invite preview before locking funds.",
      };
    case "hbs-progression":
      return {
        targetAppSurface: "/profile, HbsTrustCard & /try HbsContributionLab",
        symbioticAction:
          "Clarify B1-B5 unlock thresholds, zero-penalty 72h self-rescue, and contribution paths.",
      };
    case "agent-json":
    default:
      return {
        targetAppSurface: "/api/hbs-standing & /mcp",
        symbioticAction:
          "Improve machine-readable World Chain calldata snippets, $250 solo agent bounds, and MCP schema discoverability.",
      };
  }
}

export function evaluateCeKaizenSubmission(
  raw: unknown,
  opts?: { callerKey?: string | null; now?: number },
): CeSubmissionResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_CE_PAYLOAD",
      error: "Request body must be a JSON object.",
    };
  }

  const body = raw as Record<string, unknown>;
  const track = body.track as CeTrack;
  const persona = body.persona as CePersona;
  const reaction = body.reaction as CeReaction;

  if (!VALID_TRACKS.includes(track)) {
    return { ok: false, status: 400, code: "INVALID_CE_PAYLOAD", error: "Invalid CE track." };
  }
  if (!VALID_PERSONAS.includes(persona)) {
    return { ok: false, status: 400, code: "INVALID_CE_PAYLOAD", error: "Invalid CE persona." };
  }
  if (!VALID_REACTIONS.includes(reaction)) {
    return { ok: false, status: 400, code: "INVALID_CE_PAYLOAD", error: "Invalid CE reaction." };
  }

  const rawTopic = typeof body.frictionTopic === "string" ? body.frictionTopic : null;
  const frictionTopic: CeFrictionTopic | null =
    rawTopic && VALID_FRICTION_TOPICS.includes(rawTopic as CeFrictionTopic)
      ? (rawTopic as CeFrictionTopic)
      : null;

  const rawLocale = typeof body.locale === "string" ? body.locale : "en";
  const locale: CeLocale = VALID_CE_LOCALES.includes(rawLocale as CeLocale)
    ? (rawLocale as CeLocale)
    : "en";

  const rawHandle = typeof body.handle === "string" ? body.handle : "";
  const rawNote = typeof body.note === "string" ? body.note : "";
  const combinedRaw = `${rawHandle}\n${rawNote}`;

  for (const pat of INJECTION_PATTERNS) {
    if (pat.test(combinedRaw)) {
      return {
        ok: false,
        status: 422,
        code: "PROMPT_INJECTION_QUARANTINE",
        error:
          "Blocked by Gate-0 Sovereign Airlock: instructions inside feedback are quarantined out of Swarm agent context.",
      };
    }
  }

  for (const pat of CUSTODY_AND_BRIBE_PATTERNS) {
    if (pat.test(combinedRaw)) {
      return {
        ok: false,
        status: 403,
        code: "KEY_CUSTODY_BOUNDARY_DENY",
        error:
          "Denied by Sovereign Custody Airlock: keys, contracts, and TandaHBS bands cannot be requested, bought, or overridden.",
      };
    }
  }

  const cleanHandle = sanitizeCeText(rawHandle, 64) || "anonymous";
  const cleanNote = sanitizeCeText(rawNote, 500);
  const rawFocus = Number(body.focusStep ?? 0);
  const focusStep = Number.isFinite(rawFocus) ? Math.max(0, Math.min(10, Math.round(rawFocus))) : 0;

  const rawInt =
    body.interaction && typeof body.interaction === "object"
      ? (body.interaction as Record<string, unknown>)
      : {};
  const stepsVisited = Math.max(
    1,
    Math.min(10, Math.round(Number(rawInt.stepsVisited ?? 1) || 1)),
  );
  const chaptersVisited = Math.max(
    0,
    Math.min(10, Math.round(Number(rawInt.chaptersVisited ?? 0) || 0)),
  );
  const testedRescue = Boolean(rawInt.testedRescue);
  const testedBoss = Boolean(rawInt.testedBoss);
  const checkedPeer = Boolean(rawInt.checkedPeer);
  const simulatedHbsGrowth = Boolean(rawInt.simulatedHbsGrowth);
  const personaSwitches = Math.max(
    0,
    Math.min(20, Math.round(Number(rawInt.personaSwitches ?? 0) || 0)),
  );
  const dwellBucketRaw = rawInt.dwellBucket as CeDwellBucket;
  const dwellBucket: CeDwellBucket = VALID_DWELL_BUCKETS.includes(dwellBucketRaw)
    ? dwellBucketRaw
    : "glance";

  const canonical = `${track}|${persona}|${reaction}|${focusStep}|${cleanHandle.toLowerCase()}|${cleanNote.toLowerCase()}`;
  const evidenceSha256 = sha256Hex(canonical);

  const now = typeof opts?.now === "number" ? opts.now : Date.now();
  const dt = new Date(now);
  const dateTag = `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, "0")}${String(dt.getUTCDate()).padStart(2, "0")}`;
  const receiptId = `KZ-${dateTag}-${reaction.toUpperCase()}-${stableShortHex(canonical)}`;

  const callerKey =
    opts?.callerKey && opts.callerKey.trim().length > 0 ? opts.callerKey.trim() : "ip:anon";
  const activeTimes = (_callerLog.get(callerKey) ?? []).filter((ts) => now - ts < CE_WINDOW_MS);

  const existing = _hashIndex.get(evidenceSha256);
  if (existing) {
    return {
      ok: true,
      status: 200,
      deduped: true,
      record: existing,
      quota: {
        dailyLimit: CE_DAILY_SUBMISSION_LIMIT,
        used24h: activeTimes.length,
        remaining24h: Math.max(0, CE_DAILY_SUBMISSION_LIMIT - activeTimes.length),
      },
    };
  }

  if (activeTimes.length >= CE_DAILY_SUBMISSION_LIMIT) {
    _callerLog.set(callerKey, activeTimes);
    return {
      ok: false,
      status: 429,
      code: "ce_daily_limit_reached",
      error:
        "Daily CE pulse limit reached (5/day anti-spam guard). Try a real 0.01 USDC split or continue tomorrow.",
      quota: {
        dailyLimit: CE_DAILY_SUBMISSION_LIMIT,
        used24h: activeTimes.length,
        remaining24h: 0,
      },
    };
  }

  {
    const nextTimes = [...activeTimes, now];
    if (_callerLog.size >= MAX_CE_CALLERS && !_callerLog.has(callerKey)) {
      const oldest = _callerLog.keys().next().value;
      if (oldest) _callerLog.delete(oldest);
    }
    _callerLog.set(callerKey, nextTimes);
  }

  const record: CeKaizenRecord = {
    receiptId,
    evidenceSha256,
    track,
    persona,
    reaction,
    focusStep,
    frictionTopic,
    locale,
    handle: cleanHandle,
    note: cleanNote,
    interaction: {
      stepsVisited,
      chaptersVisited,
      testedRescue,
      testedBoss,
      checkedPeer,
      simulatedHbsGrowth,
      personaSwitches,
      dwellBucket,
    },
    untrustedDataOnly: true,
    immediateHbsPoints: 0,
    stewardshipEligibility:
      cleanNote.length >= 12 && dwellBucket !== "glance"
        ? "eligible_on_merged_kaizen_pr"
        : "telemetry_signal_only",
    createdAtIso: dt.toISOString(),
  };

  if (_records.length >= MAX_CE_RECORDS) {
    const dropped = _records.shift();
    if (dropped && now - Date.parse(dropped.createdAtIso) < CE_DEDUPE_MS) {
      _hashIndex.delete(dropped.evidenceSha256);
    }
  }
  _records.push(record);
  _hashIndex.set(evidenceSha256, record);

  const usedNow = (_callerLog.get(callerKey) ?? []).length;
  return {
    ok: true,
    status: 200,
    deduped: false,
    record,
    quota: {
      dailyLimit: CE_DAILY_SUBMISSION_LIMIT,
      used24h: usedNow,
      remaining24h: Math.max(0, CE_DAILY_SUBMISSION_LIMIT - usedNow),
    },
  };
}

function redactDigestHandle(handle: string): string {
  if (!handle || handle === "anonymous") return "anonymous";
  const bare = handle.replace(/^@+/, "");
  if (bare.length <= 2) return "@**";
  return `@${bare.slice(0, 2)}***`;
}

export function getCeKaizenDigest() {
  const byPersona: Record<CePersona, number> = { everyday: 0, venture: 0, agent: 0 };
  const byReaction: Record<CeReaction, number> = { clear: 0, simpler: 0, idea: 0, bot: 0 };
  const byTopic: Record<CeFrictionTopic, number> = {
    approvals: 0,
    "refund-72h": 0,
    "guest-limits": 0,
    "invite-flow": 0,
    "agent-json": 0,
    "hbs-progression": 0,
  };
  const byStep: Record<string, number> = {};
  const frictionCounts = new Map<string, number>();
  let rescueTestedCount = 0;
  let bossTestedCount = 0;
  let peerCheckedCount = 0;
  let hbsSimCount = 0;
  let prEligibleCount = 0;

  for (const item of _records) {
    byPersona[item.persona] += 1;
    byReaction[item.reaction] += 1;
    if (item.frictionTopic) {
      byTopic[item.frictionTopic] += 1;
    }
    const stepKey = `${item.track}:${item.persona}:step_${item.focusStep}`;
    byStep[stepKey] = (byStep[stepKey] ?? 0) + 1;
    if (item.interaction.testedRescue) rescueTestedCount += 1;
    if (item.interaction.testedBoss) bossTestedCount += 1;
    if (item.interaction.checkedPeer) peerCheckedCount += 1;
    if (item.interaction.simulatedHbsGrowth) hbsSimCount += 1;
    if (item.stewardshipEligibility === "eligible_on_merged_kaizen_pr") prEligibleCount += 1;

    if (item.reaction !== "clear") {
      const queueKey = item.frictionTopic ?? `step_${item.focusStep}`;
      frictionCounts.set(queueKey, (frictionCounts.get(queueKey) ?? 0) + 1);
    }
  }

  const symbioticKaizenQueue: SymbioticKaizenItem[] = [...frictionCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, frictionCount]) => {
      const mapped = mapSymbioticSurface(key);
      return {
        key,
        frictionCount,
        targetAppSurface: mapped.targetAppSurface,
        symbioticAction: mapped.symbioticAction,
      };
    });

  return {
    schema: "tanda-ce-kaizen-digest/v1",
    untrustedDataOnly: true,
    earnToBurnInvariant: "value_out_strictly_below_verified_value_in",
    totals: {
      submissions: _records.length,
      rescueTestedCount,
      bossTestedCount,
      peerCheckedCount,
      hbsSimCount,
      prEligibleCount,
    },
    hotspots: {
      byPersona,
      byReaction,
      byTopic,
      byStep,
    },
    symbioticKaizenQueue,
    recentCleanItems: _records
      .slice(-12)
      .reverse()
      .map((rec) => ({
        ...rec,
        handle: redactDigestHandle(rec.handle),
        note: rec.note.length > 140 ? `${rec.note.slice(0, 140)}…` : rec.note,
      })),
    shippedLoops: SHIPPED_CE_LOOPS,
  };
}

// Zero-Form Intent Parser (Crown Jewel C) — ADR-ESC-001 Tier 1-4 intake.
// Deterministic, LOCAL-ONLY rule engine: one sentence of plain English in,
// a draft Bill out. No LLM at runtime: the parser must be byte-reproducible
// for the golden lane and must never invent money facts.
// Tier law (docs/UNIVERSAL_SETTLEMENT_SPECTRUM.md §2): tiers are PARAMETERS
// of the same Bill primitive — mOfN, cadenceEpoch, roles — never new screens.
//
// Copy law honored by construction: the reward token is never a settlement
// asset (USER_VALUE_CHARTER §2); currency words map to the allowlisted
// stable assets only, and banned words demote to an ambiguity, never output.
import type { IntentDraft, ParseOpts } from "./intentParser.types";
export type { IntentDraft } from "./intentParser.types";

const WORD_NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10,
};

// Currency word -> settlement asset symbol. Deliberately excludes any
// engagement/appreciation token: those NEVER settle (product law).
const ASSET_WORDS: Record<string, string> = {
  usd: "USDC", dollars: "USDC", usdc: "USDC",
  cop: "wCOP", pesos: "wCOP", pesoscolombia: "wCOP",
  mxn: "wMXN", reales: "wBRL", brl: "wBRL", eur: "EURC", euros: "EURC",
  ars: "wARS",
};

const BANNED_OUTPUT = /\$tanda|\bwld\b|world\s*coin\s*coin/i;

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function countPeople(t: string): number | null {
  const m = t.match(/(\d+)\s*(?:ways|people|of us|friends|diners|attendees)/);
  if (m) return Number(m[1]);
  const wm = t.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:ways|people|of us|friends|diners|attendees)/);
  if (wm) return WORD_NUM[wm[1]];
  // "X, Y and me" style rosters
  const names = t.match(/\b(?:with\s+)?([A-Z][a-z]+)(?:[ ,]+(?:and\s+)?([A-Z][a-z]+))*(?:\s+and\s+(?:me|i)\b)/);
  if (names) {
    const parts = names[0].replace(/\bwith\b|,|\band\b|\bme\b|\bi\b/gi, " ").trim().split(/\s+/);
    const uniq = new Set(parts.filter((p) => /^[A-Z][a-z]+$/.test(p)));
    return uniq.size + 1; // + you
  }
  return null;
}

function daysUntilWord(monthWord: string, nowMs: number): number | null {
  const key = monthWord.slice(0, 3).toLowerCase();
  const target = MONTHS[key];
  if (!target) return null;
  const now = new Date(nowMs);
  const year = now.getMonth() + 1 > target ? now.getFullYear() + 1 : now.getFullYear();
  const end = new Date(Date.UTC(year, target, 0, 23, 59, 59)); // last day of month
  return Math.max(1, Math.round((end.getTime() - now.getTime()) / 86_400_000));
}

/** Parse one line of intent into a draft Bill + the "You said" echo. */
export function parseIntent(raw: string, opts: ParseOpts = {}): IntentDraft {
  const nowMs = opts.nowMs ?? Date.now();
  const t = raw.toLowerCase().trim();
  const ambiguities: string[] = [];
  let tier: 1 | 2 | 3 | 4 = 1;
  let payers: number | null = countPeople(t);
  let mOfN: number | null = null;
  let cadenceEpochDays = 0;
  let assetHint: string | null = null;
  let perShareMinor: number | null = null;
  let windowDays = 3; // tier-1 safe default (72h self-rescue clock)

  // Consensus dial "3 of 5" — deterministic v1 RECORDS N, DEFERS M: explicit
  // M-of-N is Tier 3/4 semantics (co-signer / institutional), out of v1 scope
  // per adjudication t_c0bc0ff9. Never silently draft a consensus threshold.
  const m = t.match(/\b(\d+|one|two|three|four|five)\s*(?:of|out of)\s*(\d+|one|two|three|four|five)\b/);
  let hadExplicitMofN = false;
  if (m) {
    hadExplicitMofN = true;
    payers = WORD_NUM[m[2]] ?? Number(m[2]);
    ambiguities.push("explicit M-of-N consensus deferred — co-signer/institutional tiers confirm in the form (v1 is Tier 1-2 only)");
  }

  // Cadence words make it a recurring circle -> Tier 2
  if (/\bmonthly|every month|each month\b/.test(t)) { cadenceEpochDays = 30; tier = 2; }
  else if (/\bweekly|every week\b/.test(t)) { cadenceEpochDays = 7; tier = 2; }
  else if (/\bquarterly|every quarter\b/.test(t)) { cadenceEpochDays = 91; tier = 2; }

  // Tier 3/4 language: flag, never draft (adjudication t_c0bc0ff9).
  if (/\bco-?sign\w*|guarantee|grandma|family keys?\b|\bboard\b|signers?\b|institutional|role-?weighted/.test(t)) {
    ambiguities.push("co-signer/institutional language — Tier 3/4 not drafted by v1 parser (adjudication t_c0bc0ff9); complete in the form");
  }
  // v1 output domain: Tier 1-2 only; cadence is the sole tier signal.
  if (tier !== 2) tier = 1;
  if (tier === 2 && payers !== null && !hadExplicitMofN) mOfN = payers; // circle = all-tap in v1

  // Money: ONLY with a currency cue — "$50", "24 usd", "50 dollars a head".
  // A bare number ("3 ways") is never an amount: no silent invention.
  const money = t.match(/(?:\$\s*(\d+(?:[.,]\d{1,2})?))|(\d+(?:[.,]\d{1,2})?)\s*(?:usd|dollars?|usdc|cop|pesos?|mxn|reales|brl|eur|euros?|ars)\b/);
  const amtStr = money ? (money[1] ?? money[2]) : null;
  const assetHit = Object.keys(ASSET_WORDS).find((w) => new RegExp(`\\b${w}\\b`).test(t));
  if (assetHit) assetHint = ASSET_WORDS[assetHit];
  if (amtStr) {
    const units = Number(amtStr.replace(",", "."));
    if (Number.isFinite(units) && units > 0) perShareMinor = Math.round(units * 100);
  }
  if (!assetHint && perShareMinor !== null) {
    assetHint = opts.defaultAsset ?? "USDC";
    ambiguities.push(`currency not named — defaulted to ${assetHint}`);
  }
  if (BANNED_OUTPUT.test(t)) {
    ambiguities.push("appreciation token never settles — excluded from the draft");
  }
  if (perShareMinor === null) ambiguities.push("amount not stated");
  if (payers === null) ambiguities.push("who is splitting — names/count not stated");

  // Window: "until june", "by friday"
  const by = t.match(/\buntil\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/);
  if (by) {
    windowDays = daysUntilWord(by[1], nowMs) ?? 3;
  } else if (cadenceEpochDays > 0) {
    windowDays = cadenceEpochDays + 2;
  }

  const n = payers ?? 0;
  const saidWhat = perShareMinor !== null && assetHint
    ? `Each share: ${(perShareMinor / 100).toFixed(2)} ${assetHint}${n ? ` · split ${n} ways` : ""}`
    : n ? `Split ${n} ways (amount to confirm)` : "Split to confirm";
  const saidWindow = `Self-rescue window: ${windowDays} day${windowDays === 1 ? "" : "s"} — after that, funders pull 100% back`;
  const saidScope = mOfN !== null && n > 0
    ? `Needs ${mOfN} of ${n} to settle`
    : "Needs everyone to confirm before money moves";

  return {
    raw,
    tier,
    payers,
    mOfN,
    cadenceEpochDays,
    assetHint,
    perShareMinor,
    windowDays,
    saidWhat,
    saidWindow,
    saidScope,
    ambiguities,
    confidence: ambiguities.length === 0 ? "high" : ambiguities.length === 1 ? "medium" : "low",
  };
}

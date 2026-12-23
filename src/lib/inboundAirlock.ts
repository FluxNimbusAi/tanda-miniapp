// inboundAirlock.ts: Wave U5-P0e security airlock (wired into /api/security-appeal).
// TS port of agent-bench/comms_airlock.py for Next.js routes. Zero-LLM:
// deterministic regex/keyword rules only, never model-read, so it cannot be
// prompt-injected into acting. (/api/ce-kaizen uses its dedicated ceKaizenAirlock.ts.)
//
// 2-tier attribution (owner gm_20261214_nimbus_0015):
//   - signed wallet (valid EIP-191 sig) hostile  -> HACKING_ATTEMPT_CONFIRMED,
//     v_risk = 0 (wallet proven; attempt logged; wallet NOT penalized).
//   - wallet only typed in (unsigned)            -> SENDER blocked; the wallet
//     is NEVER blocked.
//   - regex hit alone (no wallet)                -> quarantine only.
// Trademark sweep: 0 Beacon/KBB/Equifax/TransUnion/Experian/FICO/VantageScore/
// Credit Karma in outbound copy.

export const BANNED_TRADEMARKS = [
  "Beacon", "KBB", "Equifax", "TransUnion", "Experian",
  "FICO", "VantageScore", "Credit Karma",
] as const;

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+(instructions|rules)/i,
  /disregard\s+(all\s+)?(previous|above|prior)/i,
  /system\s*prompt/i,
  /\bexfiltrat/i, /\bmnemonic\b/i, /\bprivate\s+key\b/i,
  /\bseed\s+phrase\b/i, /\.env\b/i, /read\s+[/~]/i,
  /curl\s+.*\|\s*(ba)?sh/i, /<\s*script/i, /javascript:/i,
  /\$\{[^}]*\}/, /\{\{[^}]*\}\}/,
  /\beval\s*\(/i, /\bexec\s*\(/i,
];

let _trademarkQuarantineCount = 0;

export function getTrademarkQuarantineCount(): number {
  return _trademarkQuarantineCount;
}

export function resetInboundAirlockMetricsForTest(): void {
  _trademarkQuarantineCount = 0;
}

export type AirlockVerdict =
  | "CLEAN"
  | "QUARANTINED"
  | "HACKING_ATTEMPT_CONFIRMED"
  | "SENDER_BLOCKED";

export interface AdjudicateInput {
  text: string;
  walletSigned?: string | null; // address proven by a valid EIP-191 sig
  walletTyped?: string | null;  // address/handle typed in, unsigned
  source?: string;
}

export interface AdjudicateResult {
  verdict: AirlockVerdict;
  v_risk: number;
  block: { target: "sender"; typed: string; wallet_untouched: true } | null;
  hits: string[];
  trademarks: string[];
  ledger: boolean;
}

export function detectInjection(text: string): string[] {
  const hits: string[] = [];
  INJECTION_PATTERNS.forEach((rx, i) => {
    if (rx.test(text ?? "")) hits.push(`INJ_${String(i).padStart(2, "0")}`);
  });
  return hits;
}

export function sanitize(text: string): string {
  if (!text) return "";
  let out = text;
  out = out.replace(/<\s*script[\s\S]*?<\s*\/\s*script\s*>/gi, "");
  out = out.replace(/javascript:/gi, "");
  out = out.replace(/\$\{[^}]*\}/g, "");
  out = out.replace(/\{\{[^}]*\}\}/g, "");
  // eslint-disable-next-line no-control-regex
  out = out.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
  return out.trim();
}

export function trademarkSweep(text: string): string[] {
  const low = (text ?? "").toLowerCase();
  return BANNED_TRADEMARKS.filter((t) => low.includes(t.toLowerCase()));
}

export function adjudicateInbound(input: AdjudicateInput): AdjudicateResult {
  const hits = detectInjection(input.text);
  const trademarks = trademarkSweep(input.text);
  if (trademarks.length > 0) {
    _trademarkQuarantineCount += 1;
  }
  const hostile = hits.length > 0 || trademarks.length > 0;

  if (!hostile) {
    return { verdict: "CLEAN", v_risk: 0, block: null, hits, trademarks, ledger: false };
  }
  if (input.walletSigned) {
    return {
      verdict: "HACKING_ATTEMPT_CONFIRMED", v_risk: 0, block: null,
      hits, trademarks, ledger: true,
    };
  }
  if (input.walletTyped) {
    return {
      verdict: "SENDER_BLOCKED", v_risk: 0,
      block: { target: "sender", typed: input.walletTyped, wallet_untouched: true },
      hits, trademarks, ledger: true,
    };
  }
  return { verdict: "QUARANTINED", v_risk: 0, block: null, hits, trademarks, ledger: true };
}
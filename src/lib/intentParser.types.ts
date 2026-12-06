// Types for the Zero-Form Intent Parser (kept in a sidecar so the node:test
// golden lane can strip types without enums/parameter properties).
export type IntentDraft = {
  raw: string;
  /** ADR-ESC-001 tier: 1 safe handshake · 2 recurring circle · 3 co-signer · 4 institutional */
  tier: 1 | 2 | 3 | 4;
  payers: number | null;          // N
  mOfN: number | null;            // M (the only settle-time dial)
  cadenceEpochDays: number;       // 0 = one-shot
  assetHint: string | null;       // settlement symbol; NEVER a rewards token
  perShareMinor: number | null;   // exact-amount capture, integer minor units
  windowDays: number;             // self-rescue clock
  saidWhat: string;               // "You said → We did" echo lines
  saidWindow: string;
  saidScope: string;
  ambiguities: string[];          // every guess must be surfaced as a chip
  confidence: "high" | "medium" | "low";
};

export type ParseOpts = {
  nowMs?: number;
  defaultAsset?: string;
};

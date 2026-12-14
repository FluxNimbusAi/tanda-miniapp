/**
 * Invisible-Chain Sanitizer & Cognitive/Web3 Leak Auditor (`Part 4.1` & `§4.4 Step 2`).
 *
 * Ensures unhandled wallet/relayer exceptions and standard user surfaces never
 * expose raw RPC endpoint URLs (or embedded API keys), raw `0x...` hexadecimal
 * calldata/hashes/addresses, or raw EVM jargon (`Gwei`, `Nonce`, `Seed Phrase`,
 * `RPC`, `Smart Contract`, `Revert`, `UserOperation`, `Bundler`).
 */

import { classifyTxError, narrateTxError } from "@/lib/txErrorNarrator";

const URL_LEAK_RE = /\b(?:https?|wss?):\/\/\S+/gi;
const RAW_HEX_BLOB_RE = /\b0x[0-9a-fA-F]{6,}\b/g;

const BANNED_UI_CHAIN_JARGON_PATTERNS: ReadonlyArray<{
  readonly id: string;
  readonly pattern: RegExp;
}> = [
  { id: "raw_url", pattern: /\b(?:https?|wss?):\/\/\S+/i },
  { id: "raw_hex", pattern: /\b0x[0-9a-fA-F]{6,}\b/ },
  { id: "gwei", pattern: /\bgwei\b/i },
  { id: "nonce", pattern: /\bnonce\b/i },
  { id: "seed_phrase", pattern: /\bseed\s+phrase\b|\bmnemonic\b/i },
  { id: "rpc", pattern: /\bjson-?rpc\b|\brpc\b|\beth_(?:call|sendRawTransaction|estimateGas|getLogs)\b/i },
  { id: "smart_contract", pattern: /\bsmart\s+contract\b/i },
  { id: "revert", pattern: /\bexecution\s+reverted\b|\brevert(?:ed)?\b/i },
  { id: "gas_jargon", pattern: /\bmax\s+fee\s+per\s+gas\b|\bintrinsic\s+gas\b|\bgas\s+limit\b|\bout\s+of\s+gas\b/i },
  { id: "userop_bundler", pattern: /\buseroperation\b|\bbundler\b|\bpaymaster\b/i },
];

/**
 * Scrubs raw RPC URLs (and query/path API keys), hexadecimal blobs, and raw EVM
 * internals from unknown wallet/provider error strings while keeping human-safe
 * diagnostic tokens (such as `'panic 42'`) readable.
 */
export function sanitizeInvisibleChainLeak(raw: string): string {
  if (!raw || raw.trim().length === 0) {
    return "please refresh the bill and try again — nothing was sent";
  }

  const cleaned = raw
    .replace(URL_LEAK_RE, "")
    .replace(RAW_HEX_BLOB_RE, "")
    .replace(/\bexecution\s+reverted\s*:?/gi, "")
    .replace(/\bcall\s+revert\s+exception\b/gi, "")
    .replace(/\brevert(?:ed)?\s*(?:with\s+reason\s+string)?\s*:?/gi, "")
    .replace(/\b(?:json-?rpc|rpc)\s*(?:error|endpoint|request|provider)?\s*:?/gi, "")
    .replace(/\beth_(?:call|sendRawTransaction|sendTransaction|estimateGas|getLogs|chainId)\b/gi, "")
    .replace(/\b(?:max\s+fee\s+per\s+gas|priority\s+fee|intrinsic\s+gas|gas\s+limit|out\s+of\s+gas|gas\s+price)\b/gi, "network fee check")
    .replace(/\bgwei\b/gi, "")
    .replace(/\bnonce\s+(?:too\s+low|too\s+high|expired|mismatch)\b/gi, "duplicate step order")
    .replace(/\bnonce\b/gi, "step order")
    .replace(/\b(?:seed\s+phrase|mnemonic)\b/gi, "account recovery credential")
    .replace(/\bsmart\s+contract\b/gi, "escrow rules")
    .replace(/\b(?:useroperation|bundler|paymaster)\b/gi, "payment relayer")
    .replace(/\bchain\s*id\s*:?\s*\d+\b/gi, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s:;,\-–—.|/]+|[\s:;,\-–—.|/]+$/g, "")
    .trim();

  if (cleaned.length === 0 || !/[a-zA-Z0-9]{2,}/.test(cleaned)) {
    return "please refresh the bill and try again — nothing was sent";
  }

  return cleaned.slice(0, 140);
}

/**
 * Invisible-Chain wrapper around `narrateTxError` that delegates known error
 * categories untouched while sanitizing unhandled `'unknown'` error payloads
 * against RPC URL / API key / raw `0x` hex / EVM jargon leaks.
 */
export function narrateCsoSafeTxError(raw: string | undefined | null): string {
  const s = typeof raw === "string" ? raw : "";
  if (classifyTxError(s) === "unknown") {
    return `The network rejected the transaction: ${sanitizeInvisibleChainLeak(s)}`;
  }
  return narrateTxError(raw);
}

/**
 * Audits a user-visible standard-mode string for Invisible-Chain Rule violations.
 * Returns matched violation IDs (`[]` = clean).
 */
export function scanInvisibleChainViolations(uiText: string): string[] {
  const hits: string[] = [];
  for (const rule of BANNED_UI_CHAIN_JARGON_PATTERNS) {
    if (rule.pattern.test(uiText)) {
      hits.push(rule.id);
    }
  }
  return hits;
}

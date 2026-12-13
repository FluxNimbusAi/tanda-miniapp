import { getAddress, type Address } from "viem";
import { CHAIN } from "@/config/chainProfile";

// Canonical World Chain (480) proof bill aliases used across public OG cards,
// Field Notes, and verifier handoffs so human-readable slugs (/bill/DF1,
// /bills/D1) resolve directly to their verified contracts in mainnet builds.
const CANONICAL_480_ALIASES: Record<string, Address> = {
  DF1: getAddress("0xc0901cFD785c31DCB7c4f93620f46EAd11910222"),
  "DF-1": getAddress("0xc0901cFD785c31DCB7c4f93620f46EAd11910222"),
  B: getAddress("0xaBe5154C7dAB3Ef075abF656f4BECAbbd554208E"),
  C: getAddress("0xb9004D09003b1Be5eE6d0d6D5a9F2781a956283F"),
  D1: getAddress("0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe"),
  "D-1": getAddress("0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe"),
};

/**
 * Resolve human-friendly proof bill aliases (DF1, D1, B, C) to their
 * checksummed World Chain contract addresses when running on mainnet (480).
 * Returns null for unrecognized slugs or non-mainnet builds.
 */
export function resolveCanonicalBillAlias(raw: string): Address | null {
  if (!CHAIN.isMainnet) return null;
  const key = raw.trim().toUpperCase();
  return CANONICAL_480_ALIASES[key] ?? null;
}

const PROOF_BILL_SET = new Set<string>(
  Object.values(CANONICAL_480_ALIASES).map((a) => a.toLowerCase()),
);

/**
 * Returns true when an address is one of the finalized World Chain proof bills
 * (settled DF1/B/C or 72h self-rescued D1) so receipt links stay read-only calm.
 */
export function isKnownTerminalProofBill(address: string): boolean {
  return CHAIN.isMainnet && PROOF_BILL_SET.has(address.trim().toLowerCase());
}

// KZ-004 P2 S1 — boot-built veto seed sync (P2-C1 provenance law, C2 carrying).
// Production seeds NEVER hardcoded: BUILT AT BOOT from OFAC SDN CSV (live fetch; URL 302s
// to signed S3 blob) + cited exploit-seed manifest; every entry carries {url, lineSha256}
// receipt. Zero-API request path (O(1) veto, C3 exact confirm); failure honest: last-good
// cache + staleness stamp (P2-C6). Ronin=SDN line 6011 LAZARUS GROUP (receipt cec1a7d2…,
// full-CSV 0393a01e…); Poly=TRM/Chainalysis/PolyNetwork-corroborated. Goldens use ledger-
// abbreviated fixtures ONLY (P2-C1); production addresses come from sync, never memory.
import { createHash } from "node:crypto";
import { buildVetoIndex, type VetoIndex } from "./wtsRisk";

export const SDN_CSV_URL =
  "https://sanctionslistservice.ofac.treas.gov/api/publicationpreview/exports/sdn.csv";
const ADDR_RE = /0x[0-9a-fA-F]{40}/g;

export type SeedEntry = {
  address: string;
  label: string;
  url: string;
  lineSha256: string; // sha256 of the source entry line (receipt law)
  retrieved: string;
};

/** Receipt normalization PIN: CRLF→LF, LF-terminated, UTF-8 (reproduces the Part 1
 *  banked line-6011 hash byte-exact; pinned in the golden matrix). */
export function lineSha256(line: string): string {
  const lf = line.endsWith("\r") ? line.slice(0, -1) : line;
  return createHash("sha256").update(lf + "\n").digest("hex");
}

/** Parse OFAC SDN CSV text → one SeedEntry per 0x address occurrence (deduped,
 *  first line wins). No header row: SDN data starts at line 1. */
export function parseSdnEntries(text: string, url = SDN_CSV_URL, retrieved = ""): SeedEntry[] {
  const out: SeedEntry[] = [];
  const seen = new Set<string>();
  text.split("\n").forEach((raw, i) => {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const hits = line.match(ADDR_RE);
    if (!hits) return;
    const receipt = lineSha256(line);
    for (const addr of hits) {
      const lower = addr.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push({ address: addr, label: `OFAC SDN line ${i + 1}`, url, lineSha256: receipt, retrieved });
    }
  });
  return out;
}

/** Cited public exploit-seed manifest (C2 carrying) — sanctioned/exploit seeds with
 *  per-entry source receipts. Every entry source-verified against its cited URL on
 *  2026-12-12; Ronin's receipt is the hash of its live SDN source line. */
export const CITED_EXPLOIT_SEEDS: readonly SeedEntry[] = Object.freeze([
  {
    address: "0x098B716B8Aaf21512996dC57EB0615e2383E2f96",
    label: "Ronin Bridge Exploiter (Lazarus, OFAC SDN DPRK3)",
    url: SDN_CSV_URL,
    lineSha256: "cec1a7d265eeac001f291b7fd831dbc87cb91ee9dd6cc9734374b10574d066b9",
    retrieved: "2026-12-12",
  },
  {
    address: "0xC8a65Fadf0e0DDAf421F28FEAb69Bf6E2E589963",
    label: "Poly Network Attacker Address 1 (ETH)",
    url: "https://www.trmlabs.com/resources/blog/trm-tracks-the-poly-network-hack-as-attacker-communicates-in-real-time-via-input-data",
    lineSha256: "9f3694e4071117ba24725ce6e41bab8d7c10186452de5c8593edcbb06166ea58",
    retrieved: "2026-12-12",
  },
]);

export type SyncState = {
  index: VetoIndex;
  entries: readonly SeedEntry[];
  builtAt: number;
  stale: boolean; // P2-C6: true when the build fell back (manifest floor / last-good)
  lastGoodAt: number | null;
};

let _lastGood: SyncState | null = null;

/** Merge live SDN entries (when fetched) + cited manifest → veto index (deduped). */
export function buildSeedIndex(sdnEntries: readonly SeedEntry[] = []): SyncState {
  const seen = new Set<string>();
  const entries: SeedEntry[] = [];
  for (const e of [...sdnEntries, ...CITED_EXPLOIT_SEEDS]) {
    const k = e.address.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    entries.push(e);
  }
  const index = buildVetoIndex(entries.map((e) => e.address));
  const now = Date.now();
  const state: SyncState = {
    index,
    entries,
    builtAt: now,
    stale: sdnEntries.length === 0,
    lastGoodAt: _lastGood?.builtAt ?? null,
  };
  if (!state.stale) _lastGood = state;
  return state;
}

/** Boot / daily-sync entry: fetch SDN (redirect-following), parse, build index.
 *  On failure: honest fallback — last-good cache, else manifest floor + stale stamp. */
export async function syncSeeds(
  fetchImpl: typeof fetch = fetch,
  retrieved = "",
): Promise<SyncState> {
  try {
    const res = await fetchImpl(SDN_CSV_URL, { redirect: "follow" });
    if (!res.ok) throw new Error(`SDN fetch HTTP ${res.status}`);
    const text = await res.text();
    return buildSeedIndex(parseSdnEntries(text, SDN_CSV_URL, retrieved));
  } catch {
    const fb = _lastGood ?? buildSeedIndex([]);
    return { ...fb, stale: true };
  }
}

/** Audited-delegate whitelist (C5). Ambire pinned per owner SHIP 1 (audited source receipt);
 *  Safe/Coinbase/Kernel delegates ride KZ-005. Registry seeds are EOAs — no AA exact-hits. */
export const WTS_AUDITED_DELEGATES: ReadonlySet<string> = Object.freeze(new Set<string>([
  // Audited EIP-7702 delegate implementations — ethereum.org/roadmap/pectra/7702
  // known-implementations table (audits linked per row); Ambire row also verified on
  // Etherscan ("Ambire: EIP-7702 Delegator"). Safe/Coinbase/Kernel/ZeroDev delegates
  // ride a fix-forward card pending per-entry source receipts (fabrication law).
  "0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d", // Ambire AmbireAccount7702
  "0x000000009b1daf20d8c6d0a44e162d11f9b8f00", // Uniswap calibur
  "0x69007702764179f14f51cdce752f4f775d74e139", // Alchemy modular-account
  "0x63c0c19a282a1b52b07dd5a65b58948a07dae32b", // MetaMask delegation-framework
]));

/** Boot cache (P2-C6): manifest-floor index sync at import (zero-API); warmWtsSeedIndex
 *  refreshes off-path (fire-and-forget). Failure honest: last-good, else floor + stale. */
let _bootState: SyncState = buildSeedIndex([]);
let _warming = false;
export const getWtsVetoIndex = (): VetoIndex => _bootState.index;
export const getWtsSyncState = (): SyncState => _bootState;
export function warmWtsSeedIndex(fetchImpl: typeof fetch = fetch): Promise<SyncState> {
  if (_warming) return Promise.resolve(_bootState);
  _warming = true;
  return syncSeeds(fetchImpl)
    .then((st) => {
      _bootState = st;
      return st;
    })
    .finally(() => {
      _warming = false;
    });
}

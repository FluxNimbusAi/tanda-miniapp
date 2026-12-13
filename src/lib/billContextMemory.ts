// Smart bill draft context & contact-specific prefill memory (client-side, fail-soft).
// Stores planned amounts/notes locally across the Step 1 -> Step 2 gap and derives
// counterparty prefills from World Chain /api/bills-for history so transactions
// auto-populate relevant amounts instead of falling back to hardcoded $25 defaults.
import { getAddress, isAddress } from "viem";
import { AMOUNT_RE } from "@/lib/inviteLink";
import { splitEvenly } from "@/lib/splitMath";
import {
  DEFAULT_DECIMALS,
  billDecimals,
  billTokenLabel,
  fixedAmount,
  tokenValue,
  trimmedAmount,
} from "@/lib/tokenFormat";

export const BILL_CTX_KEY = "tanda.bill-context.v1";
export const CONTACT_MEM_KEY = "tanda.contact-memory.v1";
const MAX_BILL_CONTEXTS = 50;
const MAX_LOCAL_CONTACTS = 30;

export type BillContextEntry = {
  billId: string;
  plannedAmount: string;
  tokenSym: "USDC" | "WLD";
  note?: string;
  seats: string[];
  handles?: Record<string, string>;
  updatedAt: number;
};

export type LocalContactEntry = {
  address: string;
  username?: string;
  lastAmount?: string;
  tokenSym?: "USDC" | "WLD";
  lastNote?: string;
  updatedAt: number;
  splitCount: number;
};

export type ContactPrefillProfile = {
  address: string;
  username?: string;
  displayLabel: string;
  lastAmount: string | null;
  halfAmount: string | null;
  recentAmounts: string[];
  settledCount: number;
  totalCount: number;
  lastNote?: string;
  lastBillId?: string;
  lastStatus?: string;
  tokenSym: "USDC" | "WLD";
};

export type SmartFundChip = {
  amount: string;
  label: string;
};

export type SmartFundSuggestions = {
  autoFillAmount: string | null;
  autoFillSource: string | null;
  placeholder: string;
  chips: SmartFundChip[];
};

const WLD_RE = /^\d{1,12}(\.\d{1,18})?$/;

export function isValidDraftDecimal(raw: string, tokenSym: "USDC" | "WLD" = "USDC"): boolean {
  const s = raw.trim();
  const re = tokenSym === "WLD" ? WLD_RE : AMOUNT_RE;
  if (!re.test(s)) return false;
  const n = Number(s);
  return Number.isFinite(n) && n > 0;
}

export function normalizeDisplayDecimal(raw: string): string {
  const s = raw.trim();
  if (!s.includes(".")) return s;
  const trimmed = s.replace(/0+$/, "").replace(/\.$/, "");
  if (!trimmed.includes(".")) return trimmed;
  const [i, f] = trimmed.split(".");
  return f.length === 1 ? `${i}.${f}0` : `${i}.${f}`;
}

function shortAddr(addr: string): string {
  const c = isAddress(addr) ? getAddress(addr) : addr;
  return c.length > 12 ? `${c.slice(0, 6)}…${c.slice(-4)}` : c;
}

function readJsonStorage<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or quota full: fail-soft */
  }
}

export function saveBillContext(entry: {
  billId: string;
  plannedAmount: string;
  tokenSym: "USDC" | "WLD";
  note?: string;
  seats: string[];
  handles?: Record<string, string>;
}): void {
  if (!entry.billId || !isAddress(entry.billId)) return;
  const amt = entry.plannedAmount.trim();
  if (!isValidDraftDecimal(amt, entry.tokenSym)) return;

  const billKey = entry.billId.toLowerCase();
  const now = Date.now();
  const normAmt = normalizeDisplayDecimal(amt);
  const seats = entry.seats
    .filter((s) => isAddress(s))
    .map((s) => s.toLowerCase());
  const handles: Record<string, string> = {};
  if (entry.handles) {
    for (const [k, v] of Object.entries(entry.handles)) {
      if (isAddress(k) && typeof v === "string" && v.trim()) {
        handles[k.toLowerCase()] = v.trim().replace(/^@+/, "");
      }
    }
  }

  const all = readJsonStorage<Record<string, BillContextEntry>>(BILL_CTX_KEY) ?? {};
  all[billKey] = {
    billId: billKey,
    plannedAmount: normAmt,
    tokenSym: entry.tokenSym,
    note: entry.note?.trim() || undefined,
    seats,
    handles: Object.keys(handles).length > 0 ? handles : undefined,
    updatedAt: now,
  };

  // Prune oldest beyond MAX_BILL_CONTEXTS
  const sortedKeys = Object.keys(all).sort(
    (a, b) => Number(all[b]?.updatedAt ?? 0) - Number(all[a]?.updatedAt ?? 0),
  );
  const trimmedMap: Record<string, BillContextEntry> = {};
  for (const k of sortedKeys.slice(0, MAX_BILL_CONTEXTS)) {
    trimmedMap[k] = all[k];
  }
  writeJsonStorage(BILL_CTX_KEY, trimmedMap);

  for (const addr of seats) {
    saveContactInteraction({
      address: addr,
      username: handles[addr],
      amount: normAmt,
      tokenSym: entry.tokenSym,
      note: entry.note,
    });
  }
}

export function readBillContext(billId: string): BillContextEntry | null {
  if (!billId) return null;
  const key = billId.toLowerCase();
  const all = readJsonStorage<Record<string, BillContextEntry>>(BILL_CTX_KEY);
  const hit = all?.[key];
  if (!hit || typeof hit.plannedAmount !== "string") return null;
  if (!isValidDraftDecimal(hit.plannedAmount, hit.tokenSym ?? "USDC")) return null;
  return hit;
}

export function saveContactInteraction(entry: {
  address: string;
  username?: string;
  amount?: string;
  tokenSym?: "USDC" | "WLD";
  note?: string;
}): void {
  if (!entry.address || !isAddress(entry.address)) return;
  const addr = entry.address.toLowerCase();
  const all = readJsonStorage<Record<string, LocalContactEntry>>(CONTACT_MEM_KEY) ?? {};
  const prev = all[addr];
  const validAmt =
    entry.amount && isValidDraftDecimal(entry.amount, entry.tokenSym ?? "USDC")
      ? normalizeDisplayDecimal(entry.amount)
      : prev?.lastAmount;
  const cleanUser = entry.username?.trim().replace(/^@+/, "") || prev?.username;
  all[addr] = {
    address: addr,
    username: cleanUser,
    lastAmount: validAmt,
    tokenSym: entry.tokenSym ?? prev?.tokenSym ?? "USDC",
    lastNote: entry.note?.trim() || prev?.lastNote,
    updatedAt: Date.now(),
    splitCount: (prev?.splitCount ?? 0) + 1,
  };

  const keys = Object.keys(all).sort(
    (a, b) => Number(all[b]?.updatedAt ?? 0) - Number(all[a]?.updatedAt ?? 0),
  );
  const pruned: Record<string, LocalContactEntry> = {};
  for (const k of keys.slice(0, MAX_LOCAL_CONTACTS)) {
    pruned[k] = all[k];
  }
  writeJsonStorage(CONTACT_MEM_KEY, pruned);
}

export function readLocalContacts(excludeWallet?: string | null): LocalContactEntry[] {
  const excl = excludeWallet ? excludeWallet.toLowerCase() : null;
  const all = readJsonStorage<Record<string, LocalContactEntry>>(CONTACT_MEM_KEY);
  if (!all || typeof all !== "object") return [];
  return Object.values(all)
    .filter((c) => c && isAddress(c.address) && c.address.toLowerCase() !== excl)
    .sort((a, b) => Number(b.updatedAt ?? 0) - Number(a.updatedAt ?? 0));
}

function unitsToCleanDecimal(units: unknown, dec: number): string | null {
  const num = tokenValue(units, dec);
  if (num === null || num <= 0) return null;
  const trimmed = trimmedAmount(units, dec, "");
  if (!trimmed) return null;
  return normalizeDisplayDecimal(trimmed);
}

function isTerminalSettled(status?: string): boolean {
  const s = (status ?? "").toLowerCase();
  return (
    s.includes("execut") ||
    s.includes("settl") ||
    s.includes("paid") ||
    s.includes("claim")
  );
}

export function deriveContactProfiles(opts: {
  bills: Array<{
    bill_id?: string;
    status?: string;
    amount_units?: string | number | null;
    counterparty?: string;
    counterparty_name?: string;
    token?: string | null;
    decimals?: number | null;
  }>;
  localContacts?: LocalContactEntry[];
  handles?: Map<string, string>;
  excludeWallet?: string | null;
}): ContactPrefillProfile[] {
  const excl = opts.excludeWallet ? opts.excludeWallet.toLowerCase() : null;
  type Acc = {
    address: string;
    username?: string;
    recentAmounts: string[];
    settledCount: number;
    totalCount: number;
    lastNote?: string;
    lastBillId?: string;
    lastStatus?: string;
    tokenSym: "USDC" | "WLD";
  };
  const map = new Map<string, Acc>();

  const getAcc = (rawAddr: string): Acc | null => {
    if (!isAddress(rawAddr)) return null;
    const addr = rawAddr.toLowerCase();
    if (excl && addr === excl) return null;
    let acc = map.get(addr);
    if (!acc) {
      const h = opts.handles?.get(addr)?.replace(/^@+/, "");
      acc = {
        address: addr,
        username: h || undefined,
        recentAmounts: [],
        settledCount: 0,
        totalCount: 0,
        tokenSym: "USDC",
      };
      map.set(addr, acc);
    }
    return acc;
  };

  for (const b of opts.bills) {
    if (!b.counterparty) continue;
    const acc = getAcc(b.counterparty);
    if (!acc) continue;
    acc.totalCount += 1;
    if (isTerminalSettled(b.status)) acc.settledCount += 1;
    if (!acc.lastBillId && b.bill_id) {
      acc.lastBillId = b.bill_id;
      acc.lastStatus = b.status;
    }
    const cleanName = b.counterparty_name?.trim().replace(/^@+/, "");
    if (!acc.username && cleanName) acc.username = cleanName;
    const dec = billDecimals(b);
    const tok: "USDC" | "WLD" = billTokenLabel(b) === "WLD" ? "WLD" : "USDC";
    const chainAmt = unitsToCleanDecimal(b.amount_units, dec);
    const localCtx = b.bill_id ? readBillContext(b.bill_id) : null;
    if (!acc.lastNote && localCtx?.note) acc.lastNote = localCtx.note;
    if (localCtx?.handles?.[acc.address] && !acc.username) {
      acc.username = localCtx.handles[acc.address];
    }
    const pickedAmt = chainAmt ?? localCtx?.plannedAmount ?? null;
    if (pickedAmt && !acc.recentAmounts.includes(pickedAmt) && acc.recentAmounts.length < 3) {
      acc.recentAmounts.push(pickedAmt);
      acc.tokenSym = chainAmt ? tok : localCtx?.tokenSym ?? tok;
    }
  }

  for (const lc of opts.localContacts ?? []) {
    const acc = getAcc(lc.address);
    if (!acc) continue;
    if (!acc.username && lc.username) acc.username = lc.username.replace(/^@+/, "");
    if (!acc.lastNote && lc.lastNote) acc.lastNote = lc.lastNote;
    if (
      lc.lastAmount &&
      !acc.recentAmounts.includes(lc.lastAmount) &&
      acc.recentAmounts.length < 3
    ) {
      acc.recentAmounts.push(lc.lastAmount);
      if (lc.tokenSym) acc.tokenSym = lc.tokenSym;
    }
  }

  const out: ContactPrefillProfile[] = [];
  for (const acc of map.values()) {
    const lastAmount = acc.recentAmounts[0] ?? null;
    const dec = acc.tokenSym === "WLD" ? 18 : DEFAULT_DECIMALS;
    let halfAmount: string | null = null;
    if (lastAmount) {
      const split = splitEvenly(lastAmount, 2, dec);
      if (split && split.payouts[0] > BigInt(0)) {
        const formatted = unitsToCleanDecimal(split.payouts[0], dec);
        if (formatted && Number(formatted) >= 0.01 && formatted !== lastAmount) {
          halfAmount = formatted;
        }
      }
    }
    out.push({
      address: acc.address,
      username: acc.username,
      displayLabel: acc.username ? `@${acc.username}` : shortAddr(acc.address),
      lastAmount,
      halfAmount,
      recentAmounts: acc.recentAmounts,
      settledCount: acc.settledCount,
      totalCount: acc.totalCount,
      lastNote: acc.lastNote,
      lastBillId: acc.lastBillId,
      lastStatus: acc.lastStatus,
      tokenSym: acc.tokenSym,
    });
  }

  return out.sort((a, b) => {
    const aHasAmt = a.lastAmount ? 1 : 0;
    const bHasAmt = b.lastAmount ? 1 : 0;
    if (bHasAmt !== aHasAmt) return bHasAmt - aHasAmt;
    if (b.settledCount !== a.settledCount) return b.settledCount - a.settledCount;
    return b.totalCount - a.totalCount;
  });
}

export function buildSmartFundSuggestions(opts: {
  dec: number;
  sym: string;
  seatCount: number;
  onChainExpenseUnits: number;
  urlAmount: string | null;
  savedCtx: BillContextEntry | null;
  contactProfile: ContactPrefillProfile | null;
}): SmartFundSuggestions {
  const { dec, sym, seatCount, onChainExpenseUnits, urlAmount, savedCtx, contactProfile } = opts;
  const chips: SmartFundChip[] = [];
  const seen = new Set<string>();
  const addChip = (amount: string | null | undefined, label: string) => {
    if (!amount) return;
    const norm = normalizeDisplayDecimal(amount);
    if (!isValidDraftDecimal(norm, sym === "WLD" ? "WLD" : "USDC")) return;
    if (seen.has(norm) || chips.length >= 4) return;
    seen.add(norm);
    chips.push({ amount: norm, label });
  };

  let autoFillAmount: string | null = null;
  let autoFillSource: string | null = null;

  // Priority 1: On-chain logged bill expense
  if (onChainExpenseUnits > 0 && seatCount > 0) {
    const share = fixedAmount(Math.ceil(onChainExpenseUnits / seatCount), dec, 2, undefined);
    const total = fixedAmount(onChainExpenseUnits, dec, 2, undefined);
    if (share && Number(share) > 0) {
      autoFillAmount = share;
      autoFillSource = `Auto-filled from logged bill share (${share} ${sym})`;
      addChip(share, `My share (${share} ${sym})`);
      if (seatCount > 1 && total && total !== share) {
        addChip(total, `Full bill (${total} ${sym})`);
      }
    }
  }

  // Priority 2: Planned bill draft amount (URL ?amount= or local bill context)
  const rawPlanned = urlAmount ?? savedCtx?.plannedAmount ?? null;
  if (rawPlanned && isValidDraftDecimal(rawPlanned, sym === "WLD" ? "WLD" : "USDC")) {
    const planned = normalizeDisplayDecimal(rawPlanned);
    if (!autoFillAmount) {
      autoFillAmount = planned;
      autoFillSource = savedCtx?.note
        ? `Auto-filled from draft · ${savedCtx.note}`
        : `Auto-filled from bill draft (${planned} ${sym})`;
    }
    addChip(planned, `Planned (${planned} ${sym})`);
    if (seatCount >= 2) {
      const split = splitEvenly(planned, seatCount, dec);
      const half = split ? unitsToCleanDecimal(split.payouts[0], dec) : null;
      if (half && Number(half) >= 0.01 && half !== planned) {
        addChip(half, `1-seat (${half} ${sym})`);
      }
    }
  }

  // Priority 3: Contact-specific split history
  if (contactProfile?.lastAmount) {
    const histAmt = contactProfile.lastAmount;
    let perSeatFromHistory: string | null = null;
    if (seatCount >= 2) {
      const split = splitEvenly(histAmt, seatCount, dec);
      const candidate = split ? unitsToCleanDecimal(split.payouts[0], dec) : null;
      if (candidate && Number(candidate) >= 0.01 && candidate !== histAmt) {
        perSeatFromHistory = candidate;
      }
    } else if (contactProfile.halfAmount) {
      perSeatFromHistory = contactProfile.halfAmount;
    }

    if (seatCount >= 2 && perSeatFromHistory) {
      if (!autoFillAmount) {
        autoFillAmount = perSeatFromHistory;
        autoFillSource = `Suggested your 1-seat share (${perSeatFromHistory} ${sym}) from last ${histAmt} ${sym} split with ${contactProfile.displayLabel}`;
      }
      addChip(perSeatFromHistory, `My 1-seat share (${perSeatFromHistory} ${sym})`);
      addChip(histAmt, `Last w/ ${contactProfile.displayLabel} (${histAmt} ${sym})`);
    } else {
      if (!autoFillAmount) {
        autoFillAmount = histAmt;
        autoFillSource = `Suggested from your last split with ${contactProfile.displayLabel} (${histAmt} ${sym})`;
      }
      addChip(histAmt, `Last w/ ${contactProfile.displayLabel} (${histAmt} ${sym})`);
      if (perSeatFromHistory) {
        addChip(perSeatFromHistory, `1-seat (${perSeatFromHistory} ${sym})`);
      }
    }
  }

  // Supplemental fallback chips (micro-friendly, never forces a $25 auto-fill)
  for (const fallback of ["0.02", "1", "5", "10"]) {
    addChip(fallback, `${fallback} ${sym}`);
  }

  const placeholder = autoFillAmount ? `${autoFillAmount} ${sym}` : `0.02 or 5.00 ${sym}`;
  return { autoFillAmount, autoFillSource, placeholder, chips };
}

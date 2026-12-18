import { getAddress, isAddress } from "viem";
import { isQuarantinedAddress } from "@/lib/multichainTrustEngine";
import { clampOpenTableSeats, type OpenTableSeatCount } from "@/lib/openTableLink";

const MAX_OPEN_TABLES = 512;
const HANDLE_RE = /^[A-Za-z0-9_.-]{1,32}$/;

export interface OpenTableClaimRecord {
  wallet: string;
  handle: string | null;
  claimedAtIso: string;
}

export interface OpenTableRecord {
  schema: "tanda-open-table/v1";
  bill: string;
  openTable: boolean;
  targetSeats: OpenTableSeatCount;
  claims: OpenTableClaimRecord[];
  updatedAtIso: string;
}

const openTables = new Map<string, OpenTableRecord>();

function touchStore(key: string, value: OpenTableRecord): void {
  if (openTables.has(key)) openTables.delete(key);
  openTables.set(key, value);
  while (openTables.size > MAX_OPEN_TABLES) {
    const oldest = openTables.keys().next().value;
    if (oldest === undefined) break;
    openTables.delete(oldest);
  }
}

export function getOpenTableRecord(billAddress: string): OpenTableRecord {
  const checksummed = getAddress(billAddress);
  const existing = openTables.get(checksummed.toLowerCase());
  if (existing) {
    return {
      ...existing,
      claims: existing.claims.map((c) => ({ ...c })),
    };
  }
  return {
    schema: "tanda-open-table/v1",
    bill: checksummed,
    openTable: false,
    targetSeats: 3,
    claims: [],
    updatedAtIso: new Date(0).toISOString(),
  };
}

export function configureOpenTableRecord(args: {
  billAddress: string;
  targetSeats?: unknown;
  nowIso?: string;
}): OpenTableRecord {
  const checksummed = getAddress(args.billAddress);
  const key = checksummed.toLowerCase();
  const existing = openTables.get(key);
  const seats = clampOpenTableSeats(args.targetSeats) ?? existing?.targetSeats ?? 3;
  const record: OpenTableRecord = {
    schema: "tanda-open-table/v1",
    bill: checksummed,
    openTable: true,
    targetSeats: seats,
    claims: existing ? existing.claims.map((c) => ({ ...c })) : [],
    updatedAtIso: args.nowIso ?? new Date().toISOString(),
  };
  touchStore(key, record);
  return { ...record, claims: record.claims.map((c) => ({ ...c })) };
}

export type ClaimOpenTableResult =
  | { ok: true; record: OpenTableRecord; alreadyClaimed: boolean }
  | { ok: false; status: 400 | 403 | 409; error: string };

export function claimOpenTableSeat(args: {
  billAddress: string;
  walletAddress: string;
  handle?: string | null;
  targetSeats?: unknown;
  nowIso?: string;
}): ClaimOpenTableResult {
  if (!isAddress(args.billAddress)) {
    return { ok: false, status: 400, error: "Invalid bill address." };
  }
  if (!isAddress(args.walletAddress)) {
    return { ok: false, status: 400, error: "Valid wallet address required to claim an open seat." };
  }
  const billChecksummed = getAddress(args.billAddress);
  const walletChecksummed = getAddress(args.walletAddress);
  const walletLower = walletChecksummed.toLowerCase();

  if (isQuarantinedAddress(walletLower)) {
    return {
      ok: false,
      status: 403,
      error: "Quarantined wallet cannot claim an Open Table seat.",
    };
  }

  const cleanHandleRaw = String(args.handle ?? "").trim().replace(/^@+/, "");
  const cleanHandle = cleanHandleRaw && HANDLE_RE.test(cleanHandleRaw) ? cleanHandleRaw : null;

  const key = billChecksummed.toLowerCase();
  const existing = openTables.get(key);
  const seats = clampOpenTableSeats(args.targetSeats) ?? existing?.targetSeats ?? 3;
  const claims = existing ? existing.claims.map((c) => ({ ...c })) : [];
  const existingIdx = claims.findIndex((c) => c.wallet.toLowerCase() === walletLower);

  const nowIso = args.nowIso ?? new Date().toISOString();
  if (existingIdx >= 0) {
    if (cleanHandle && !claims[existingIdx].handle) {
      claims[existingIdx] = { ...claims[existingIdx], handle: cleanHandle };
    }
    const updated: OpenTableRecord = {
      schema: "tanda-open-table/v1",
      bill: billChecksummed,
      openTable: true,
      targetSeats: seats,
      claims,
      updatedAtIso: nowIso,
    };
    touchStore(key, updated);
    return {
      ok: true,
      alreadyClaimed: true,
      record: { ...updated, claims: updated.claims.map((c) => ({ ...c })) },
    };
  }

  // Remaining open claim capacity assumes seat 1 is held by the bill organizer.
  const openClaimLimit = Math.max(1, seats - 1);
  if (claims.length >= openClaimLimit) {
    return {
      ok: false,
      status: 409,
      error: `All open claim seats for this ${seats}-seat split are filled.`,
    };
  }

  claims.push({
    wallet: walletChecksummed,
    handle: cleanHandle,
    claimedAtIso: nowIso,
  });

  const next: OpenTableRecord = {
    schema: "tanda-open-table/v1",
    bill: billChecksummed,
    openTable: true,
    targetSeats: seats,
    claims,
    updatedAtIso: nowIso,
  };
  touchStore(key, next);
  return {
    ok: true,
    alreadyClaimed: false,
    record: { ...next, claims: next.claims.map((c) => ({ ...c })) },
  };
}

export function resetOpenTableStoreForTests(): void {
  openTables.clear();
}

import { getAddress, isAddress, type Address } from "viem";
import { shareHost } from "@/lib/shareCanonical";
import type { TokenSymbol } from "@/config/router2a";

export const OPEN_TABLE_SEAT_CHOICES = [2, 3, 4, 5] as const;
export type OpenTableSeatCount = (typeof OPEN_TABLE_SEAT_CHOICES)[number];

const AMOUNT_RE = /^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/;

export function clampOpenTableSeats(raw: unknown): OpenTableSeatCount | null {
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  if (!Number.isInteger(n) || n < 2 || n > 5) return null;
  return n as OpenTableSeatCount;
}

function sanitizeAmount(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!AMOUNT_RE.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n > 0 ? trimmed : null;
}

export function buildOpenTableDraftUrl(args: {
  host?: string;
  seats: number;
  amount?: string | null;
  token?: TokenSymbol;
}): string {
  const clamped = clampOpenTableSeats(args.seats) ?? 3;
  const params = new URLSearchParams({
    openTable: "1",
    seats: String(clamped),
  });
  const amt = sanitizeAmount(args.amount);
  if (amt) params.set("amount", amt);
  if (args.token === "WLD") params.set("token", "WLD");
  return `https://${shareHost(args.host)}/create?${params.toString()}`;
}

export function buildOpenTableClaimUrl(args: {
  host?: string;
  bill: Address;
  seats: number;
  amount?: string | null;
  token?: TokenSymbol;
}): string {
  if (!isAddress(args.bill)) {
    throw new RangeError(`openTable: invalid bill address ${args.bill}`);
  }
  const clamped = clampOpenTableSeats(args.seats) ?? 3;
  const params = new URLSearchParams({
    openTable: "1",
    seats: String(clamped),
  });
  const amt = sanitizeAmount(args.amount);
  if (amt) params.set("amount", amt);
  if (args.token === "WLD") params.set("token", "WLD");
  return `https://${shareHost(args.host)}/bills/${getAddress(args.bill)}?${params.toString()}`;
}

export function parseOpenTableSearch(search: string): {
  openTable: boolean;
  targetSeats: OpenTableSeatCount | null;
  amount: string | null;
  token: TokenSymbol | null;
} {
  try {
    const params = new URLSearchParams(search);
    const active = params.get("openTable") === "1";
    const clamped = clampOpenTableSeats(params.get("seats"));
    const amount = sanitizeAmount(params.get("amount"));
    const rawTok = (params.get("token") ?? "").trim().toUpperCase();
    const token: TokenSymbol | null = rawTok === "WLD" ? "WLD" : rawTok === "USDC" ? "USDC" : null;
    return {
      openTable: active,
      targetSeats: active ? (clamped ?? 3) : clamped,
      amount,
      token,
    };
  } catch {
    return { openTable: false, targetSeats: null, amount: null, token: null };
  }
}

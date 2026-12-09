// W10 P0.3 badge feed: READ-ONLY view onto the indexer DB's seat_grants table.
// Single-writer invariant (audit correction #4): the Python indexer OWNS this file;
// this route opens read-only via node:sqlite and NEVER writes. Missing table/DB =
// empty grants (UI renders neutral chips) - not an error state.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createRequire } from "node:module";
import path from "node:path";

// M4-1a (t_3aed711f, Flux GO 2026-11-20): PROXY-FIRST. When BILL_INDEX_URL is
// set (hosted/Vercel lane), the auth-free indexer read route
// GET ${BILL_INDEX_URL}/api/grants?bill= answers; any failure (unreachable,
// non-200, timeout) falls through to the local read-only SQLite lane below,
// which is the dev-lane default. Write key is NEVER consulted from this side -
// the /api/ lane is auth-free by the SR-RV-A1 posture.
const INDEX_URL = (process.env.BILL_INDEX_URL ?? "").replace(/\/+$/, "");
const PROXY_TIMEOUT_MS = 4000;

// DB default resolved repo-relative (showroom hygiene: no absolute user paths in
// public source); dev-lane layout: sibling checkout ../tanda-sync/bill_index.db.
const DEFAULT_DB =
  process.env.TANDA_INDEX_DB ??
  path.resolve(process.cwd(), "..", "tanda-sync", "bill_index.db");

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const REAL_NULLIFIER_RE = /^(?:0x)?[a-fA-F0-9]{32,}$/;

function constantTimeKeyMatch(got: string, expected: string | undefined): boolean {
  if (!got || !expected) return false;
  const a = createHash("sha256").update(got, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

interface NullifierAccess {
  internalAll: boolean;
  sessionWallet: string | null;
}

async function resolveNullifierAccess(req: NextRequest): Promise<NullifierAccess> {
  const bearer = req.headers?.get?.("authorization") ?? "";
  if (bearer.startsWith("Bearer ")) {
    const token = bearer.slice(7);
    if (
      constantTimeKeyMatch(token, process.env.NOTIFY_INTERNAL_KEY) ||
      constantTimeKeyMatch(token, process.env.INDEX_WRITE_KEY)
    ) {
      return { internalAll: true, sessionWallet: null };
    }
  }
  const cookie = req.headers?.get?.("cookie") ?? "";
  if (cookie.length > 0) {
    try {
      const { auth } = await import("@/auth");
      const session = await auth();
      if (typeof session?.user?.walletAddress === "string" && ADDRESS_RE.test(session.user.walletAddress)) {
        return { internalAll: false, sessionWallet: session.user.walletAddress.toLowerCase() };
      }
    } catch {
      /* unauthenticated or non-Next test runner */
    }
  }
  return { internalAll: false, sessionWallet: null };
}

function presentNullifier(raw: string, seatWalletLower: string, access: NullifierAccess): string {
  const exposeRaw =
    access.internalAll ||
    Boolean(access.sessionWallet && access.sessionWallet === seatWalletLower);
  if (exposeRaw || typeof raw !== "string") return raw;
  if (REAL_NULLIFIER_RE.test(raw)) {
    return `${raw.slice(0, 10)}…`;
  }
  return raw;
}

export async function GET(req: NextRequest) {
  const bill = (req.nextUrl.searchParams.get("bill") ?? "").toLowerCase();
  if (!ADDRESS_RE.test(bill)) {
    return NextResponse.json(
      { error: "bill must be 0x + 40 hex" },
      { status: 400 },
    );
  }
  const access = await resolveNullifierAccess(req);

  if (INDEX_URL) {
    try {
      const r = await fetch(
        `${INDEX_URL}/api/grants?bill=${encodeURIComponent(bill)}`,
        {
          signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
          cache: "no-store",
        },
      );
      if (r.ok) {
        const j = (await r.json()) as {
          grants?: Record<string, { nullifier: string }>;
        };
        const grants: Record<string, { nullifier: string }> = {};
        for (const [w, v] of Object.entries(j.grants ?? {})) {
          const seatLower = w.toLowerCase();
          grants[seatLower] = {
            nullifier: presentNullifier(v.nullifier, seatLower, access),
          };
        }
        return NextResponse.json({
          grants,
          indexed: true,
          via: "indexer-http",
        });
      }
    } catch {
      // unreachable/timeout: degrade to the local read-only lane below
    }
  }

  try {
    // node:sqlite (Node >= 22.5; dev-lane Node 26). Dynamic require so older
    // runtimes degrade to empty grants instead of failing the build.
    const reqMod = createRequire(import.meta.url);
    const { DatabaseSync } = reqMod("node:sqlite");
    const db = new DatabaseSync(DEFAULT_DB, { readOnly: true });
    try {
      const rows = db
        .prepare(
          "SELECT wallet_address, nullifier FROM seat_grants WHERE lower(bill_address) = ?",
        )
        .all(bill) as { wallet_address: string; nullifier: string }[];
      const grants: Record<string, { nullifier: string }> = {};
      for (const r of rows) {
        const seatLower = r.wallet_address.toLowerCase();
        grants[seatLower] = {
          nullifier: presentNullifier(r.nullifier, seatLower, access),
        };
      }
      return NextResponse.json({ grants, indexed: true });
    } catch {
      return NextResponse.json({
        grants: {},
        indexed: false,
        note: "seat_grants table not built yet (slice 3)",
      });
    } finally {
      db.close();
    }
  } catch (e) {
    // UGLY-1 (t_b7c72897): no proxy, no local DB -> answer from chain state.
    try {
      const { readChainBill } = await import("@/lib/chainBill");
      const c = await readChainBill(bill as `0x${string}`, { includeLogs: false });
      const grants: Record<string, { nullifier: string }> = {};
      for (const s of c.seats)
        if (s.active)
          grants[s.wallet.toLowerCase()] = {
            nullifier: `chain:seat:${s.seat_id}`,
          };
      return NextResponse.json({
        grants,
        indexed: false,
        source: "chain",
        as_of_block: c.as_of_block,
      });
    } catch (ce) {
      // RT-WEB-17: scrub filesystem paths and URLs before emitting degraded diagnostic note
      const scrub = (err: unknown, max: number) =>
        String((err as Error)?.message ?? "unavailable")
          .replace(/https?:\/\/[^\s;'")]+/gi, "[url]")
          .replace(/[A-Za-z]:[\\/][^\s;'")]+/g, "[path]")
          .replace(/(?:\/[A-Za-z0-9._-]+){2,}/g, "[path]")
          .slice(0, max);
      return NextResponse.json({
        grants: {},
        indexed: false,
        note: `index db unavailable: ${scrub(e, 80)}; chain: ${scrub(ce, 40)}`,
      });
    }
  }
}

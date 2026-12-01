// KAIZEN-5 (t_86b44100): GET /api/claims?address=0x<wallet> — the wallet's
// unclaimed pull-claim pool across ALL indexed bills. House posture = the
// seat-grants pattern: READ-ONLY node:sqlite view onto the indexer DB (the
// Python indexer is the single writer, audit correction #4); missing table or
// DB degrades to an empty 200, never 5xx. This route NEVER writes.
//
// Membership math (recon lock):
//   claimable = seat_grants row for (bill, wallet)
//             AND settlements row settled_at NOT NULL, refunded = 0,
//                 pool (total_amount - claimed_amount) > 0
//             AND NO seat_claims row for (bill, settlement, wallet).
// The emitted figure is the BILL-LEVEL unclaimed pool only — per-seat payout
// is never fabricated from the partial index (claimablePayout is chain-side).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createRequire } from "node:module";
import path from "node:path";
import { existsSync } from "node:fs";
import { claimsForPayee } from "../../../lib/snapshot-view";
import { loadSnapshot } from "../../../lib/snapshot";

// DB default resolved repo-relative (showroom hygiene: no absolute user paths
// in public source); dev-lane layout: sibling checkout ../tanda-sync/bill_index.db.
const DEFAULT_DB =
  process.env.TANDA_INDEX_DB ??
  path.resolve(process.cwd(), "..", "tanda-sync", "bill_index.db");

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

// S29B-4 rank 15 (t_64696f38): PROXY-FIRST parity with seat-grants — on the
// hosted/Vercel lane there is NO local sqlite, so when BILL_INDEX_URL is set
// the indexer's address-keyed /api/claims answers; any failure (unreachable,
// non-200, timeout, malformed body) falls through to the read-only local lane
// below. Auth-free read posture (SR-RV-A1): no key is ever consulted here.
const INDEX_URL = (process.env.BILL_INDEX_URL ?? "").replace(/\/+$/, "");
const PROXY_TIMEOUT_MS = 4000;

export async function GET(req: NextRequest) {
  const address = (req.nextUrl.searchParams.get("address") ?? "").toLowerCase();
  if (!ADDRESS_RE.test(address)) {
    return NextResponse.json(
      { error: "address must be 0x + 40 hex" },
      { status: 400 },
    );
  }

  // S29E chain-fallback rung (Flux directive 2026-11-30): snapshot lane after
  // proxy, before the local sqlite attempt — same shape as bills-for via:"chain".
  // When BILL_INDEX_URL is unset on Vercel and no local DB exists, the snapshot
  // answers honestly (indexed:false, via:"chain") instead of "index db unavailable".
  // Local sqlite lane first when the DB EXISTS (dev-lane membership math and
  // not-built note preserved). Only when no local DB exists — the hosted/Vercel
  // case — does the snapshot answer honestly, so a runtime error string from a
  // failed DatabaseSync open can never leak into the payload (t_c0534205).
  // S29E reconciled (handoff 2026-12-01): ONE snapshot rung serves both
  // the no-DB hosted path and the dead-proxy catch below — hoisted to
  // function scope so neither block shadows the other (TS2304 fix).
  let snap: Awaited<ReturnType<typeof loadSnapshot>> | null = null;
  const dbExists = (() => { try { return existsSync(DEFAULT_DB); } catch { return false; } })();
  if (!dbExists) {
    snap = await loadSnapshot();
    if (snap) {
      const claims = claimsForPayee(snap, address);
      return NextResponse.json({
        address,
        claims,
        count: claims.length,
        bill_count: new Set(claims.map((c) => c.bill)).size,
        total_unclaimed_units: claims.reduce((a, c) => a + c.unclaimed_units, 0),
        indexed: false,
        via: "chain",
      });
    }
  }

  if (INDEX_URL) {
    try {
      const upstream = await fetch(
        `${INDEX_URL}/api/claims?address=${encodeURIComponent(address)}`,
        { signal: AbortSignal.timeout(PROXY_TIMEOUT_MS), cache: "no-store" },
      );
      if (upstream.ok) {
        const j = (await upstream.json()) as Record<string, unknown>;
        if (Array.isArray(j.claims)) {
          return NextResponse.json({ ...j, address, via: "indexer-http" });
        }
      }
    } catch {
      // unreachable/timeout: degrade to the local read-only lane below
    }
  }

  try {
    // node:sqlite (Node >= 22.5; dev-lane Node 26). Dynamic require so older
    // runtimes degrade instead of failing the build.
    const reqMod = createRequire(import.meta.url);
    const { DatabaseSync } = reqMod("node:sqlite");
    const db = new DatabaseSync(DEFAULT_DB, { readOnly: true });
    try {
      const rows = db
        .prepare(
          `SELECT s.bill_id AS bill,
                  s.settlement_id AS settlement_id,
                  (s.total_amount - s.claimed_amount) AS unclaimed_units,
                  s.settled_at AS settled_at
           FROM settlements s
           WHERE s.refunded = 0
             AND s.settled_at IS NOT NULL
             AND (s.total_amount - s.claimed_amount) > 0
             AND EXISTS (
               SELECT 1 FROM seat_grants g
               WHERE lower(g.bill_address) = lower(s.bill_id)
                 AND lower(g.wallet_address) = ?)
             AND NOT EXISTS (
               SELECT 1 FROM seat_claims c
               WHERE lower(c.bill_id) = lower(s.bill_id)
                 AND c.settlement_id = s.settlement_id
                 AND lower(c.wallet) = ?)
           ORDER BY s.bill_id, s.settlement_id`,
        )
        .all(address, address) as {
        bill: string;
        settlement_id: number;
        unclaimed_units: number;
        settled_at: number | null;
      }[];
      const claims = rows.map((r) => ({
        bill: String(r.bill).toLowerCase(),
        settlement_id: r.settlement_id,
        unclaimed_units: r.unclaimed_units,
        settled_at: r.settled_at,
      }));
      const total = claims.reduce((a, c) => a + c.unclaimed_units, 0);
      return NextResponse.json({
        address,
        claims,
        count: claims.length,
        // distinct bills with >=1 claimable settlement (H4 pileup counter)
        bill_count: new Set(claims.map((c) => c.bill)).size,
        total_unclaimed_units: total,
        indexed: true,
      });
    } catch {
      return NextResponse.json({
        address,
        claims: [],
        count: 0,
        bill_count: 0,
        total_unclaimed_units: 0,
        indexed: false,
        note: "settlements/seat_claims index not built yet",
      });
    } finally {
      db.close();
    }
  } catch (e) {
    // S29E chain-fallback rung (t_c0534205): the proxy was configured AND is
    // dead, and the local DB is unavailable — decode honestly through the
    // snapshot instead of leaking "index db unavailable" on served prod.
    if (INDEX_URL && (snap ??= await loadSnapshot())) {
      const claims = claimsForPayee(snap, address);
      return NextResponse.json({
        address,
        claims,
        count: claims.length,
        bill_count: new Set(claims.map((c) => c.bill)).size,
        total_unclaimed_units: claims.reduce((a, c) => a + c.unclaimed_units, 0),
        indexed: false,
        via: "chain",
      });
    }
    return NextResponse.json({
      address,
      claims: [],
      count: 0,
      bill_count: 0,
      total_unclaimed_units: 0,
      indexed: false,
      note: "index db unavailable: " + (e as Error).message.slice(0, 80),
    });
  }
}

// M4-2 P0.1a / issue #19 SR-RV-A1: GET /api/settlements?bill=0x<addr>&page=<n>
// Thin, AUTH-FREE proxy onto the :8096 indexer's canonical read endpoint
// (FluxNimbusAi/tanda services/bill_index.py, SR-003 F12 parity lane). Chosen
// over the seat-grants SQLite-direct pattern because (a) the indexer is the
// audited single writer and truth source (event-topic parity lives there),
// and (b) the M4-1 hosting lane (Vercel) has no filesystem access to the
// index DB. Validation is enforced here too so malformed requests never hit
// the indexer: 400 on malformed bill/page; empty bill -> [] rows (200);
// UGLY-1 (t_b7c72897) "Direct Truth": indexer unavailable now falls back to
// decoding the bill straight from chain state (public RPC, no local state).
// ?source=chain forces the chain path even when the indexer answers. If the
// chain read also fails, degrade to [] rows with indexed:false, never 5xx.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  clearExpiredRescueMemo,
  findExpiredRescueOnChain,
  readChainBill,
} from "@/lib/chainBill";
import { CHAIN } from "@/config/chainProfile";
import { planeEnvelope, planeDegraded } from "@/lib/plane";
import { loadSnapshot } from "@/lib/snapshot";
import type { Address } from "viem";

async function loadSnapshotBounded(timeoutMs = 1200) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      loadSnapshot(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

const MIN_BLOCK_RETRY_ATTEMPTS = 2;
const MIN_BLOCK_RETRY_DELAY_MS = 250;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function chainBody(
  bill: string,
  page: number,
  why: string,
  minBlock: number | null = null,
) {
  try {
    let c = await readChainBill(bill as Address);
    if (minBlock !== null) {
      for (let attempt = 0; attempt < MIN_BLOCK_RETRY_ATTEMPTS && c.as_of_block < minBlock; attempt++) {
        await sleep(MIN_BLOCK_RETRY_DELAY_MS);
        c = await readChainBill(bill as Address);
      }
    }
    const escrowZero = BigInt(c.core.escrow_balance || "0") === BigInt(0);
    if (!escrowZero || c.settlements.length > 0) {
      clearExpiredRescueMemo(bill);
    }
    let events = c.events;
    if (
      events.length === 0 &&
      c.settlements.length === 0 &&
      escrowZero
    ) {
      const snap = await loadSnapshotBounded();
      const snapBill = snap?.bills?.find(
        (b) => b.bill_address.toLowerCase() === bill.toLowerCase(),
      );
      if (snap && snapBill?.status === "refunded") {
        events = [
          {
            event: "EscrowFunded",
            block: snap.as_of_block,
            synthetic: true,
          },
          {
            event: "ExpiredRescueCompleted",
            block: snap.as_of_block,
            synthetic: true,
          },
        ];
      } else {
        const probe = await findExpiredRescueOnChain(
          bill as Address,
          c.as_of_block,
          snap?.as_of_block ?? null,
        );
        if (probe.found) {
          const rescueBlock = probe.block ?? c.as_of_block;
          if (probe.hasPulledRefund || probe.paidTotal > BigInt(0)) {
            events = [
              {
                event: "EscrowFunded",
                block: rescueBlock,
                tx_hash: probe.txHash,
                synthetic: true,
              },
              ...(probe.hasPulledRefund
                ? [
                    {
                      event: "PulledRefunded",
                      block: rescueBlock,
                      amount:
                        probe.paidTotal > BigInt(0)
                          ? probe.paidTotal.toString()
                          : null,
                      tx_hash: probe.txHash,
                      synthetic: true,
                    },
                  ]
                : []),
              {
                event: "ExpiredRescueCompleted",
                block: rescueBlock,
                amount: probe.paidTotal.toString(),
                tx_hash: probe.txHash,
                synthetic: true,
              },
            ];
          } else {
            events = [
              {
                event: "ExpiredRescueCompleted",
                block: rescueBlock,
                amount: "0",
                tx_hash: probe.txHash,
                synthetic: true,
              },
            ];
          }
        }
      }
    }
    return NextResponse.json(
      {
        bill,
        page,
        page_size: 20,
        total_settlements: c.settlements.length,
        total_events: events.length,
        settlements: c.settlements,
        events,
        seats: c.seats,
        core: c.core,
        indexed: false,
        source: "chain" as const,
        as_of_block: c.as_of_block,
        ...(minBlock !== null
          ? {
              requestedMinBlock: minBlock,
              minBlockSatisfied: c.as_of_block >= minBlock,
            }
          : {}),
        // PHASE 1C envelope: chain-primary reads carry blockNumber + indexedAt.
        ...planeEnvelope({ chainId: CHAIN.chainId, blockNumber: c.as_of_block }),
        note: why,
      },
      { status: 200 },
    );
  } catch (e) {
    return NextResponse.json(
      {
        bill,
        page,
        page_size: 20,
        total_settlements: 0,
        total_events: 0,
        settlements: [],
        events: [],
        indexed: false,
        ...(minBlock !== null
          ? { requestedMinBlock: minBlock, minBlockSatisfied: false }
          : {}),
        ...planeDegraded(CHAIN.chainId),
        note: `indexer unavailable (${why}); chain read failed: ${(e as Error).message.slice(0, 60)}`,
      },
      { status: 200 },
    );
  }
}

const INDEXER = (process.env.BILL_INDEX_URL ?? "http://127.0.0.1:8096").replace(
  /\/+$/,
  "",
);

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const PAGE_RE = /^[1-9][0-9]*$/;
const MIN_BLOCK_RE = /^[1-9][0-9]*$/;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const bill = (sp.get("bill") ?? "").toLowerCase();
  if (!ADDRESS_RE.test(bill)) {
    return NextResponse.json(
      { error: "bill must be 0x + 40 hex" },
      { status: 400 },
    );
  }
  const pageRaw = sp.get("page") ?? "1";
  if (!PAGE_RE.test(pageRaw)) {
    return NextResponse.json(
      { error: "page must be an integer >= 1" },
      { status: 400 },
    );
  }
  const minBlockRaw = sp.get("minBlock");
  let minBlock: number | null = null;
  if (minBlockRaw !== null && minBlockRaw !== "") {
    if (!MIN_BLOCK_RE.test(minBlockRaw)) {
      return NextResponse.json(
        { error: "minBlock must be an integer >= 1" },
        { status: 400 },
      );
    }
    minBlock = parseInt(minBlockRaw, 10);
  }
  const page = parseInt(pageRaw, 10);
  // PHASE 1C INVERSION: chain is the primary read authority (contract is
  // truth); the :8096 indexer demotes to the warm fallback and is reached
  // only via ?source=indexer (self-hosted deep-history lane, UGLY-1 flag).
  if (sp.get("source") !== "indexer") {
    return chainBody(bill, page, "chain primary (Phase 1C)", minBlock);
  }
  const url = `${INDEXER}/api/settlements?bill=${encodeURIComponent(bill)}&page=${pageRaw}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`indexer http ${res.status}`);
    const body = (await res.json()) as Record<string, unknown>;
    if (minBlock !== null) {
      const idxBlockRaw = body.blockNumber ?? body.as_of_block;
      const idxBlock = typeof idxBlockRaw === "number" ? idxBlockRaw : -1;
      if (idxBlock < minBlock) {
        return chainBody(
          bill,
          page,
          "indexer behind requested minBlock; answering from chain",
          minBlock,
        );
      }
    }
    // OVERLAY-1 (t_cead034d, §7.4 settled law): on disagreement, chain overrides.
    // Guard runs on page 1 only (full-set semantics); probe is N+1 cheap reads.
    if (page === 1 && Array.isArray(body.settlements)) {
      try {
        const { probeChainSettlements, compareIndexChain } = await import('@/lib/chainBill');
        const idx = body.settlements as { settlement_id: number }[];
        const total = typeof body.total_settlements === 'number' ? body.total_settlements : idx.length;
        const probe = await probeChainSettlements(bill as Address, total);
        const diffs = compareIndexChain(idx as never, probe);
        if (diffs.length > 0) {
          const out = await chainBody(bill, page, 'integrity defect: index disagrees with chain', minBlock);
          return NextResponse.json(
            { ...(await out.json()), integrity: { status: 'DEFECT', mismatches: diffs } },
            { status: 200 },
          );
        }
        return NextResponse.json(
          {
            ...body,
            ...(minBlock !== null
              ? { requestedMinBlock: minBlock, minBlockSatisfied: true }
              : {}),
            integrity: { status: 'OK' },
          },
          { status: res.status },
        );
      } catch {
        /* guard itself failed (RPC down etc.) - never fail the indexer path for it */
      }
    }
    return NextResponse.json(
      minBlock !== null
        ? { ...body, requestedMinBlock: minBlock, minBlockSatisfied: true }
        : body,
      { status: res.status },
    );
  } catch (e) {
    // Direct Truth fallback: decode from chain instead of serving empty rows.
    return chainBody(
      bill,
      page,
      "indexer unreachable, answering from chain: " +
        (e as Error).message.slice(0, 40),
      minBlock,
    );
  }
}

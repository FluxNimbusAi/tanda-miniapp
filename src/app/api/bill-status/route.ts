// S29B-3-FIX (P0-3) — chain-status oracle for one bill: GET /api/bill-status?bill=0x…
// This is the URL BillScreen has fetched since day one — with no route handler
// it 404'd, and Tab 3 rendered "Checking the chain…" forever while claiming
// actions were "sent". Composes readChainBill (pure chain read, no DB needed)
// with the block clock to answer the exact questions the action gates ask:
//   state | settlement_id | initiated | executable | refundable | claimable.
// Contract-is-truth doctrine (house posture, /api/settlements): on an
// unreachable RPC the route answers 503 with the narratable error — the UI
// degrades to the honest missing state, never a fabricated one.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { isAddress, type Address } from 'viem';
import {
  chainClient,
  clearExpiredRescueMemo,
  findExpiredRescueOnChain,
  readChainBill,
} from '@/lib/chainBill';
import { CHAIN } from '@/config/chainProfile';
import { planeEnvelope } from '@/lib/plane';
import { PERMIT2, tokenDecimals } from '@/config/router2a';
import { sanitizeRpcError } from '@/lib/rpcError';
import { loadSnapshot } from '@/lib/snapshot';

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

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

// O3-N1b: terminal-receipt cache — settled ("Paid out") and refunded
// ("72h Rescued") receipts are contract-terminal: the state can never
// regress, so a 60s in-memory memo + edge Cache-Control answers repeat
// loads of a settled /bills/[id] without the ~2s chain-read stall.
// Non-terminal states are never cached (action gates need live truth);
// memo keys carry the owner so per-caller allowance reads never cross-wire.
// vi.resetModules in the golden lane keeps every test cold.
const TERMINAL_MEMO_TTL_MS = 60_000;
const TERMINAL_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=60, s-maxage=60, immutable",
} as const;
const _terminalMemo = new Map<string, { at: number; payload: Record<string, unknown> }>();

function terminalMemoGet(key: string): Record<string, unknown> | null {
  const hit = _terminalMemo.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at >= TERMINAL_MEMO_TTL_MS) {
    _terminalMemo.delete(key);
    return null;
  }
  return hit.payload;
}

function terminalMemoSet(key: string, payload: Record<string, unknown>): void {
  if (_terminalMemo.size >= 512) {
    const oldest = _terminalMemo.keys().next();
    if (!oldest.done) _terminalMemo.delete(oldest.value);
  }
  _terminalMemo.set(key, { at: Date.now(), payload });
}

// ERC-20 allowance + balance fragments for pre-flight readiness (server-side so
// the client never needs a raw RPC surface; any read failure = null).
const ERC20_ALLOWANCE_ABI = [
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const ERC20_BALANCE_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

/** Latest settlement wins: ids are monotonic on V2 (settlements array push). */
function stateOf(b: {
  escrow_balance: string;
  initiated: boolean;
  fullyConfirmed: boolean;
  executable: boolean;
  settled: boolean;
  refunded: boolean;
}): string {
  if (b.refunded) return 'refunded';
  if (b.settled) return 'executed';
  if (b.executable) return 'executable';
  if (b.fullyConfirmed) return 'fully_confirmed';
  if (b.initiated) return 'initiated';
  if (BigInt(b.escrow_balance) > BigInt(0)) return 'funded';
  return 'draft';
}

export async function GET(req: NextRequest) {
  const bill = req.nextUrl.searchParams.get('bill') ?? '';
  if (!isAddress(bill) || !ADDR_RE.test(bill)) {
    return NextResponse.json({ error: 'invalid bill address' }, { status: 400 });
  }
  const addr = bill.toLowerCase() as Address;
  // O3-N1b: PHASE 2A §3.5 owner read moved up so the terminal memo key can
  // carry it — per-caller allowance answers never cross-wire through cache.
  const owner = req.nextUrl.searchParams.get('owner') ?? '';
  const memoHit = terminalMemoGet(`${addr}|${owner}`);
  if (memoHit) {
    return NextResponse.json(memoHit, { headers: TERMINAL_CACHE_HEADERS });
  }
  try {
    const client = chainClient();
    const [chain, block, window, maxHold, expiresAt] = await Promise.all([
      readChainBill(addr, { includeLogs: false }),
      client.getBlock(),
      // Window is era-dependent on legacy bills; a failed read stays 0 and
      // executable can then never claim "release now" without proof.
      client
        .readContract({ address: addr, abi: [{
          type: "function", name: "SETTLEMENT_WINDOW", stateMutability: "view",
          inputs: [], outputs: [{ type: "uint256" }],
        }] as const, functionName: "SETTLEMENT_WINDOW" })
        .catch(() => BigInt(0)),
      // PHASE 1C: MAX_HOLD for the /bills/[id] refund-door countdown. Legacy
      // W5 has no getter -> 0 -> holdCountdown renders nothing (never a
      // fabricated deadline, billPhase era law).
      client
        .readContract({ address: addr, abi: [{
          type: 'function', name: 'MAX_HOLD', stateMutability: 'view',
          inputs: [], outputs: [{ type: 'uint256' }],
        }] as const, functionName: 'MAX_HOLD' })
        .catch(() => BigInt(0)),
      client
        .readContract({ address: addr, abi: [{
          type: 'function', name: 'expiresAt', stateMutability: 'view',
          inputs: [], outputs: [{ type: 'uint64' }],
        }] as const, functionName: 'expiresAt' })
        .catch(() => BigInt(0)),
    ]);
    const last = chain.settlements[chain.settlements.length - 1] ?? null;
    // PHASE 2A §3.1/§3.5: token identity + decimals ride the oracle payload
    // (bill.decimals is the display truth: USDC 6 / WLD 18). When an owner
    // is supplied, also read the ERC-20 -> PERMIT2 standing allowance so the
    // client can decide the CONDITIONAL leg 1 of the deposit bundle.
    // (owner already read above for the O3-N1b terminal memo key.)
    let permit2Allowance: string | null = null;
    let ownerBalance: string | null = null;
    if (ADDR_RE.test(owner) && chain.core.token) {
      const [allowanceRes, balanceRes] = await Promise.all([
        client
          .readContract({
            address: chain.core.token,
            abi: ERC20_ALLOWANCE_ABI,
            functionName: 'allowance',
            args: [owner as Address, PERMIT2],
          })
          .then((v) => v.toString())
          .catch(() => null),
        client
          .readContract({
            address: chain.core.token,
            abi: ERC20_BALANCE_ABI,
            functionName: 'balanceOf',
            args: [owner as Address],
          })
          .then((v) => v.toString())
          .catch(() => null),
      ]);
      permit2Allowance = allowanceRes; // unknown -> client fails closed toward leg 1
      ownerBalance = balanceRes;
    }
    const initiated = last !== null && last.initiated_at > 0;
    const settled = last !== null && last.settled_at > 0;
    const expected = last ? BigInt(last.expected_mask) : BigInt(0);
    const confirmed = last ? BigInt(last.confirmed_mask) : BigInt(0);
    const fullyConfirmed =
      initiated && !settled && !last!.refunded && expected !== BigInt(0) && confirmed === expected;
    const nowSec = Number(block.timestamp);
    // Settlement window starts at fullyConfirmedAt (TandaBillV2 / FastTandaBillV2), never initiated_at.
    const confirmAt =
      last && typeof (last as { fully_confirmed_at?: unknown }).fully_confirmed_at === 'number'
        ? (last as { fully_confirmed_at: number }).fully_confirmed_at
        : (last?.initiated_at ?? 0);
    const executable =
      fullyConfirmed && window !== BigInt(0) && confirmAt > 0 && confirmAt + Number(window) <= nowSec;

    // Expired uninitiated bills drained via refundExpired() (e.g. D1) leave
    // escrow_balance=0 and settlements=[]. Check live chain events if present,
    // the chain-guarded snapshot, or a bounded reverse rescue-log scan when
    // expired so re-funded recurring bills never inherit stale refunded state.
    const escrowZero = BigInt(chain.core.escrow_balance || '0') === BigInt(0);
    if (!escrowZero || chain.settlements.length > 0) {
      clearExpiredRescueMemo?.(addr);
    }
    let expiredRescueRefunded = false;
    let rescueClosed = false;
    if (escrowZero && chain.settlements.length === 0) {
      if (chain.events?.some((ev) => ev.event === 'ExpiredRescueCompleted')) {
        expiredRescueRefunded = true;
      } else {
        const snap = await loadSnapshotBounded();
        const snapBill = snap?.bills?.find((b) => b.bill_address.toLowerCase() === addr);
        if (snapBill?.status === 'refunded') {
          expiredRescueRefunded = true;
        } else if (
          Number(expiresAt) > 0 &&
          nowSec >= Number(expiresAt) &&
          typeof findExpiredRescueOnChain === 'function'
        ) {
          const probe = await findExpiredRescueOnChain(
            addr,
            chain.as_of_block,
            snap?.as_of_block ?? null,
          );
          if (probe.found) {
            if (probe.hasPulledRefund || probe.paidTotal > BigInt(0)) {
              expiredRescueRefunded = true;
            } else {
              rescueClosed = true;
            }
          }
        }
      }
    }
    const refunded = !!last?.refunded || expiredRescueRefunded;
    const committedUnits =
      initiated && !settled && !refunded && last ? String(last.total_amount) : '0';
    const claimedMaskStr =
      last && (last as { claimed_mask?: unknown }).claimed_mask != null
        ? String((last as { claimed_mask?: unknown }).claimed_mask)
        : null;
    const unclaimedPayouts = Boolean(
      settled &&
        !refunded &&
        last &&
        claimedMaskStr != null &&
        BigInt(claimedMaskStr) !== expected,
    );
    const effectiveMaxHoldSec =
      Number(maxHold) > 0 ? Number(maxHold) : Number(window) >= 3600 ? 259200 : 120;
    const refundWindowOpen = Boolean(
      initiated &&
        !settled &&
        !refunded &&
        !fullyConfirmed &&
        last &&
        nowSec >= last.initiated_at + effectiveMaxHoldSec,
    );
    const safetyWindowEndsAt =
      fullyConfirmed && !settled && !refunded && Number(window) > 0 && confirmAt > 0
        ? confirmAt + Number(window)
        : null;

    const payload: Record<string, unknown> = {
      exists: true,
      state: stateOf({
        escrow_balance: chain.core.escrow_balance,
        initiated, fullyConfirmed, executable, settled, refunded,
      }),
      // TRUST-LANE: a drained (settled) bill's live escrow is 0 — the headline
      // money figure must be what the bill MOVED, not what it still holds.
      // settled_units = sum of settled settlement totals; amount_units stays
      // the raw live escrow so nothing downstream silently changes meaning.
      amount_units: chain.core.escrow_balance,
      committed_units: committedUnits,
      total_expenses_units: chain.core.total_expenses ?? '0',
      bill_router: chain.core.router ?? null,
      bill_owner: chain.core.owner ?? null,
      expected_mask: expected.toString(),
      confirmed_mask: confirmed.toString(),
      claimed_mask: claimedMaskStr,
      unclaimed_payouts: unclaimedPayouts,
      refund_window_open: refundWindowOpen,
      safety_window_ends_at: safetyWindowEndsAt,
      // PHASE 2A §3.5: formatting truth for every money line on the bill page.
      token: chain.core.token,
      decimals: chain.core.token ? tokenDecimals(chain.core.token) : null,
      permit2Allowance,
      ownerBalance,
      settled_units: chain.settlements
        .filter((s) => s.settled_at > 0)
        .reduce((a, s) => a + (Number(s.total_amount) || 0), 0),
      settlement_id: last?.id ?? null,
      initiated,
      fully_confirmed: fullyConfirmed,
      fully_confirmed_at:
        last && typeof (last as { fully_confirmed_at?: unknown }).fully_confirmed_at === 'number'
          ? (last as { fully_confirmed_at: number }).fully_confirmed_at
          : null,
      executable,
      // Bounded escape hatch (V2 refundSettlement) — owner-side, live while a
      // settlement is in flight and unresolved. Contract still gatekeeps.
      refundable: initiated && !settled && !refunded,
      // Pull claim is only meaningful once payouts exist; seat-level claim
      // masks live per wallet — the action itself stays user-initiated.
      claimable: settled && !refunded,
      // M6-G3/G4 (t_c7f2e3a5/t_d803f4b6): on-chain participant truth on the
      // same oracle response — split-math denominators and split-again drafts
      // count SEATS, never local chips. readChainBill already decodes both.
      active_seats: chain.core.active_seats,
      seat_wallets: chain.seats.filter((s) => s.active).map((s) => s.wallet),
      funded_wallets: chain.seats.filter((s) => s.active && s.funded === true).map((s) => s.wallet),
      as_of_block: chain.as_of_block,
      // PHASE 1C TRUST ENVELOPE + countdown inputs: every payload carries
      // {chainId, blockNumber, indexedAt}; the bill page derives the MAX_HOLD
      // door from initiated_at/max_hold and the terminal flags.
      initiated_at: last?.initiated_at ?? null,
      expires_at: Number(expiresAt) > 0 ? Number(expiresAt) : null,
      max_hold: Number(maxHold),
      settled,
      refunded,
      rescue_closed: rescueClosed,
      ...planeEnvelope({
        chainId: CHAIN.chainId,
        blockNumber: Number(block.number),
        blockTimeSec: Number(block.timestamp),
      }),
    };
    // O3-N1b: terminal receipts ("Paid out" / "72h Rescued") are immutable
    // by contract — memoize + edge-cache them; every other state stays
    // uncached so action gates always read live truth.
    if (payload.state === 'executed' || payload.state === 'refunded') {
      terminalMemoSet(`${addr}|${owner}`, payload);
      return NextResponse.json(payload, { headers: TERMINAL_CACHE_HEADERS });
    }
    return NextResponse.json(payload);
  } catch (err) {
    if ((err as { name?: string } | null)?.name === 'ChainBillNotFoundError') {
      return NextResponse.json({
        bill: addr,
        exists: false,
        missing: true,
        source: 'chain',
      });
    }
    // PHASE 1C fail-closed: 503 (plane degraded) — the UI banners honestly
    // instead of gating actions on a stale read.
    return NextResponse.json(
      { error: sanitizeRpcError(err), plane: 'degraded' },
      { status: 503 },
    );
  }
}

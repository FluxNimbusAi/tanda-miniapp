// UGLY-1 (t_b7c72897) "Direct Truth" read path: bill state decoded straight
// from chain via public RPC eth_call/eth_getLogs — no DB, no tunnel, nothing
// to replicate. The contract IS the database; the UI shows what it says.
// Indexer stays preferred on the dev lane; this module answers wherever the
// :8096 box can't be reached (production) or when source=chain forces it.
import {
  createPublicClient,
  http,
  fallback,
  decodeEventLog,
  keccak256,
  toBytes,
  type Address,
  type Abi,
  type Hex,
} from "viem";
import { CHAIN } from "@/config/chainProfile";
import { sanitizeRpcError } from "./rpcError";

// #247 BUNDLE-CLEAN: the direct-read fallback was a hardcoded 4801 RPC literal
// (and a "4801" comment) that shipped in env=480 chunks. CHAIN.rpcUrl IS the
// env profile's RPC — single-source law, same value both lanes.
export const CHAIN_RPC_URL =
  process.env.CHAIN_READ_RPC_URL ?? CHAIN.rpcUrl;
const MAINNET_FALLBACK_RPCS = [
  "https://worldchain.drpc.org",
  "https://worldchain-mainnet.gateway.tenderly.co",
];
const LOG_WINDOW = BigInt(process.env.CHAIN_READ_LOG_WINDOW ?? "500");
const MAX_LOG_CHUNK = BigInt(100); // public RPC eth_getLogs width cap (100 blocks)
const MAX_LOG_CHUNKS = 5; // bounded serverless fan-out (<= 500 blocks)
const CALL_TIMEOUT_MS = 2500;
const LOGS_TIMEOUT_MS = 1800;

export function chainClient(): ReturnType<typeof createPublicClient> {
  // WAVE V1-B (slice 3-1): browser reads are shielded behind the same-origin
  // read-only /api/chain-read proxy (World App WebView CSP can silently fail
  // direct Alchemy calls). Server-side keeps the direct RPC + fallbacks.
  if (typeof window !== "undefined") {
    return createPublicClient({
      transport: http("/api/chain-read", {
        timeout: CALL_TIMEOUT_MS,
        retryCount: 0,
      }),
    });
  }
  const candidates = CHAIN.isMainnet
    ? [CHAIN_RPC_URL, ...MAINNET_FALLBACK_RPCS]
    : [CHAIN_RPC_URL];
  const urls = Array.from(new Set(candidates.filter(Boolean)));
  const transports = urls.map((u) =>
    http(u, { timeout: CALL_TIMEOUT_MS, retryCount: 0 }),
  );
  return createPublicClient({
    transport:
      transports.length > 1
        ? fallback(transports, { rank: false, retryCount: 0 })
        : transports[0],
  });
}

export class ChainBillNotFoundError extends Error {
  constructor(message = "no bill contract deployed at address") {
    super(message);
    this.name = "ChainBillNotFoundError";
  }
}

export const billAbi = [
  {
    type: "function",
    name: "owner",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "router",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "token",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "escrowBalance",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "activeSeatCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "pulled",
    stateMutability: "view",
    inputs: [{ name: "payer", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "seats",
    stateMutability: "view",
    inputs: [{ name: "i", type: "uint256" }],
    outputs: [
      { name: "wallet", type: "address" },
      { name: "joinedAt", type: "uint64" },
      { name: "active", type: "bool" },
    ],
  },
  {
    // NOTE (live-verified 2026-11-24): the deployed auto-getter OMITS the
    // dynamic payouts member (contract comment L476) -> 8 outputs. Payouts
    // come from the explicit settlementPayouts(uint256) accessor.
    type: "function",
    name: "settlements",
    stateMutability: "view",
    inputs: [{ name: "i", type: "uint256" }],
    outputs: [
      { name: "totalAmount", type: "uint256" },
      { name: "settledAt", type: "uint64" },
      { name: "initiatedAt", type: "uint64" },
      { name: "expectedMask", type: "uint256" },
      { name: "confirmedMask", type: "uint256" },
      { name: "claimedMask", type: "uint256" },
      { name: "fullyConfirmedAt", type: "uint64" },
      { name: "refunded", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "settlementPayouts",
    stateMutability: "view",
    inputs: [{ name: "settlementId", type: "uint256" }],
    outputs: [{ type: "uint256[]" }],
  },
  {
    type: "function",
    name: "settlementInitiated",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "totalExpenses",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  // Feed-parity events (subset of V2's emitted set; unknown logs are skipped).
  {
    type: "event",
    name: "EscrowFunded",
    inputs: [
      { name: "funder", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "SettlementInitiated",
    inputs: [
      { name: "settlementId", type: "uint256", indexed: true },
      { name: "totalAmount", type: "uint256", indexed: false },
      { name: "expectedSeats", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "SeatConfirmed",
    inputs: [
      { name: "settlementId", type: "uint256", indexed: true },
      { name: "seatId", type: "uint256", indexed: true },
    ],
  },
  {
    type: "event",
    name: "SettlementExecuted",
    inputs: [
      { name: "settlementId", type: "uint256", indexed: true },
      { name: "totalAmount", type: "uint256", indexed: false },
      { name: "settledAt", type: "uint64", indexed: false },
    ],
  },
  {
    type: "event",
    name: "SeatPayoutClaimed",
    inputs: [
      { name: "settlementId", type: "uint256", indexed: true },
      { name: "seatId", type: "uint256", indexed: true },
      { name: "wallet", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "SettlementRefunded",
    inputs: [
      { name: "settlementId", type: "uint256", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "PulledRefunded",
    inputs: [
      { name: "payer", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ExpiredRescueCompleted",
    inputs: [
      { name: "caller", type: "address", indexed: true },
      { name: "totalPaid", type: "uint256", indexed: false },
    ],
  },
] as const satisfies Abi;

/**
 * Cheap chain probe for the §7.4 disagreement guard (OVERLAY-1 t_cead034d):
 * reads the 8-field settlements(i) getter for i in 0..expectedCount inclusive
 * (one past the indexer's count catches "chain has MORE"), returning only the
 * fields the indexer's settlements rows also carry.
 */
// Fast-twin variant (pre-P0.1a): same selector settlements(uint256), struct
// WITHOUT claimedMask -> 7 outputs. Must keep the real name or viem derives
// the wrong selector. Verified live vs FastTandaBillV2.sol L70-79.
const settlements7Abi = [
  {
    type: "function",
    name: "settlements",
    stateMutability: "view",
    inputs: [{ name: "i", type: "uint256" }],
    outputs: [
      { name: "totalAmount", type: "uint256" },
      { name: "settledAt", type: "uint64" },
      { name: "initiatedAt", type: "uint64" },
      { name: "expectedMask", type: "uint256" },
      { name: "confirmedMask", type: "uint256" },
      { name: "fullyConfirmedAt", type: "uint64" },
      { name: "refunded", type: "bool" },
    ],
  },
] as const;

export type ChainSettleProbe = {
  rows: { id: number; total_amount: string; settled_at: number; claimed_count: number; refunded: boolean }[];
  chain_more: boolean;
};
export async function probeChainSettlements(bill: Address, expectedCount: number): Promise<ChainSettleProbe> {
  const client = chainClient();
  const rows: ChainSettleProbe["rows"] = [];
  let chain_more = false;
  for (let i = 0; i <= 16; i++) {
    if (i > expectedCount) break;
    try {
      const st = (await client.readContract({ address: bill, abi: billAbi, functionName: 'settlements', args: [BigInt(i)] })) as readonly [bigint, bigint, bigint, bigint, bigint, bigint, bigint, boolean];
      if (i === expectedCount + 1) chain_more = true;
      rows.push({ id: i, total_amount: st[0].toString(), settled_at: Number(st[1]), claimed_count: maskBits(st[5]).length, refunded: st[7] });
    } catch {
      break;
    }
  }
  return { rows: rows.slice(0, expectedCount), chain_more: chain_more || rows.length > expectedCount };
}

/** Pure diff of indexer rows vs chain probe; returns human-readable mismatches (empty = agree). */
export function compareIndexChain(
  idx: { settlement_id: number | string; total_amount?: string | number; settled_at?: number; claimed_count?: number; refunded?: boolean }[],
  probe: ChainSettleProbe,
): string[] {
  const diffs: string[] = [];
  if (probe.chain_more) diffs.push(`chain has settlements beyond indexer count (${idx.length})`);
  for (const c of probe.rows) {
    const i = idx.find((r) => Number(r.settlement_id) === c.id);
    if (!i) {
      diffs.push(`settlement ${c.id} on chain missing from index`);
      continue;
    }
    if (i.total_amount != null && String(i.total_amount) !== c.total_amount)
      diffs.push(`settlement ${c.id} total_amount index=${i.total_amount} chain=${c.total_amount}`);
    if (i.settled_at != null && (i.settled_at > 0) !== (c.settled_at > 0))
      diffs.push(`settlement ${c.id} settled flag index=${i.settled_at > 0} chain=${c.settled_at > 0}`);
    if (i.claimed_count != null && i.claimed_count !== c.claimed_count)
      diffs.push(`settlement ${c.id} claimed_count index=${i.claimed_count} chain=${c.claimed_count}`);
    if (i.refunded != null && i.refunded !== c.refunded)
      diffs.push(`settlement ${c.id} refunded index=${i.refunded} chain=${c.refunded}`);
  }
  return diffs;
}

/** bit i set -> seat i present in mask. Canonical decode for masks on-chain. */
export function maskBits(mask: bigint): number[] {
  const out: number[] = [];
  const Z = BigInt(0);
  const ONE = BigInt(1);
  for (let i = 0; mask > Z; i++, mask >>= ONE) if (mask & ONE) out.push(i);
  return out;
}

export type ChainFeedEvent = {
  event: string;
  block: number;
  seat_id?: number | null;
  amount?: string | null;
  tx_hash?: string | null;
  synthetic?: boolean;
};

export type ChainBill = {
  core: {
    owner: Address;
    router?: Address | null;
    token: Address | null;
    escrow_balance: string;
    total_expenses?: string;
    active_seats: number;
    seat_count: number;
  };
  seats: {
    seat_id: number;
    wallet: Address;
    joined_at: number;
    active: boolean;
    funded?: boolean | null;
  }[];
  settlements: {
    id: number;
    total_amount: string;
    payouts: string[];
    settled_at: number;
    initiated_at: number;
    fully_confirmed_at?: number;
    expected_mask: string;
    confirmed_mask: string;
    // null = variant without on-chain claim tracking (fast-twin): UNKNOWABLE,
    // never faked. V2 bills carry the mask.
    claimed_mask: string | null;
    refunded: boolean;
  }[];
  events: ChainFeedEvent[];
  source: "chain";
  as_of_block: number;
};

/**
 * Pure state->feed synthesis (extracted for goldens; Xixi §7.4 + Flux audit
 * item 1). IMPLIED-COMPLETION RULE: settlements existing proves funding
 * happened even when escrow has since drained to 0 - the CTA defect on
 * fully-settled bills ("Fund escrow" fallback) came from deriving funded
 * from balance instead of from consequence. Amount for a drained-escrow
 * funded row cites the first settlement total (a bound, not a lie).
 */
export function synthesizeFeed(
  escrowBalance: bigint,
  settlements: ChainBill["settlements"],
  blk: number,
): ChainFeedEvent[] {
  if (escrowBalance <= BigInt(0) && settlements.length === 0) return [];
  const out: ChainFeedEvent[] = [];
  // TRUST-LANE (t_5ee70001, Nimbus sight 2026-12-01): the direct-RPC path knows
  // WHAT the state is but not WHEN each event mined — every row here is bounded
  // by `blk` (the observation height), not timestamped by it. synthetic=true
  // forces the UI to say "<= block N" instead of printing one identical block
  // number on every receipt row (the share-link page was doing exactly that).
  out.push({
    event: "EscrowFunded",
    block: blk,
    synthetic: true,
    amount:
      escrowBalance > BigInt(0)
        ? escrowBalance.toString()
        : (settlements[0]?.total_amount ?? null),
  });
  for (const st of settlements) {
    out.push({ event: "SettlementInitiated", block: blk,
    synthetic: true, amount: st.total_amount });
    for (const seat of maskBits(BigInt(st.confirmed_mask)))
      out.push({ event: "SeatConfirmed", block: blk,
    synthetic: true, seat_id: seat });
    if (st.settled_at > 0)
      out.push({ event: "SettlementExecuted", block: blk,
    synthetic: true, amount: st.total_amount });
    if (st.claimed_mask != null)
      for (const seat of maskBits(BigInt(st.claimed_mask)))
        out.push({ event: "SeatPayoutClaimed", block: blk,
    synthetic: true, seat_id: seat });
    if (st.refunded)
      out.push({ event: "SettlementRefunded", block: blk,
    synthetic: true, amount: st.total_amount });
  }
  return out;
}

/**
 * Decode one bill entirely from chain state. Throws sanitized error on unreachable RPC.
 * `settlements`/`seats` arrays have no length getter, so probe-until-revert
 * with hard caps (contract MAX_SEATS=256; settlements realistically <10).
 */
export async function readChainBill(
  bill: Address,
  opts?: { includeLogs?: boolean },
): Promise<ChainBill> {
  const includeLogs = opts?.includeLogs ?? true;
  try {
    const client = chainClient();
    const addr = bill;
    if (typeof (client as { getCode?: unknown }).getCode === "function") {
      let codeLoaded = false;
      let code: string | undefined;
      try {
        code = await client.getCode({ address: addr });
        codeLoaded = true;
      } catch {
        codeLoaded = false;
      }
      // Catch C root cause (N2b): viem v2 getCode returns undefined for zero-bytecode
      // addresses; only a LOADED-empty code means missing contract -> clean 404 path.
      if (codeLoaded && (!code || code === "0x" || code === "0x0")) {
        throw new ChainBillNotFoundError();
      }
    }
    const [owner, router, token, escrowBalance, totalExpenses, activeSeatCount, asOf] =
      await Promise.all([
        client.readContract({
          address: addr,
          abi: billAbi,
          functionName: "owner",
        }) as Promise<Address>,
        client
          .readContract({ address: addr, abi: billAbi, functionName: "router" })
          .catch(() => null) as Promise<Address | null>,
        client
          .readContract({ address: addr, abi: billAbi, functionName: "token" })
          .catch(() => null) as Promise<Address | null>,
        client.readContract({
          address: addr,
          abi: billAbi,
          functionName: "escrowBalance",
        }) as Promise<bigint>,
        client
          .readContract({
            address: addr,
            abi: billAbi,
            functionName: "totalExpenses",
          })
          .catch(() => BigInt(0)) as Promise<bigint>,
        client.readContract({
          address: addr,
          abi: billAbi,
          functionName: "activeSeatCount",
        }) as Promise<bigint>,
        client.getBlockNumber(),
      ]);

    const seats: ChainBill["seats"] = [];
    const expectedActive = Math.min(Math.max(0, Number(activeSeatCount)), 64);
    if (expectedActive > 0) {
      const headSeats = await Promise.all(
        Array.from({ length: expectedActive }, (_, i) =>
          client
            .readContract({
              address: addr,
              abi: billAbi,
              functionName: "seats",
              args: [BigInt(i)],
            })
            .then((res) => ({
              ok: true as const,
              i,
              s: res as readonly [Address, bigint, boolean],
            }))
            .catch(() => ({ ok: false as const, i })),
        ),
      );
      for (const row of headSeats) {
        if (!row.ok) break;
        seats.push({
          seat_id: row.i,
          wallet: row.s[0],
          joined_at: Number(row.s[1]),
          active: row.s[2],
        });
      }
    }
    if (seats.length === expectedActive) {
      for (let i = seats.length; i < 64; i++) {
        try {
          const s = (await client.readContract({
            address: addr,
            abi: billAbi,
            functionName: "seats",
            args: [BigInt(i)],
          })) as readonly [Address, bigint, boolean];
          seats.push({
            seat_id: i,
            wallet: s[0],
            joined_at: Number(s[1]),
            active: s[2],
          });
        } catch {
          break;
        }
      }
    }

    if (seats.length > 0) {
      await Promise.all(
        seats.map(async (seat) => {
          if (!seat.active) {
            seat.funded = false;
            return;
          }
          try {
            const p = (await client.readContract({
              address: addr,
              abi: billAbi,
              functionName: "pulled",
              args: [seat.wallet],
            })) as bigint;
            seat.funded = p > BigInt(0);
          } catch {
            seat.funded = null;
          }
        }),
      );
    }

    const settlements: ChainBill["settlements"] = [];
    type St8 = readonly [bigint, bigint, bigint, bigint, bigint, bigint, bigint, boolean];
    type St7 = readonly [bigint, bigint, bigint, bigint, bigint, bigint, boolean];
    for (let i = 0; i < 16; i++) {
      // V2 layout first; on decode failure try the fast-twin 7-field layout;
      // only a revert in BOTH means the index is out of range.
      let st8: St8 | null = null;
      let st7: St7 | null = null;
      try {
        st8 = (await client.readContract({
          address: addr,
          abi: billAbi,
          functionName: "settlements",
          args: [BigInt(i)],
        })) as unknown as St8;
      } catch {
        try {
          st7 = (await client.readContract({
            address: addr,
            abi: settlements7Abi,
            functionName: "settlements",
            args: [BigInt(i)],
          })) as unknown as St7;
        } catch {
          break; // neither variant answers: end of array
        }
      }
      // payouts accessor is OPTIONAL per variant: a failed read keeps the row.
      let payouts: readonly bigint[] = [];
      try {
        payouts = (await client.readContract({
          address: addr,
          abi: billAbi,
          functionName: "settlementPayouts",
          args: [BigInt(i)],
        })) as readonly bigint[];
      } catch {
        /* variant without the accessor - state row stays honest */
      }
      if (st7) {
        settlements.push({
          id: i,
          total_amount: st7[0].toString(),
          payouts: payouts.map((p) => p.toString()),
          settled_at: Number(st7[1]),
          initiated_at: Number(st7[2]),
          fully_confirmed_at: Number(st7[5]),
          expected_mask: st7[3].toString(),
          confirmed_mask: st7[4].toString(),
          claimed_mask: null, // no on-chain claim proof in this variant
          refunded: st7[6],
        });
      } else if (st8) {
        settlements.push({
          id: i,
          total_amount: st8[0].toString(),
          payouts: payouts.map((p) => p.toString()),
          settled_at: Number(st8[1]),
          initiated_at: Number(st8[2]),
          fully_confirmed_at: Number(st8[6]),
          expected_mask: st8[3].toString(),
          confirmed_mask: st8[4].toString(),
          claimed_mask: st8[5].toString(),
          refunded: st8[7],
        });
      }
    }

    // Preferred: real event rows via <=100-block chunked eth_getLogs over a
    // bounded recent window (skipped for status/grants callers that never read
    // events, and timeout-bounded so public RPC caps can never stall the UI).
    let events: ChainFeedEvent[] = [];
    if (includeLogs && LOG_WINDOW > BigInt(0)) {
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        const maxWin = MAX_LOG_CHUNK * BigInt(MAX_LOG_CHUNKS);
        const boundedWin = LOG_WINDOW > maxWin ? maxWin : LOG_WINDOW;
        const from = asOf > boundedWin ? asOf - boundedWin + BigInt(1) : BigInt(0);
        const ranges: Array<[bigint, bigint]> = [];
        for (let cur = from; cur <= asOf && ranges.length < MAX_LOG_CHUNKS; cur += MAX_LOG_CHUNK) {
          const hi = cur + MAX_LOG_CHUNK - BigInt(1) < asOf ? cur + MAX_LOG_CHUNK - BigInt(1) : asOf;
          ranges.push([cur, hi]);
        }
        const chunkResults = await Promise.race([
          Promise.all(
            ranges.map(([fromBlock, toBlock]) =>
              client.getLogs({ address: addr, fromBlock, toBlock }).catch(() => []),
            ),
          ),
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), LOGS_TIMEOUT_MS);
          }),
        ]);
        const logs = chunkResults ? chunkResults.flat() : [];
        for (const log of logs) {
          try {
            const parsed = decodeEventLog({
              abi: billAbi,
              data: log.data,
              topics: log.topics,
            });
            const a = parsed.args as Record<string, unknown>;
            events.push({
              event: parsed.eventName,
              block: Number(log.blockNumber),
              seat_id: a.seatId != null ? Number(a.seatId) : null,
              amount: a.amount != null ? String(a.amount) : null,
              tx_hash: log.transactionHash,
            });
          } catch {
            /* foreign/non-ABI event - skip, never guess */
          }
        }
      } catch {
        /* getLogs unavailable on this provider - fall through to state synthesis */
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    }

    // Synthesized-from-state rows: honest "as of" block, same names the
    // billLifecycle derivation expects. Only what the storage PROVES.
    // FIX (Flux audit item 1, CTA defect): a fully-settled bill has drained
    // escrow to 0, but settlements existing PROVES funding necessarily
    // happened - synthesize EscrowFunded from existence, not from balance.
    if (events.length === 0) {
      events = synthesizeFeed(escrowBalance, settlements, Number(asOf));
    }

    return {
      core: {
        owner,
        router,
        token,
        escrow_balance: escrowBalance.toString(),
        total_expenses: totalExpenses.toString(),
        active_seats: Number(activeSeatCount),
        seat_count: seats.length,
      },
      seats,
      settlements,
      events,
      source: "chain",
      as_of_block: Number(asOf),
    };
  } catch (err) {
    if (err instanceof ChainBillNotFoundError) throw err;
    throw new Error(sanitizeRpcError(err));
  }
}

export type ExpiredRescueChainProbe = {
  found: boolean;
  hasPulledRefund: boolean;
  paidTotal: bigint;
  block: number | null;
  txHash: string | null;
};

const EXPIRED_RESCUE_TOPIC = keccak256(
  toBytes("ExpiredRescueCompleted(address,uint256)"),
);
const PULLED_REFUNDED_TOPIC = keccak256(
  toBytes("PulledRefunded(address,uint256)"),
);
const RESCUE_SCAN_MAX_CHUNKS = 120; // <= 12,000 blocks back (~6.7h on World Chain)
const RESCUE_SCAN_WAVE = 4;
const RESCUE_SCAN_BUDGET_MS = 1800;
const RESCUE_MEMO_TTL_MS = 5 * 60 * 1000;

const expiredRescueMemo = new Map<
  string,
  { at: number; value: ExpiredRescueChainProbe }
>();

export function clearExpiredRescueMemo(bill?: string): void {
  if (!bill) {
    expiredRescueMemo.clear();
    return;
  }
  expiredRescueMemo.delete(bill.toLowerCase());
}

/**
 * Bounded newest-first <=100-block chunk scan for PulledRefunded /
 * ExpiredRescueCompleted when a bill reads escrow=0 & settlements=[] and the
 * stale snapshot has not yet caught up with an expired self-rescue.
 */
export async function findExpiredRescueOnChain(
  bill: Address,
  asOfBlock: number,
  snapAsOfBlock?: number | null,
): Promise<ExpiredRescueChainProbe> {
  const empty: ExpiredRescueChainProbe = {
    found: false,
    hasPulledRefund: false,
    paidTotal: BigInt(0),
    block: null,
    txHash: null,
  };
  const key = bill.toLowerCase();
  const cached = expiredRescueMemo.get(key);
  if (cached && Date.now() - cached.at < RESCUE_MEMO_TTL_MS) {
    return cached.value;
  }
  if (!Number.isFinite(asOfBlock) || asOfBlock <= 0) return empty;

  const chunkSpan = Number(MAX_LOG_CHUNK); // 100
  const maxWin = chunkSpan * RESCUE_SCAN_MAX_CHUNKS;
  const floorFromSnap =
    snapAsOfBlock != null &&
    Number.isFinite(snapAsOfBlock) &&
    snapAsOfBlock > 0 &&
    asOfBlock - snapAsOfBlock < maxWin
      ? Math.max(0, snapAsOfBlock - 50)
      : Math.max(0, asOfBlock - maxWin);

  const chunks: Array<[number, number]> = [];
  for (
    let hi = asOfBlock;
    hi >= floorFromSnap && chunks.length < RESCUE_SCAN_MAX_CHUNKS;
    hi -= chunkSpan
  ) {
    const lo = Math.max(floorFromSnap, hi - chunkSpan + 1);
    chunks.push([lo, hi]);
  }
  if (chunks.length === 0) return empty;

  const client = chainClient();
  const startedAt = Date.now();
  let found = false;
  let hasPulledRefund = false;
  let paidTotal = BigInt(0);
  let foundBlock: number | null = null;
  let txHash: string | null = null;

  try {
    for (let i = 0; i < chunks.length; i += RESCUE_SCAN_WAVE) {
      const elapsed = Date.now() - startedAt;
      if (elapsed >= RESCUE_SCAN_BUDGET_MS) break;
      const wave = chunks.slice(i, i + RESCUE_SCAN_WAVE);
      const remainingMs = Math.max(50, RESCUE_SCAN_BUDGET_MS - elapsed);
      let timer: ReturnType<typeof setTimeout> | null = null;
      const waveRes = await Promise.race([
        Promise.all(
          wave.map(([lo, hi]) =>
            client
              .request({
                method: "eth_getLogs",
                params: [
                  {
                    address: key as Address,
                    fromBlock: `0x${lo.toString(16)}` as Hex,
                    toBlock: `0x${hi.toString(16)}` as Hex,
                    topics: [[EXPIRED_RESCUE_TOPIC, PULLED_REFUNDED_TOPIC]],
                  },
                ],
              })
              .catch(() => []),
          ),
        ),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), remainingMs);
        }),
      ]).finally(() => {
        if (timer !== null) clearTimeout(timer);
      });
      if (!waveRes) break;

      const rawLogs = waveRes.flat() as Array<{
        data?: Hex;
        topics?: Hex[];
        blockNumber?: string | bigint;
        transactionHash?: string;
      }>;
      for (const lg of rawLogs) {
        if (!lg?.topics || lg.topics.length === 0 || lg.data == null) continue;
        try {
          const parsed = decodeEventLog({
            abi: billAbi,
            data: lg.data,
            topics: lg.topics as [Hex, ...Hex[]],
          });
          const args = parsed.args as Record<string, unknown>;
          const blk = lg.blockNumber != null ? Number(lg.blockNumber) : null;
          if (parsed.eventName === "PulledRefunded") {
            found = true;
            hasPulledRefund = true;
            if (foundBlock === null && blk !== null) foundBlock = blk;
            if (txHash === null && lg.transactionHash) txHash = lg.transactionHash;
          } else if (parsed.eventName === "ExpiredRescueCompleted") {
            found = true;
            const paid = BigInt((args.totalPaid as bigint | number | string | undefined) ?? 0);
            if (paid > paidTotal) paidTotal = paid;
            if (foundBlock === null && blk !== null) foundBlock = blk;
            if (txHash === null && lg.transactionHash) txHash = lg.transactionHash;
          }
        } catch {
          /* ignore non-matching log */
        }
      }
      if (found) break;
    }
  } catch {
    return empty;
  }

  if (!found) return empty;
  const result: ExpiredRescueChainProbe = {
    found: true,
    hasPulledRefund,
    paidTotal,
    block: foundBlock,
    txHash,
  };
  expiredRescueMemo.set(key, { at: Date.now(), value: result });
  return result;
}

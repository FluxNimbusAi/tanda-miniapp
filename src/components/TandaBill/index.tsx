"use client";

// Tanda W8 shell — STAGED CONTRACT LANE (rehearsal, zero real money).
// Provenance: tanda-sync @6c48e48; binding rules from
// HARLEY_W8_FRONTEND_DELTA_20261116 (courier lane):
//  - settlements() is a 7-POSITIONAL-OUTPUT tuple (V1 3-output arity = stale-binding trap)
//  - per-seat payouts MUST come from settlementPayouts(settlementId) (struct getter
//    omits the dynamic array member)
//  - factory surface: createBill / implementation / isBill
//  - refundSettlement(id) is the bounded escape hatch
//  - two eras: factory clones (isBill true) vs legacy direct (e.g. W5 0x8644…b12)
// W10 slice: ALL bill writes route through factory.callBill (billAction helper) —
// clones are never targets (MiniKit invalid_contract gate). P0.3 badge feed reads
// /api/seat-grants (read-only indexer view; absent table = neutral chips).
// P0.3 badge UI slice (t_d1c1cf68): per-seat <SeatBadge> with three visually
// distinct states resolved purely from the exposed feed via lib/seatVerification.
import FactoryABI from "@/abi/TandaBillFactory.json";
import RouterABI from "@/abi/TandaRouter.json";
import { CHAIN, VIEM_CHAIN } from "@/config/chainProfile";
import BillABI from "@/abi/TandaBillV2.json";
import BillV1ABI from "@/abi/TandaBillV1.json";
import { PostConfirmRotationFlag, SeatBadge } from "@/components/SeatBadge";
import { Verify } from "@/components/Verify";
import { isWorldAppRuntime } from "@/lib/worldAppRuntime";
import {
  SEAT_JOIN_ACTION,
  pendingOnChainGrants,
  type GrantFeed,
} from "@/lib/seatJoin";
import {
  identityLabel,
  labelFor,
  namesFromSeats,
  type NamesByWallet,
} from "@/lib/identityDisplay";
import { InvitePanel } from "@/components/InvitePanel";
import {
  lookupUsernamesForWallets,
  parseSeatTokens,
  resolveWalletsForHandles,
} from "@/lib/worldUsernames";
import { SettlementVectorTable } from "@/components/SettlementVector";
import { NudgeCountdown } from "@/components/NudgeCountdown";
import { EmptyState } from "@/components/EmptyState";
import { nudgeStatus } from "@/lib/nudgeStatus";
import {
  buildSettlementVector,
  type SettlementVector,
} from "@/lib/settlementVector";
import { TANDA } from "@/config/tanda";
// PHASE 2A §3.1/§3.5: canonical formatter (formatUnits at bill.decimals) +
// the write-lane facade. Router lane = static TandaRouter + conditional
// Permit2 bundle with the SC2 clear leg; lane-dark = byte-identical factory
// encoders the merged goldens pin (deploy stamp flips NEXT_PUBLIC_TANDA_ROUTER_480).
import {
  billDecimals,
  billTokenLabel,
  fixedAmount,
  parseTokenAmount,
} from "@/lib/tokenFormat";
import { laneAction, laneCreateBill, laneDeposit } from "@/lib/routerWrite";
import { TxFlightStrip } from "@/components/TxFlightStrip";
import { parseWeb3AddressInput } from "@/lib/web3Address";
import { PERMIT2, TANDA_ROUTER, isRouterLane, tokensForChain } from "@/config/router2a";
import { stuckMessage, successCaption } from "@/lib/userOpStatus";
import { DEAD_END_COPY, classifySendOpsError } from "@/lib/deadEnds";
import { useUserOpStatus } from "@/lib/useUserOpStatus";
import { narrateTxError } from "@/lib/txErrorNarrator";
import { sendOps, type WriteOp } from "@/lib/world/hooks";
import { registerSeatSurface } from "@/lib/implSurface";
import {
  billAction,
  maskBit,
  type SeatRow,
} from "@/lib/billActions";
import {
  ConfirmPreview,
  type IntentSummary,
} from "@/components/ConfirmPreview";
import {
  flagToVerification,
  resolveSeatVerification,
  verificationToFlag,
  type SeatGrantsFeed,
} from "@/lib/seatVerification";
import {
  computePostConfirmRotations,
  type RotationEventLite,
} from "@/lib/rotationAnomaly";
import { Button, LiveFeedback } from "@worldcoin/mini-apps-ui-kit-react";
import { MiniKit } from "@worldcoin/minikit-js";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  createPublicClient,
  stringToHex,
  formatUnits,
  getAddress,
  http,
  isAddress,
  type Address,
  decodeFunctionData,
  type Abi,
} from "viem";

type Era = "factory-w10" | "factory-v2" | "legacy" | "unknown";

const ZERO: Address = "0x0000000000000000000000000000000000000000";


const publicClient = createPublicClient({
  // #241: the wallet-facing chain object follows the profile — mainnet chain
  // metadata on 480 builds, rehearsal otherwise. Never silent, never stale.
  // #247 BUNDLE-CLEAN: VIEM_CHAIN resolves the lane through a compile-FOLDABLE
  // env test inside config/chainProfile.ts. The old inline ternary keyed on
  // CHAIN.isMainnet was a runtime property read (no dead-code elimination), so
  // viem's inactive chain record — its rpc URL, id and flag set — shipped in
  // every env=480 chunk. Same profile values, foldable selection.
  chain: VIEM_CHAIN,
  // WAVE V1-B (slice 3-1): browser reads shielded behind the same-origin
  // read-only proxy; server keeps the direct lane RPC.
  transport:
    typeof window !== "undefined"
      ? http("/api/chain-read")
      : http(TANDA.rpcUrl),
});

type BillSnapshot = {
  era: Era;
  token: Address;
  window: bigint;
  maxHold: bigint;
  escrow: bigint;
  seatCount: bigint;
  lastSettlement: string;
  initiatedAt: bigint;
  settledAt: bigint;
  confirmedMask: bigint;
  claimedMask: bigint;
  settlementTotal: bigint;
  expectedMask: bigint;
  fullyConfirmedAt: bigint;
  refunded: boolean;
  owner: Address;
  router: Address;
};

/**
 * Bill status probe with era detection (MANDATORY branch, per Harley W8 delta
 * + Flux directive): factory clone (isBill true) binds V2 ABI — settlements()
 * 7-tuple + per-seat settlementPayouts(); legacy W5 direct (isBill false) binds
 * V1 ABI — settlements() 3-output (totalAmount, settledAt, initiatedAt), NO
 * MAX_HOLD/settlementPayouts on that lineage. WINDOW anchor is era-dependent
 * (source-verified @275f116): V2 execute gates on fullyConfirmedAt+WINDOW
 * (TandaBillV2.sol L260) with initiatedAt+MAX_HOLD as refund escape (L288);
 * V1 gates on initiatedAt+WINDOW (c2066c1 L208). The W5 stale comment "after
 * the last confirmation" (L149) is prose, not code.
 */
async function probeBill(bill: Address): Promise<BillSnapshot> {
  const blank: BillSnapshot = {
    era: "unknown",
    token: ZERO,
    window: BigInt(0),
    maxHold: BigInt(0),
    escrow: BigInt(0),
    seatCount: BigInt(0),
    lastSettlement: "no code at address",
    initiatedAt: BigInt(0),
    settledAt: BigInt(0),
    confirmedMask: BigInt(0),
    claimedMask: BigInt(0),
    settlementTotal: BigInt(0),
    expectedMask: BigInt(0),
    fullyConfirmedAt: BigInt(0),
    refunded: false,
    owner: ZERO,
    router: ZERO,
  };
  const code = await publicClient.getCode({ address: bill });
  if (!code || code === "0x") return blank;
  // W10 multi-factory era detect: whichever KNOWN_FACTORY registered the clone
  // decides lineage; a readable factory() getter on the bill marks the
  // rotate-capable forwarder era (pre-W10 clones revert it -> factory-v2).
  let mintedBy: Address | null = null;
  const isClone = code.length === 92; // EIP-1167 runtime = 45 B (0x + 90 hex)
  for (let attempt = 0; attempt < (isClone ? 4 : 1) && !mintedBy; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1200)); // replica-lag guard: a bill minted seconds ago may read isBill=false on stale replicas
    for (const f of TANDA.knownFactories) {
      const isB = await publicClient
        .readContract({
          address: f,
          abi: FactoryABI,
          functionName: "isBill",
          args: [bill],
        })
        .catch(() => false);
      if (isB) {
        mintedBy = f;
        break;
      }
    }
  }
  let rotationCapable = false;
  if (mintedBy) {
    rotationCapable = await publicClient
      .readContract({ address: bill, abi: BillABI, functionName: "factory" })
      .then(() => true)
      .catch(() => false);
  }
  const isFactoryBill = mintedBy !== null;
  const era: Era = !isFactoryBill
    ? "legacy"
    : rotationCapable
      ? "factory-w10"
      : "factory-v2";
  const abi = isFactoryBill ? BillABI : BillV1ABI;
  const read = <T,>(fn: string, args: readonly unknown[] = []): Promise<T> =>
    publicClient.readContract({
      address: bill,
      abi,
      functionName: fn,
      args,
    } as unknown as Parameters<
      typeof publicClient.readContract
    >[0]) as Promise<T>;
  const snap: BillSnapshot = { ...blank, era };
  snap.token = await read<Address>("token");
  snap.window = await read<bigint>("SETTLEMENT_WINDOW");
  snap.escrow = await read<bigint>("escrowBalance");
  snap.seatCount = await read<bigint>("activeSeatCount");
  const total = await read<bigint>("totalExpenses");
  snap.lastSettlement = `expenses=${total} (none initiated)`;
  if (isFactoryBill) {
    snap.maxHold = await read<bigint>("MAX_HOLD");
    snap.owner = await read<Address>("owner");
    const rawRouter = await read<unknown>("router").catch(() => ZERO);
    snap.router =
      typeof rawRouter === "string" && isAddress(rawRouter)
        ? getAddress(rawRouter)
        : ZERO;
    try {
      // TandaBillV2 ABI returns 8 outputs:
      //   [totalAmount, settledAt, initiatedAt, expectedMask, confirmedMask, claimedMask, fullyConfirmedAt, refunded]
      // Fast-twin / 7-tuple mocks omit claimedMask:
      //   [totalAmount, settledAt, initiatedAt, expectedMask, confirmedMask, fullyConfirmedAt, refunded]
      const s = await read<readonly unknown[]>("settlements", [0]);
      const payouts = await read<bigint[]>("settlementPayouts", [0]);
      const is8Tuple = s.length >= 8;
      const fullyConfirmedAt = (is8Tuple ? s[6] : s[5]) as bigint;
      const refundedFlag = Boolean(is8Tuple ? s[7] : s[6]);
      snap.settledAt = s[1] as bigint;
      snap.initiatedAt = s[2] as bigint;
      snap.confirmedMask = s[4] as bigint;
      snap.claimedMask = is8Tuple ? (s[5] as bigint) : BigInt(0);
      snap.settlementTotal = s[0] as bigint;
      snap.expectedMask = s[3] as bigint;
      snap.fullyConfirmedAt = fullyConfirmedAt;
      snap.refunded = refundedFlag;
      snap.lastSettlement =
        `set#0 ${is8Tuple ? "8" : "7"}-tuple total=${s[0]} initiatedAt=${s[2]} fullyConfirmedAt=${fullyConfirmedAt} ` +
        `(V2 execute gate=fullyConfirmedAt+WINDOW; refund escape=initiatedAt+MAX_HOLD; settled=${s[1]}) ` +
        `mask=${s[4]}/${s[3]} refunded=${refundedFlag} payouts=${payouts.length}`;
    } catch {
      /* no settlements yet */
    }
  } else {
    // W5 era: 3 outputs only — payouts never existed, MAX_HOLD absent (escape
    // hatch is V2-only). V1 execute gate = initiatedAt + WINDOW (no fullyConfirmedAt).
    try {
      const s = await read<[bigint, bigint, bigint]>("settlements", [0]);
      snap.settledAt = s[1];
      snap.initiatedAt = s[2];
      snap.lastSettlement = `set#0 LEGACY 3-tuple total=${s[0]} settledAt=${s[1]} initiatedAt=${s[2]} (V1 execute gate=initiatedAt+WINDOW)`;
    } catch {
      /* no settlements yet */
    }
  }
  return snap;
}

/** P0.3 badge layer: fold /api/seat-grants state into seat rows. Any feed
 *  failure (down route, bad JSON, missing table) leaves rows neutral —
 *  never blanks or crashes the roster (resolveSeatVerification can't throw). */
async function loadBadges(bill: Address, rows: SeatRow[]): Promise<SeatRow[]> {
  try {
    const res = await fetch(`/api/seat-grants?bill=${bill}`);
    if (!res.ok) return rows;
    const body = (await res.json().catch(() => null)) as SeatGrantsFeed;
    return rows.map((r) => ({
      ...r,
      verified: verificationToFlag(resolveSeatVerification(body, r.wallet)),
    }));
  } catch {
    /* badge feed down: neutral chips, roster stays live */
    return rows;
  }
}

/** C2 ruling addendum (t_96389deb, Option A): SeatWalletRotated logs folded
 *  through the pure resolver -> seat ids rotated AFTER full confirmation while
 *  in confirmedMask. Event-derived ONLY (ordering fact, zero state mutation).
 *  Any feed failure -> empty set: neutral chips, roster never blanks. */
async function loadAnomalyFlags(
  bill: Address,
  snap: BillSnapshot,
): Promise<Set<number>> {
  if (snap.era === "unknown" || snap.era === "legacy") return new Set();
  if (snap.fullyConfirmedAt <= BigInt(0)) return new Set();
  try {
    const res = await fetch(
      `/api/settlements?bill=${encodeURIComponent(bill)}&page=1`,
      { cache: "no-store" },
    );
    if (!res.ok) return new Set();
    const feed = (await res.json().catch(() => null)) as {
      events?: Array<{
        event?: string;
        seat_id?: number | string;
        block_timestamp?: number;
      }>;
    } | null;
    const events: RotationEventLite[] = [];
    for (const ev of feed?.events ?? []) {
      if (ev.event !== "SeatWalletRotated") continue;
      const seatId = Number(ev.seat_id ?? -1);
      if (!Number.isInteger(seatId) || seatId < 0) continue;
      events.push({
        seatId,
        blockTimestamp: Number(ev.block_timestamp ?? 0),
      });
    }
    return computePostConfirmRotations(events, {
      confirmedMask: snap.confirmedMask,
      fullyConfirmedAt: snap.fullyConfirmedAt,
    });
  } catch {
    /* event feed down: no flags, roster stays live */
    return new Set();
  }
}

/** Active seat roster via seats(i) walk (swap-pop removal keeps indices dense;
 *  seatIdOf maps wallet -> index; confirmed bit from settlement mask). */
async function fetchSeatRows(
  bill: Address,
  snap: BillSnapshot,
): Promise<SeatRow[]> {
  if (snap.era === "unknown" || snap.era === "legacy") return [];
  const rows: SeatRow[] = [];
  const count = Number(snap.seatCount);
  // C2 addendum: fold event-derived anomaly flags (independent of the seat walk).
  const anomalies = await loadAnomalyFlags(bill, snap);
  for (let i = 0; i < count && i < 64; i++) {
    try {
      // Loose-typed read path (artifact JSON is not const-inferred); avoids any.
      const loose = publicClient.readContract as unknown as (p: {
        address: Address;
        abi: unknown;
        functionName: string;
        args: readonly unknown[];
      }) => Promise<unknown>;
      const s = await loose({
        address: bill,
        abi: BillABI,
        functionName: "seats",
        args: [BigInt(i)],
      });
      const arr = Array.isArray(s)
        ? s
        : Object.values((s ?? {}) as Record<string, unknown>);
      const wallet = String(arr[0]) as Address;
      const active = Boolean(arr[2]);
      if (!active) continue;
      rows.push({
        seatId: i,
        wallet,
        active: true,
        confirmed: maskBit(snap.confirmedMask, i),
        postConfirmRotation: anomalies.has(i),
        verified: null,
      });
    } catch {
      /* read failure on one seat never blanks the roster */
    }
  }
  // P0.3 badges: read-only grants view. indexed=true -> ungranted wallets are
  // explicitly "unverified"; feed absent -> every row stays neutral (null).
  // W2.5-4: fold @handle chips from the read-only World username service
  // (usernames.worldcoin.org, GET-only per charter). Fail-soft exactly like
  // loadBadges: any resolution error leaves rows as the chain produced them.
  let rowsWithHandles = rows;
  try {
    const byWallet = await lookupUsernamesForWallets(rows.map((r) => r.wallet));
    rowsWithHandles = rows.map((r) => {
      const rec = byWallet.get(r.wallet.toLowerCase());
      return rec ? { ...r, username: rec.username } : r;
    });
  } catch {
    /* username service down: wallets-only chips, roster stays live */
  }
  return loadBadges(bill, rowsWithHandles);
}

const Badge = ({ seat, mine }: { seat: SeatRow; mine: boolean }) => (
  <span className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-xs">
    <span className="break-all">
      #{seat.seatId} {identityLabel(seat.wallet, seat.username)}
      {mine && <b className="ml-1">(me)</b>}
    </span>
    <span className="flex shrink-0 gap-1">
      {seat.confirmed && (
        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-600">
          ✓ confirmed
        </span>
      )}
      {/* P0.3: one World ID verification badge per seat (t_d1c1cf68). */}
      <SeatBadge status={flagToVerification(seat.verified)} />
      {/* C2 addendum (t_96389deb): post-confirm rotation anomaly chip, event-derived. */}
      {seat.postConfirmRotation && <PostConfirmRotationFlag />}
    </span>
  </span>
);

export const TandaBill = ({
  // W2.5-4 (t_edd4a5e9): invite deep-link pre-probe. The /bill/{address}
  // landing route mounts the SAME shell and auto-probes the bill read-only;
  // home omits the prop and behaves exactly as before.
  initialBill,
  hidePromo = false,
}: { initialBill?: Address; hidePromo?: boolean } = {}) => {
  const [seatInput, setSeatInput] = useState("");
  const [billInput, setBillInput] = useState("");
  const [rotateInput, setRotateInput] = useState("");
  const [state, setState] = useState<"idle" | "pending" | "success" | "failed">(
    "idle",
  );
  const [actionLabel, setActionLabel] = useState("");
  // W2.5-5: the ONE lifecycle owner. sendAction/onClickCreateBill hand it
  // the userOpHash; it drives pending -> mined -> indexed (+terminal
  // failure naming the stuck stage + retry). See lib/useUserOpStatus.ts.
  const lifecycle = useUserOpStatus();
  const handledSeqRef = useRef(0);
  const [status, setStatus] = useState<string>("");
  const [rawDebug, setRawDebug] = useState("");
  const [billAddr, setBillAddr] = useState<Address | null>(null);
  // BS-4.1: empty-state gate — a brand-new user sees the pull-to-first-value
  // screen; one tap reveals the create form (spec §5: create in ≤3 taps).
  const [createRevealed, setCreateRevealed] = useState(false);
  // WORLD-CLASS AUDIT (owner 12-04): /bill/[address] is a public receipt page.
  // The create/probe console is engineering scaffolding — it renders only when
  // the URL carries ?dev (client-revealed, SSR-safe conservative default).
  const [devMode, setDevMode] = useState(false);
  useEffect(() => {
    setDevMode(new URLSearchParams(window.location.search).has("dev"));
  }, []);
  // APP-1: the New tab lands on /home?intent=create — reveal the form at once
  // (spec §5 create-in-<=3-taps; from a tab tap it is now ONE).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("intent") === "create")
      setCreateRevealed(true);
  }, []);
  const [snap, setSnap] = useState<BillSnapshot | null>(null);
  const [seats, setSeats] = useState<SeatRow[]>([]);
  // BRIDGE-2 (t_a9f67ed4): portal-verified grants awaiting the on-chain burn.
  const [grantFeed, setGrantFeed] = useState<GrantFeed | null>(null);
  // KAIZEN-9 (t_5dbc6910) display law: pending-burn rows are authenticated
  // humans (seat_grants feed). Resolve their @handles fail-soft: undefined
  // until the first lookup lands, service-down keeps short addresses — the
  // burn list NEVER blanks and NEVER gates on the username service.
  const [burnNames, setBurnNames] = useState<NamesByWallet | undefined>(
    undefined,
  );
  useEffect(() => {
    if (!billAddr || !grantFeed) {
      setBurnNames(undefined);
      return;
    }
    const wallets = pendingOnChainGrants(grantFeed, seats, billAddr).map(
      (pb) => pb.wallet,
    );
    if (wallets.length === 0) {
      setBurnNames(new Map());
      return;
    }
    let live = true;
    void lookupUsernamesForWallets(wallets)
      .then((byWallet) => {
        if (!live) return;
        setBurnNames(
          namesFromSeats(
            [...byWallet.entries()].map(([wallet, rec]) => ({
              wallet,
              username: rec.username,
            })),
          ),
        );
      })
      .catch(() => {
        /* username service down: short addresses, burn lane stays live */
      });
    return () => {
      live = false;
    };
  }, [billAddr, grantFeed, seats]);
  const [nowSec, setNowSec] = useState(0);
  const [expenseAmt, setExpenseAmt] = useState("");
  const [fundAmt, setFundAmt] = useState("");
  // VISUAL-B — pending signature awaiting explicit preview confirmation.
  // S29B-3-FIX (P1): an intent is a LIST of ops — the fund lane ships the
  // whole 3-leg Permit2 batch as ONE userOp sheet (PR #236 doctrine; the
  // legacy two-op approve chain is retired along with its parked amount).
  const [intent, setIntent] = useState<{
    label: string;
    ops: WriteOp[];
    amount?: bigint;
  } | null>(null);
  const intentSummary = (i: {
    label: string;
    ops: WriteOp[];
    amount?: bigint;
  }): IntentSummary => {
    let amount: string | undefined;
    if (i.amount !== undefined && i.amount > BigInt(0)) {
      // PHASE 2A §3.5: the preview figures at the bill's own decimals.
      amount = formatUnits(i.amount, billDecimals(snap));
    } else {
      try {
        const last = i.ops[i.ops.length - 1];
        const outer = decodeFunctionData({
          abi: FactoryABI as unknown as Abi,
          data: last.data as `0x${string}`,
        });
        if (outer.functionName === "callBill") {
          const inn = decodeFunctionData({
            abi: BillABI as unknown as Abi,
            data: (outer.args as [Address, `0x${string}`])[1],
          });
          if (
            inn.functionName === "fundEscrowFromPermit2" ||
            inn.functionName === "fundEscrow" ||
            inn.functionName === "addExpense"
          ) {
            const big = (inn.args as readonly unknown[])[0];
            if (typeof big === "bigint" && big > BigInt(0))
              amount = formatUnits(big, billDecimals(snap));
          }
        }
      } catch {
        /* best-effort decode; the verb line still describes the intent */
      }
      if (amount === undefined) {
        // PHASE 2A router lane: a fund intent ships as a Permit2 bundle —
        // find the router.fundFrom leg and name its exact amount.
        for (const o of i.ops) {
          try {
            const d = decodeFunctionData({
              abi: RouterABI as unknown as Abi,
              data: o.data as `0x${string}`,
            });
            if (d.functionName === "fundFrom") {
              const big = (d.args as readonly unknown[])[2];
              if (typeof big === "bigint" && big > BigInt(0)) {
                amount = formatUnits(big, billDecimals(snap));
                break;
              }
            }
          } catch {
            /* not a router verb — next leg */
          }
        }
      }
    }
    // PHASE 2A: for a Permit2 bundle the named contract is the ROUTER leg
    // (the action), not the trailing clear leg's PERMIT2 singleton.
    const actionTarget =
      i.ops.find((o) => TANDA_ROUTER !== null && o.to === TANDA_ROUTER)?.to ??
      i.ops[i.ops.length - 1].to;
    return {
      fn: i.label,
      amount,
      target: actionTarget,
      token: billTokenLabel(snap),
    };
  };
  const onConfirmSign = () => {
    if (!intent) return;
    const i = intent;
    setIntent(null);
    void dispatchAction(i);
  };
  const onCancelSign = () => {
    setIntent(null);
    setStatus("Sign cancelled. Nothing was sent.");
  };
  // P0.3 badge refresh: latest rows outside render + busy flag for the button.
  const seatsRef = useRef<SeatRow[]>([]);
  const [badgeBusy, setBadgeBusy] = useState(false);

  const session = useSession();
  // S29B-3-FIX (P1): registerSeat is NOT on the live impl (0x3683cfe0 is
  // pre-#182). The burn lane opens only when the deployed runtime keccak is
  // an explicit REGISTER_SEAT_READY_IMPLS pin; until then the panel shows an
  // honest gated label instead of promising a reverting selector.
  const [burnSurface, setBurnSurface] = useState<"unknown" | "ready" | "stale">(
    "unknown",
  );
  useEffect(() => {
    let live = true;
    void registerSeatSurface().then((v) => live && setBurnSurface(v));
    return () => {
      live = false;
    };
  }, []);

  // BRIDGE-2 entrance gate (Flux COMMAND 2026-11-24): the panel stays dark
  // until the static factory address lands in the portal's Contract
  // Entrypoints ([HUMAN_GATE] @d3b0m3n) - MiniKit would otherwise reject
  // registerSeat userops with invalid_contract in a real World App session.
  const SEAT_BURN_ENABLED = process.env.NEXT_PUBLIC_SEAT_BURN === "1";

  const myWallet = (
    session.data?.user as { walletAddress?: string } | undefined
  )?.walletAddress?.toLowerCase() as Address | undefined;
  const mySeat = seats.find((s) => s.wallet.toLowerCase() === myWallet);

  const refresh = async (bill: Address) => {
    const [p, billStatus] = await Promise.all([
      probeBill(bill),
      fetch(`/api/bill-status?bill=${encodeURIComponent(bill)}`, {
        cache: "no-store",
      })
        .then((r) =>
          r.ok
            ? (r.json() as Promise<{
                state?: string;
                refunded?: boolean;
                settled?: boolean;
              }>)
            : null,
        )
        .catch(() => null),
    ]);
    if (billStatus?.refunded === true || billStatus?.state === "refunded") {
      p.refunded = true;
    }
    const [rows, block] = await Promise.all([
      fetchSeatRows(bill, p),
      publicClient.getBlock().catch(() => null),
    ]);
    setSnap(p);
    seatsRef.current = rows;
    setSeats(rows);
    if (block) setNowSec(Number(block.timestamp));
    return p;
  };

  // P0.3: badge-only refresh — refetches /api/seat-grants for the probed
  // bill without re-reading chain state; used to flip badges live after a
  // World ID verification lands in the grant index.
  const doRefreshBadges = async () => {
    if (!billAddr) return;
    setBadgeBusy(true);
    try {
      const updated = await loadBadges(billAddr, seatsRef.current);
      seatsRef.current = updated;
      setSeats(updated);
    } finally {
      setBadgeBusy(false);
    }
  };

  const didDeepLink = useRef(false);
  useEffect(() => {
    // W2.5-4: invite-landing auto-probe. Single-shot (StrictMode-safe),
    // read-only lane — every write still requires the normal in-app gates.
    if (!initialBill || didDeepLink.current) return;
    didDeepLink.current = true;
    setBillAddr(initialBill);
    void (async () => {
      setStatus("Opening your bill…");
      try {
        const probed = await refresh(initialBill);
        // Audit item 1 (Flux ruling): a settled/refunded bill must show its
        // terminal outcome, never a perpetual "probing" or live-census state.
        let settled = probed.settledAt > BigInt(0);
        if (!settled && !probed.refunded) {
          try {
            const f = await fetch(`/api/settlements?bill=${initialBill}&page=1`, {
              cache: "no-store",
            }).then((r) => (r.ok ? r.json() : null));
            settled = (f?.settlements?.length ?? 0) > 0;
          } catch {
            /* status stays outcome-less, never wrong */
          }
        }
        setStatus(
          probed.refunded
            ? "Closed via 72h self-rescue ✓ — every funded share returned in full."
            : settled
              ? "Settled — payouts released on-chain"
              : "",
        );
      } catch (e) {
        setStatus(
          "This invite link did not open — the bill may live on another network, or the link is off. Nothing was sent.",
        );
        setRawDebug((e as Error).message.slice(0, 400));
      }
    })();
  }, [initialBill]);

  // W2.5-5 — lifecycle terminal handler: applies each completed op EXACTLY
  // once (handledSeqRef gates on snapshot.seq so retry() re-applies only when
  // the re-run NEWLY terminates). Failure text always NAMES the stuck stage
  // (relayer|indexer) — eternal pending is a defect with a name, never an
  // endless spinner.
  useEffect(() => {
    const s = lifecycle.snapshot;
    if (!s.terminal || s.seq <= handledSeqRef.current) return;
    handledSeqRef.current = s.seq;
    if (s.stage === "failed") {
      setState("failed");
      setStatus(stuckMessage(s));
      return;
    }
    // `indexed`, or `mined` with no indexer lane (approve class) — success.
    setState("success");
    setStatus(successCaption(actionLabel));
    if (s.billAddress) {
      const landed = s.billAddress as Address;
      setBillAddr(landed);
      void refresh(landed);
    } else if (billAddr) {
      void refresh(billAddr);
    }
    // Intentional: refresh() is re-created per render and billAddr/landed are
    // read-through of the snapshot that IS the trigger; adding them re-fires on
    // every keystroke (Kaizen t_5de0a4ab justification, 2026-11-22).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lifecycle.snapshot]);

  // W2.5-4: seats may be 0x addresses OR @handles (World usernames). Handles
  // resolve through the read-only username service into checksummed wallets
  // BEFORE the createBill userOp is built — the contract still only ever
  // receives valid addresses; the state machine is untouched.
  const resolveSeats = async (): Promise<Address[]> => {
    const { addresses, handles, invalid } = parseSeatTokens(seatInput);
    if (invalid.length)
      throw new Error(
        `seats: unrecognized token(s): ${invalid.slice(0, 3).join(", ")}`,
      );
    if (!handles.length) {
      if (!addresses.length)
        throw new Error("seats: at least one address or @handle required");
      return addresses;
    }
    const byHandle = await resolveWalletsForHandles(handles);
    const missing = handles.filter((h) => !byHandle.has(h));
    if (missing.length)
      throw new Error(
        `seats: no World username for @${missing.slice(0, 3).join(", @")}`,
      );
    return [...addresses, ...handles.map((h) => byHandle.get(h)!.address)];
  };

  // VISUAL-B (t_d3455bc6) — Phantom-class preview-before-sign gate. EVERY
  // money-path signature (incl. the S29B-3 3-leg fund batch, which rides ONE
  // userOp) surfaces a ConfirmPreview first; ops are only ever built and
  // sent on explicit confirm. Cancel sends nothing.
  const sendAction = async (label: string, ops: WriteOp[], amount?: bigint) => {
    setIntent({ label, ops, amount });
  };
  const dispatchAction = async (i: {
    label: string;
    ops: WriteOp[];
    amount?: bigint;
  }) => {
    const { label, ops } = i;
    setState("pending");
    setActionLabel(label);
    setStatus("");
    try {
      const r = await sendOps(ops, TANDA.chainId);
      if (!r.ok || !r.hash) {
        const reason = r.ok ? "not_ready" : r.reason;
        const c = DEAD_END_COPY[reason];
        setState("failed");
        setStatus(`${label}: ${c.headline} ${c.nextAction}`);
        return;
      }
      // W2.5-5: hand the hash to the lifecycle machine (pending -> mined
      // -> indexed). Bill-scoped ops pass `bill` so the indexed proof comes
      // from the settlement_events ledger; ERC-20 `approve` has no indexer
      // lane and routes to the honest by-userop no_event terminal at mined.
      lifecycle.track(
        r.hash,
        billAddr ? { bill: billAddr } : {},
      );
    } catch (err) {
      console.error(err);
      const c = classifySendOpsError(err);
      setState("failed");
      setStatus(`${label}: ${c.headline} ${c.nextAction}`);
    }
  };

  const onClickCreateBill = async () => {
    setStatus("");
    setState("pending");
    // W2.5-4: resolve @handles -> wallets first; a bad token aborts BEFORE
    // any userOp is built (no wasted signature prompt, no on-chain revert).
    let seatsList: Address[];
    try {
      seatsList = await resolveSeats();
    } catch (err) {
      setState("idle");
      setStatus((err as Error).message.slice(0, 160));
      return;
    }
    // PHASE 2A §3.5: the create write rides the single-switch lane facade.
    // Factory lane (today): the USDC-only singleton, same bytes as before.
    // Router lane (after the deploy stamp): TandaRouter.createBill(token, seats)
    // on the static entrypoint. The chain env (NEXT_PUBLIC_TANDA_CHAIN_ID) and
    // the router stamp flip together — W9 cutover law.
    const built = laneCreateBill(
      tokensForChain(TANDA.chainId)[0].address,
      seatsList,
    );
    if (!built.ops) {
      setState("idle");
      setStatus(built.error);
      return;
    }
    try {
      const r = await sendOps(built.ops, TANDA.chainId);
      if (!r.ok || !r.hash) {
        const reason = r.ok ? "not_ready" : r.reason;
        setState("failed");
        setStatus(narrateTxError(r.ok ? "not_ready" : `${reason}: ${r.detail}`));
        return;
      }
      // No `bill` yet BY DESIGN: the createBill address ARRIVES via the
      // indexed snapshot (by-userop lane -> bill_address), applied in the
      // terminal handler above — no separate decode dead-end.
      lifecycle.track(r.hash);
    } catch (err) {
      console.error(err);
      setState("failed");
      setStatus(narrateTxError((err as Error)?.message ?? String(err)));
    }
  };

  const onClickProbeBill = async () => {
    if (!isAddress(billInput)) {
      setStatus("invalid bill address");
      return;
    }
    setStatus("Reading your bill…");
    try {
      const p = await refresh(billInput as Address);
      setBillAddr(billInput as Address);
      // PHASE 2A §3.5: escrow line formats at the bill's own decimals —
      // probeBill already names the token, no more blind /1e6 (WLD 18).
      const pDec = billDecimals({ token: p.token });
      setStatus(
        `Bill is live on World Chain — ${Number(p.seatCount)} seat${Number(p.seatCount) === 1 ? "" : "s"} · ` +
          `${fixedAmount(p.escrow, pDec, 2, "—")} ${billTokenLabel({ token: p.token })} in escrow · ` +
          `confirmations close ${Math.round(Number(p.window) / 3600)}h after the last one.`,
      );
      setRawDebug(
        `era=${p.era} token=${p.token} window=${p.window}s maxHold=${p.maxHold}s ` +
          `escrow=${p.escrow} seats=${p.seatCount} | ${p.lastSettlement}`,
      );
    } catch (e) {
      setStatus(
        "We could not find a TandaBill at that address — check the link, or the network it was created on.",
      );
      setRawDebug((e as Error).message.slice(0, 400));
    }
  };

  // --- W10 action gates (mirrors frozen contract semantics; contract is truth) ---
  const forwarderEra = snap !== null && snap.era === "factory-w10";
  const initiated = snap !== null && snap.initiatedAt > BigInt(0);
  const executable =
    snap !== null &&
    forwarderEra &&
    snap.fullyConfirmedAt > BigInt(0) &&
    snap.settledAt === BigInt(0) &&
    nowSec >= Number(snap.fullyConfirmedAt + snap.window);
  const mineConfirmed = mySeat ? mySeat.confirmed : false;
  // Split-lock HINT only (C6/C7 enforced on-chain): self-rotation of a seat that
  // already confirmed while a settlement is in flight reverts until it resolves.
  const rotateLocked =
    snap !== null &&
    mineConfirmed &&
    initiated &&
    snap.settledAt === BigInt(0) &&
    !snap.refunded &&
    nowSec < Number(snap.initiatedAt + snap.maxHold);

  // P1.1b render lane (t_p11b_nudge_render): derive the nudge landing state
  // (refund/execute countdown — the exact moments N2b/N2c/N3a push about)
  // from the same probed snapshot the gates above read. No new RPC, no new
  // state, pure derivation; nowSec is 0 until the first probe lands a block
  // timestamp, so nothing renders on a cold mount.
  const nudge = snap !== null && nowSec > 0 ? nudgeStatus(snap, nowSec) : null;
  const escrowUSDC =
    snap !== null &&
    snap.era !== "unknown" &&
    snap.era !== "legacy" &&
    snap.escrow > BigInt(0)
      ? formatUnits(snap.escrow, billDecimals(snap))
          .replace(/(\.\d*?)0+$/, "$1")
          .replace(/\.$/, "")
      : undefined;
  // P1.4b: settlement payout vector (factory era only — legacy never populates
  // settlementTotal/expectedMask, so it stays null there). A build throw means
  // inputs cannot be explained faithfully -> render nothing, never a partial
  // table (contract-builder doctrine). rotationAnomaly omitted: the UI has no
  // SeatWalletRotated event feed; anomaly sentences arrive with that lane.
  let settlementVector: SettlementVector | null = null;
  if (initiated && snap !== null && snap.settlementTotal > BigInt(0)) {
    try {
      settlementVector = buildSettlementVector({
        settlementId: BigInt(0),
        totalAmount: snap.settlementTotal,
        expectedMask: snap.expectedMask,
        seats: seats.map((s) => ({ seatId: s.seatId, wallet: s.wallet })),
      });
    } catch {
      /* unfaithful inputs — omit the vector table */
    }
  }

  const doConfirm = () => {
    if (!billAddr) return;
    const built = laneAction(billAddr, "confirmSettlement", BigInt(0), snap?.router);
    if (!built.ops) {
      setStatus(built.error);
      return;
    }
    const ops = built.ops;
    void sendAction("confirmSettlement", ops);
  };
  const doExecute = () => {
    if (!billAddr) return;
    const built = laneAction(billAddr, "executeSettlement", BigInt(0), snap?.router);
    if (!built.ops) {
      setStatus(built.error);
      return;
    }
    const ops = built.ops;
    void sendAction("executeSettlement", ops);
  };
  const doRotate = () => {
    if (!billAddr || !mySeat) {
      setStatus("rotate: your seat + a valid new wallet required");
      return;
    }
    const parsed = parseWeb3AddressInput(rotateInput, CHAIN.chainId);
    if (!parsed.ok) {
      setStatus("rotate: valid World Chain address required");
      return;
    }
    if (parsed.address.toLowerCase() === mySeat.wallet.toLowerCase()) {
      setStatus("rotate: choose a different wallet address");
      return;
    }
    const a = billAction(billAddr, TANDA.factory, "rotateSeatWallet", [
      BigInt(mySeat.seatId),
      parsed.address,
    ]);
    void sendAction("rotateSeatWallet", [a]);
  };

  // --- Owner console (frozen V2 semantics; every write through billAction;
  //     the ONLY approve that ships is the fund batch leg 1: USDC -> PERMIT2) ---
  // BRIDGE-2: pull seat_grants with the bill; pending = verified + unseated.
  useEffect(() => {
    if (!billAddr) {
      setGrantFeed(null);
      return;
    }
    let live = true;
    fetch(`/api/seat-grants?bill=${encodeURIComponent(billAddr)}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((g) => live && setGrantFeed((g?.grants ?? {}) as GrantFeed))
      .catch(() => live && setGrantFeed({}));
    return () => {
      live = false;
    };
  }, [billAddr]);

  const pendingBurns =
    billAddr && grantFeed
      ? pendingOnChainGrants(grantFeed, seats, billAddr)
      : [];

  const isOwner =
    snap !== null &&
    myWallet !== undefined &&
    snap.owner.toLowerCase() === myWallet.toLowerCase();
  const parseAmt = (s: string): bigint | null => {
    // PHASE 2A §3.5: parse at the BILL's decimals — bill.decimals is the
    // truth (USDC 6 / WLD 18 on the dual-token rail). The retired comment
    // "canonical token is 6-decimal USDC (frozen)" died with the picker.
    const v = parseTokenAmount(s, billDecimals(snap));
    return v !== null && v > BigInt(0) ? v : null;
  };
  const doAddExpense = () => {
    if (!billAddr) return;
    const amt = parseAmt(expenseAmt);
    if (amt === null) {
      setStatus("expense: positive USDC amount required");
      return;
    }
    const a = billAction(billAddr, TANDA.factory, "addExpense", [amt]);
    void sendAction("addExpense", [a]);
  };
  const doFund = () => {
    if (!billAddr) return;
    const amt = parseAmt(fundAmt);
    if (amt === null) {
      setStatus("fund: positive amount required");
      return;
    }
    void (async () => {
      let ops: WriteOp[];
      try {
        // PHASE 2A §3.1: the router lane ships the CONDITIONAL Permit2
        // bundle in ONE userOp: [token.approve(PERMIT2) iff virgin] ->
        // [permit2 arm, ttl<=300] -> [router.fundFrom] -> [SC2 clear leg].
        // The pre-check reads ERC-20 allowance(wallet -> PERMIT2) on-chain;
        // an unreadable allowance fails closed toward including leg 1.
        // Factory lane (lane dark until the stamp) keeps shipping the
        // byte-identical fundEscrowBatch — PR #236 doctrine intact.
        const billToken =
          snap && snap.token !== ZERO ? snap.token : (TANDA.usdc as Address);
        let permit2Allowance: bigint | null = null;
        if (isRouterLane() && myWallet) {
          permit2Allowance = await publicClient
            .readContract({
              address: billToken,
              abi: [
                {
                  type: "function",
                  name: "allowance",
                  stateMutability: "view",
                  inputs: [
                    { name: "owner", type: "address" },
                    { name: "spender", type: "address" },
                  ],
                  outputs: [{ type: "uint256" }],
                },
              ],
              functionName: "allowance",
              args: [myWallet as Address, PERMIT2],
            })
            .catch(() => null);
        }
        const inWorldApp =
          typeof window !== "undefined" &&
          (() => {
            try {
              return Boolean(
                (window as Window & { WorldApp?: unknown }).WorldApp ||
                  (typeof MiniKit?.isInstalled === "function" && MiniKit.isInstalled()),
              );
            } catch {
              return false;
            }
          })();
        ops = laneDeposit({
          bill: billAddr,
          token: billToken,
          amount: amt,
          permit2Allowance,
          nowSec: Math.floor(Date.now() / 1000),
          billRouter: snap?.router,
          inWorldApp,
        }).ops;
      } catch (e) {
        setStatus(`fund: ${(e as Error).message.slice(0, 160)}`);
        return;
      }
      sendAction("fundEscrow", ops, amt);
    })();
  };
  const doInitiate = () => {
    if (!billAddr) return;
    const a = billAction(billAddr, TANDA.factory, "initiateSettlement", []);
    void sendAction("initiateSettlement", [a]);
  };
  const doClaim = () => {
    if (!billAddr) return;
    const built = laneAction(billAddr, "claimSettlement", BigInt(0), snap?.router);
    if (!built.ops) {
      setStatus(built.error);
      return;
    }
    const ops = built.ops;
    void sendAction("claimSettlement", ops);
  };
  const doRefund = () => {
    if (!billAddr) return;
    const built = laneAction(billAddr, "refundSettlement", BigInt(0), snap?.router);
    if (!built.ops) {
      setStatus(built.error);
      return;
    }
    const ops = built.ops;
    void sendAction("refundSettlement", ops);
  };

  const verifiedCount = seats.filter((s) => s.verified === true).length;
  const unverifiedCount = seats.filter((s) => s.verified === false).length;
  const unknownCount = seats.filter((s) => s.verified == null).length;
  const confirmedCount = seats.filter((s) => s.confirmed).length;

  // BS-4.1 / UX3-#9: empty state never shows once a bill exists or is in
  // flight (spec §5 state-gate); it collapses the dev-grade control block.
  if (state === "idle" && !billAddr && !snap && !createRevealed) {
    // owner phone catch 12-03: dropped Tailwind default `border` on the hero wrapper —
    // it painted a near-white outline redundant with the shield-rim gradient edge.
    return (
      <div className="grid w-full gap-4 rounded-xl p-4">
        <EmptyState onCreate={() => setCreateRevealed(true)} />
      </div>
    );
  }

  return (
    <div className="grid w-full gap-4 rounded-xl p-4">
      {!hidePromo && (
        <>
          <p className="text-lg font-semibold">Tanda Bill · {CHAIN.displayName}</p>
          <p className="text-xs opacity-70">
            Funded means funded. USDC sits in escrow from day one. When
            everyone confirms, money moves — nobody can ghost your
            payout.
          </p>
        </>
      )}
      {devMode && (
        <>
          <input
            className="rounded border p-2 text-sm min-h-[44px]"
            placeholder="seat addresses, comma-separated (0x…,0x…)"
            value={seatInput}
            onChange={(e) => setSeatInput(e.target.value)}
          />
          <LiveFeedback
            label={{
              failed: "Transaction failed",
              pending: "Transaction pending",
              success: "UserOp confirmed on-chain",
            }}
            state={state === "idle" ? undefined : state}
            className="w-full"
          >
            <Button
              onClick={onClickCreateBill}
              disabled={state === "pending"}
              size="lg"
              className="w-full"
            >
              Create bill
            </Button>
          </LiveFeedback>
          <input
            className="rounded border p-2 text-sm min-h-[44px]"
            placeholder="bill address to probe (factory clone or legacy direct)"
            value={billInput}
            onChange={(e) => setBillInput(e.target.value)}
          />
          <Button onClick={onClickProbeBill} variant="secondary">
            Check this bill
          </Button>
        </>
      )}
      {intent && (
        <ConfirmPreview
          summary={intentSummary(intent)}
          onConfirm={onConfirmSign}
          onCancel={onCancelSign}
        />
      )}
      {status && <p className="break-all text-xs opacity-70">{status}</p>}
      {rawDebug !== "" && (
        <details className="text-[10px] opacity-50" data-testid="bill-raw-debug">
          <summary>Raw contract read (for engineers)</summary>
          <pre className="break-all whitespace-pre-wrap pt-1">{rawDebug}</pre>
        </details>
      )}
      {/* W2.5-5 — the user always sees WHICH stage the pipeline is at. A
          stuck op NAMES the stage (relayer|indexer) and offers retry:
          eternal pending is a defect, never an endless spinner. */}
      {lifecycle.isTracking && (
        <TxFlightStrip snapshot={lifecycle.snapshot} captionTestId="lifecycle-stage" />
      )}
      {lifecycle.stage === "failed" && (
        <div className="flex flex-wrap items-center gap-2 rounded border p-2 border-red-500/40">
          <p
            className="break-all text-xs text-red-500"
            data-testid="lifecycle-stuck"
          >
            {stuckMessage(lifecycle.snapshot)}
          </p>
          <Button onClick={lifecycle.retry} variant="secondary" size="sm">
            Retry tracking
          </Button>
        </div>
      )}

      {snap && snap.era !== "unknown" && billAddr && (
        <div className="grid gap-2 border-t pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold opacity-80">
              {/* #269: settled/refunded bills state payout truth in human words;
                  census jargon only while the bill is still live. */}
              {snap.settledAt > BigInt(0) ? (
                `${confirmedCount}/${seats.length} seats paid out`
              ) : snap.refunded ? (
                `Bill refunded — ${confirmedCount}/${seats.length} had confirmed`
              ) : (
                <>
                  Roster — {verifiedCount} World ID verified · {unverifiedCount}{" "}
                  unverified
                  {unknownCount > 0 ? ` · ${unknownCount} unknown` : ""} ·{" "}
                  {confirmedCount}/{seats.length} confirmed
                </>
              )}
            </p>
            {devMode && (
              <Button
                onClick={() => void doRefreshBadges()}
                variant="tertiary"
                size="sm"
                disabled={badgeBusy}
              >
                {badgeBusy ? "Refreshing badges…" : "Refresh badges"}
              </Button>
            )}
          </div>
          <div className="grid gap-1">
            {seats.map((s) => (
              <Badge
                key={s.seatId}
                seat={s}
                mine={s.wallet.toLowerCase() === myWallet}
              />
            ))}
          </div>

          {/* W2-F1 (t_92a43849): the REAL seat join — proofOfHuman bound to
              bill:wallet; verify-proof enforces the keccak binding and writes
              seat_grants through the indexer. onVerified refreshes badges so
              the seat flips verified the moment the grant lands. */}
          {myWallet && isWorldAppRuntime() ? (
            <Verify
              action={SEAT_JOIN_ACTION}
              seat={{ bill: billAddr, wallet: myWallet }}
              onVerified={() => void doRefreshBadges()}
            />
          ) : myWallet ? (
            <p className="text-xs text-neutral-500" data-testid="verify-honest-label">
              World ID verification opens inside World App with your wallet connected — here we show the roster status only.
            </p>
          ) : null}

          {/* BRIDGE-2 (t_a9f67ed4): owner-side on-chain nullifier burn.
              Portal-verified grants (real 66-hex nullifiers only; chain
              placeholders excluded by shape) not yet active seats.
              Same sendAction choke point -> ConfirmPreview -> MiniKit.
              APP-2 (t_e723c7f3): registerSeat now rides the billAction
              callBill wrapper like every other write — the old direct-clone
              target (to=billAddr) failed MiniKit's invalid_contract gate
              (only factory + USDC are portal entrypoints); the V2 forwarder
              resolves the owner via _caller() (contract L222), so the
              wrapper is zero-contract-change. moneySheet.golden pins it. */}
          {isOwner && SEAT_BURN_ENABLED && pendingBurns.length > 0 && burnSurface === "ready" && (
            <div className="grid gap-1" data-testid="pending-seat-burns">
              <p className="text-xs font-semibold opacity-80">
                Verified humans awaiting their seat —
                <span className="font-mono [font-variant-numeric:tabular-nums]">
                  {pendingBurns.length}
                </span>
              </p>
              {pendingBurns.map((pb) => (
                <div
                  key={pb.wallet}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="font-mono text-xs opacity-70">
                    {labelFor(burnNames, pb.wallet)}
                  </span>
                  <button
                    type="button"
                    className="rounded px-3 py-1 text-xs font-semibold"
                    onClick={() => {
                      // APP-2: to is ALWAYS the static factory — billAction
                      // wraps registerSeat(clone) in factory.callBill so the
                      // userOp passes the portal entrypoint gate. signal is
                      // the canonical UTF-8 string; viem bytes params need
                      // stringToHex (toBytes yields Uint8Array and throws
                      // inside encodeAbiParameters — BRIDGE-2 latent bug the
                      // golden now pins).
                      const a = billAction(
                        billAddr,
                        TANDA.factory,
                        "registerSeat",
                        [pb.nullifier, pb.wallet, stringToHex(pb.signal)],
                      );
                      void sendAction("registerSeat", [a]);
                    }}
                  >
                    Burn seat on-chain
                  </button>
                </div>
              ))}
            </div>
          )}

          {isOwner &&
            SEAT_BURN_ENABLED &&
            pendingBurns.length > 0 &&
            burnSurface !== "ready" && (
              <p
                className="text-xs opacity-60"
                data-testid="seat-burn-gated"
              >
                On-chain seat burn unlocks with the next contract upgrade — the
                deployed implementation predates registerSeat. Portal grants
                stay queued; nothing was lost.
              </p>
            )}
          {/* W2.5-4 (t_edd4a5e9): one-tap invite on live bills; terminal
              settled/refunded receipts link to the full Living Receipt view. */}
          {snap.settledAt > BigInt(0) || snap.refunded ? (
            <div
              className="grid gap-1.5 rounded-xl border border-card-edge/60 bg-slate-900/60 p-3"
              data-testid="bill-terminal-receipt-link"
            >
              <p className="text-xs font-semibold text-slate-200">
                {snap.refunded
                  ? "Bill closed via 72h self-rescue ✓"
                  : "Bill settled ✓"}
              </p>
              <Link
                href={`/bills/${billAddr}`}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-sky-400/50 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300"
              >
                Open full Living Receipt &amp; Worldscan proof →
              </Link>
            </div>
          ) : (
            <InvitePanel
              bill={billAddr}
              ownerUsername={
                (session.data?.user as { username?: string })?.username
              }
              usdc={escrowUSDC}
            />
          )}

          {/* P1.1b: the cadence-nudge landing state the push promised. */}
          {nudge !== null && (
            <NudgeCountdown status={nudge} usdc={escrowUSDC} />
          )}
          {settlementVector && (
            <SettlementVectorTable
              vector={settlementVector}
              names={namesFromSeats(seats)}
            />
          )}

          {forwarderEra && initiated && mySeat && !mineConfirmed && (
            <div className="grid gap-1">
              <p className="text-xs opacity-70">
                Your share is already in the contract. Confirming just says yes
                — it can&apos;t be un-funded.
              </p>
              <Button
                onClick={doConfirm}
                variant="secondary"
                size="sm"
                disabled={state === "pending"}
              >
                Confirm my seat
              </Button>
            </div>
          )}
          {executable && (
            <Button
              onClick={doExecute}
              variant="secondary"
              size="sm"
              disabled={state === "pending"}
            >
              Settle now (permissionless)
            </Button>
          )}
          {forwarderEra &&
            snap.settledAt > BigInt(0) &&
            !snap.refunded &&
            mySeat &&
            !maskBit(snap.claimedMask, mySeat.seatId) && (
              <Button
                data-testid="tandabill-claim-cta"
                onClick={doClaim}
                variant="secondary"
                size="sm"
                disabled={state === "pending"}
              >
                Claim my payout
              </Button>
            )}
          {forwarderEra && mySeat && (() => {
            const parsedRotate = rotateInput.trim()
              ? parseWeb3AddressInput(rotateInput, CHAIN.chainId)
              : null;
            const rotateSelf = Boolean(
              parsedRotate &&
                parsedRotate.ok &&
                parsedRotate.address.toLowerCase() === mySeat.wallet.toLowerCase(),
            );
            const rotateError = parsedRotate && !parsedRotate.ok
              ? parsedRotate.reason === "bad_checksum"
                ? "That address has a capitalization typo — paste an exact EIP-55 checksum or all-lowercase address."
                : parsedRotate.reason === "wrong_chain"
                  ? `That address prefix belongs to another network — use a ${CHAIN.chipName} (${CHAIN.chainId}) address.`
                  : `Enter a valid ${CHAIN.chipName} 0x address, wld: prefix, or wallet QR URI.`
              : rotateSelf
                ? "That is already your current seat wallet."
                : null;
            return (
              <div className="grid gap-1">
                <input
                  className="rounded border p-2 text-xs"
                  placeholder={`new seat wallet (0x…, wld:0x…, or QR; replacing ${mySeat.wallet.slice(0, 10)}…)`}
                  value={rotateInput}
                  onChange={(e) => setRotateInput(e.target.value)}
                />
                {rotateError && (
                  <p role="status" data-testid="rotate-address-error" className="text-xs text-red-400">
                    {rotateError}
                  </p>
                )}
                <Button
                  onClick={doRotate}
                  variant="secondary"
                  size="sm"
                  disabled={
                    state === "pending" ||
                    rotateLocked ||
                    !parsedRotate ||
                    !parsedRotate.ok ||
                    rotateSelf
                  }
                >
                  {rotateLocked
                    ? "Rotation locked (settlement in flight)"
                    : "Rotate my wallet"}
                </Button>
              </div>
            );
          })()}
          {forwarderEra && isOwner && (
            <div className="grid gap-1 border-t border-dashed pt-2">
              <p className="text-xs font-semibold opacity-70">Owner console</p>
              <div className="flex gap-1">
                <input
                  className="w-full rounded border p-2 text-xs"
                  placeholder="expense USDC (e.g. 12.50)"
                  value={expenseAmt}
                  onChange={(e) => setExpenseAmt(e.target.value)}
                />
                <Button
                  onClick={doAddExpense}
                  variant="secondary"
                  size="sm"
                  disabled={
                    state === "pending" ||
                    (initiated &&
                      snap !== null &&
                      snap.settledAt === BigInt(0) &&
                      !snap.refunded)
                  }
                >
                  Add expense
                </Button>
              </div>
              <div className="flex gap-1">
                <input
                  className="w-full rounded border p-2 text-xs"
                  placeholder="fund USDC (one Permit2 batch)"
                  value={fundAmt}
                  onChange={(e) => setFundAmt(e.target.value)}
                />
                <Button
                  onClick={doFund}
                  variant="secondary"
                  size="sm"
                  disabled={state === "pending" || parseAmt(fundAmt) === null}
                >
                  Fund escrow
                </Button>
              </div>
              {snap.escrow > BigInt(0) && (
                <p className="text-xs opacity-70">
                  Escrow locked — the math is done, the money&apos;s already
                  here.
                </p>
              )}
              {!initiated && (
                <Button
                  onClick={doInitiate}
                  variant="secondary"
                  size="sm"
                  disabled={state === "pending"}
                >
                  Initiate settlement
                </Button>
              )}
              {initiated &&
                snap !== null &&
                snap.settledAt === BigInt(0) &&
                !snap.refunded && (
                  <Button
                    onClick={doRefund}
                    variant="tertiary"
                    size="sm"
                    disabled={state === "pending"}
                  >
                    Refund settlement (bounded escape)
                  </Button>
                )}
            </div>
          )}
          {snap.settledAt > BigInt(0) && (
            <p className="text-xs font-semibold opacity-80">
              Settled on-chain. No IOUs, no reminders needed, no begging.
            </p>
          )}
          {snap.era === "legacy" && (
            <p className="text-xs opacity-60">
              This bill uses an older contract version — everything here is
              read-only, and its payouts stay protected by the original terms.
            </p>
          )}
          {snap.era === "factory-v2" && (
            <p className="text-xs opacity-60">
              Pre-forwarder V2 clone — rotation unavailable on this lineage.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

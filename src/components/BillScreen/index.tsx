"use client";

// Tab 3 body: one bill, every settlement action. S29B-3-FIX rewrite.
// Pre-fix audit verdict (t_a2dc02c1): every hand-rolled signature here :
// expense-by-string, zero-arg confirm/execute, and a payout-claim name that
// exists in NO contract version, reverted on-chain, the fund batch shipped
// zero, the hash was dropped, and "sent" was a lie. Now:
//  - encoders ONLY via the write-lane facade (laneAction/laneDeposit over the
//    TxLane LIVE_SIGS family + PHASE 2A router bundles), byte-pinned against
//    src/abi by tab3Encoders.golden + routerBundle.test;
//  - every sign passes ConfirmPreview first (preview -> pending -> receipt);
//  - every userOpHash runs the useUserOpStatus golden path (relayer poll ->
//    mined -> indexed, stuck stage named, retry offered);
//  - terminal success refetches /api/bill-status (the route this file has
//    always fetched, which previously 404'd);
//  - errors narrate via txErrorNarrator, raw stage strings pass through.
// Every leg targets the SINGLE allowlisted factory (clones are never called
// directly, World App fixed-address allowlist law).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHAIN } from "@/config/chainProfile";
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { getAddress, isAddress, keccak256, stringToHex } from 'viem';
import {
  sendOps,
  type LiveFn,
  type WriteOp,
} from '@/components/TxLane';
type Address = `0x${string}`;
import { SettlementTimeline } from '@/components/SettlementTimeline';
import { ConfirmPreview, type IntentSummary } from '@/components/ConfirmPreview';
import { TxFlightStrip } from '@/components/TxFlightStrip';
import { WalletRailStatus } from '@/components/WalletRailStatus';
import { useUserOpStatus } from '@/lib/useUserOpStatus';
import { stageCaption, stuckMessage, successCaption } from '@/lib/userOpStatus';
import { narrateTxError } from '@/lib/txErrorNarrator';
import { Verify } from '@/components/Verify';
import { StaleBanner } from '@/components/StaleBanner';
import { holdCountdown, formatHoldClock } from '@/lib/plane';

import { InvitePanel } from '@/components/InvitePanel';
import { parseInviteParams } from '@/lib/inviteLink';
import { fireHaptic } from '@/lib/haptics';

import { MiniKit } from '@worldcoin/minikit-js';
import { isWorldAppRuntime } from '@/lib/worldAppRuntime';
import { signInAtIntent } from '@/lib/signInIntent';
import { SEAT_JOIN_ACTION } from '@/lib/seatJoin';
import Link from 'next/link';
// PHASE 2A §3.5: single canonical formatter (formatUnits at bill.decimals) +
// the write-lane facade (router bundles vs the merged factory encoders).
import {
  fixedAmount,
  parseTokenAmount,
} from '@/lib/tokenFormat';
import {
  hydrateBillTokenAddress,
  resolveBillTokenPresentation,
} from '@/lib/billTokenHydration';
import { deadEndLine } from '@/lib/deadEnds';
import { laneAction, laneAddSeat, laneCreateBill, laneDeposit, laneRefundExpired, cloneUsesRouter } from '@/lib/routerWrite';
import { InAppAuthDialog } from '@/components/UnifiedAuthDock';
import {
  buildOpenTableClaimUrl,
  parseOpenTableSearch,
  type OpenTableSeatCount,
} from '@/lib/openTableLink';
import { maskBits } from '@/lib/chainBill';
import { DEPLOY_STATE } from '@/config/deployState';
import { DEFAULT_DEPOSIT_TTL, TANDA_ROUTER, tokensForChain } from '@/config/router2a';
import { holdConstantsFor } from '@/config/holdConstants';
import { deriveWitnessCard } from '@/lib/guardianCard';
import { GuardianVisionCard } from '@/components/GuardianVision';
import { PingUnfundedSeat } from '@/components/BillScreen/PingUnfunded';
import { qrSvg } from '@/lib/qrSvg';
import { lookupUsernamesForWallets } from '@/lib/worldUsernames';
import {
  buildSmartFundSuggestions,
  deriveContactProfiles,
  isValidDraftDecimal,
  normalizeDisplayDecimal,
  readBillContext,
  readLocalContacts,
  saveBillContext,
  type BillContextEntry,
} from '@/lib/billContextMemory';
import { isCanaryHba } from '@/lib/canaryHba';


function shortChecksumAddr(addr: string): string {
  const c = isAddress(addr) ? getAddress(addr) : addr;
  return c.length > 12 ? `${c.slice(0, 6)}…${c.slice(-4)}` : c;
}

type Status = {
  state?: string;
  amount_units?: string | null;
  committed_units?: string | null;
  total_expenses_units?: string | null;
  bill_router?: string | null;
  bill_owner?: string | null;
  expected_mask?: string | null;
  confirmed_mask?: string | null;
  claimed_mask?: string | null;
  unclaimed_payouts?: boolean;
  refund_window_open?: boolean;
  safety_window_ends_at?: number | null;
  settlement_id?: number | null;
  initiated?: boolean;
  fully_confirmed?: boolean;
  executable?: boolean;
  refundable?: boolean;
  claimable?: boolean;
  missing?: boolean;
  /** PHASE 1C: 503 from the chain oracle, fail closed, banner + disable writes. */
  degraded?: boolean;
  settled_units?: number | string;
  /** PHASE 1C trust envelope (every payload carries it). */
  chainId?: number;
  blockNumber?: number | null;
  indexedAt?: string | null;
  /** PHASE 1C countdown inputs from the bill-status oracle. */
  initiated_at?: number | null;
  fully_confirmed_at?: number | null;
  expires_at?: number | null;
  max_hold?: number | null;
  settled?: boolean;
  refunded?: boolean;

  /** PHASE 2A §3.5: bill token identity + decimals truth from the chain oracle.
   *  All money lines format via formatUnits(amount, bill.decimals). */
  token?: string | null;
  decimals?: number | null;
  /** §3.1 leg-1 pre-check: ERC-20 allowance(owner -> PERMIT2), decimal string
   *  when an owner was passed; null/absent = unknown = bundle includes leg 1. */
  permit2Allowance?: string | null;
  ownerBalance?: string | null;

  /** M6 (t_c7f2e3a5/t_d803f4b6): on-chain participant truth from the oracle :
   *  the split-math denominator and the split-again draft roster. */
  active_seats?: number;
  seat_wallets?: string[];
  funded_wallets?: string[];
  source?: string;
  as_of_block?: number;

} | null;

type ActionSpec = {
  id: string;
  label: string;
  hint: string;
  /** ConfirmPreview verb (VERBS map in ConfirmPreview). */
  verb: string;
  fn?: LiveFn;
  /** needs a parsed positive USDC amount from the inline input */
  amountField?: 'expense' | 'fund';
  /** availability derived from the chain oracle; unknown status = enabled,
   *  the CONTRACT is the final gate and reverts narrate honestly. */
  available?: (s: NonNullable<Status>) => boolean;
  /** W3-T9: money affordance, needs a live session before it may render hot. */
  money?: boolean;
  /** Logged-out button label ('Sign in to fund' etc.), invitation, not failure. */
  signLabel?: string;
};

const ACTIONS: ActionSpec[] = [
  {
    id: 'expense', label: 'Log expense', verb: 'addExpense', fn: 'addExpense',
    hint: 'Record the total split amount before locking settlement.', amountField: 'expense',
    available: (s) =>
      !s.initiated &&
      !s.settled &&
      !s.refunded &&
      !(
        s.expires_at &&
        s.expires_at > 0 &&
        holdCountdown(s, Math.floor(Date.now() / 1000))?.kind === 'open'
      ),
  },
  {
    id: 'fund', label: 'Fund escrow', verb: 'fundEscrow', money: true, signLabel: 'Sign in to fund',
    hint: 'Money is held by the contract, not the other person, before settlement releases.',
    amountField: 'fund',
    available: (s) =>
      !s.initiated &&
      !s.settled &&
      !s.refunded &&
      !(
        s.expires_at &&
        s.expires_at > 0 &&
        holdCountdown(s, Math.floor(Date.now() / 1000))?.kind === 'open'
      ),
  },
  {
    id: 'initiate', label: 'Start settlement', verb: 'initiateSettlement',
    hint: 'Freeze the split and open confirmations for every seat.', fn: 'initiateSettlement',
    available: (s) =>
      !s.initiated &&
      !s.settled &&
      !s.refunded &&
      Number(s.amount_units ?? 0) > 0 &&
      (s.total_expenses_units === undefined ||
        s.total_expenses_units === null ||
        Number(s.total_expenses_units) > 0) &&
      !(
        s.expires_at &&
        s.expires_at > 0 &&
        holdCountdown(s, Math.floor(Date.now() / 1000))?.kind === 'open'
      ),
  },
  {
    id: 'confirm', label: 'Confirm settlement', verb: 'confirmSettlement', money: true, signLabel: 'Sign in to confirm',
    hint: 'Confirm everything looks right on your end so the safety timer starts.', fn: 'confirmSettlement',
    available: (s) => !!s.initiated && !s.fully_confirmed && !s.settled && !s.refunded,
  },
  {
    id: 'execute', label: 'Execute', verb: 'executeSettlement', money: true, signLabel: 'Sign in to execute',
    hint: 'All seats confirmed and the safety window elapsed: release payouts for claiming.', fn: 'executeSettlement',
    available: (s) => !!s.executable && !s.settled && !s.refunded,
  },
  {
    id: 'claim', label: 'Claim payout', verb: 'claimSettlement', money: true, signLabel: 'Sign in to claim',
    hint: 'Pull your confirmed share from escrow directly into your wallet.', fn: 'claimSettlement',
    available: (s) => !!s.claimable && !s.refunded,
  },
  {
    id: 'refund', label: 'Refund escrow', verb: 'refundSettlement',
    hint: 'Bounded 72h escape: return committed funds if seats never finish confirming.', fn: 'refundSettlement',
    available: (s) =>
      (s.refund_window_open !== undefined
        ? s.refund_window_open
        : !!s.refundable && !s.fully_confirmed) &&
      !s.settled &&
      !s.refunded,
  },
  {
    id: 'refundExpired', label: 'Refund expired bill', verb: 'refundExpired',
    hint: 'Bounded escape: pull escrowed funds back once the expiry window ends.',
    available: (s) =>
      !s.initiated &&
      !s.settled &&
      !s.refunded &&
      (Number(s.amount_units ?? 0) > 0 || Number(s.committed_units ?? 0) > 0) &&
      Boolean(
        s.expires_at &&
        s.expires_at > 0 &&
        holdCountdown(s, Math.floor(Date.now() / 1000))?.kind === 'open',
      ),
  },
];

export function BillScreen({
  billId,
  initialSnapshotBill = null,
}: {
  billId: string;
  initialSnapshotBill?: Record<string, unknown> | null;
}) {
  const [status, setStatus] = useState<Status>((initialSnapshotBill as Status) ?? null);
  const [pending, setPending] = useState<string | null>(null);
  const [txState, setTxState] = useState<string | null>(null);
  const [expenseAmt, setExpenseAmt] = useState('');
  const [fundAmt, setFundAmt] = useState('');
  const userEditedExpense = useRef(false);
  const userEditedFund = useRef(false);
  const [urlContext, setUrlContext] = useState<{
    amount: string | null;
    who: string | null;
    token: string | null;
  }>({
    amount: null,
    who: null,
    token: null,
  });
  const [hydratedToken, setHydratedToken] = useState<Address | null>(null);
  const [savedCtx, setSavedCtx] = useState<BillContextEntry | null>(null);
  const [seatHandles, setSeatHandles] = useState<Map<string, string>>(() => new Map());
  const [historyBills, setHistoryBills] = useState<
    Array<{
      bill_id?: string;
      status?: string;
      amount_units?: string | number | null;
      counterparty?: string;
      counterparty_name?: string;
      token?: string | null;
      decimals?: number | null;
    }>
  >([]);
  const [intent, setIntent] = useState<{ spec: ActionSpec; ops: WriteOp[]; amount?: string } | null>(null);
  const [intentOrigin, setIntentOrigin] = useState<'primary' | 'advanced'>('primary');
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (intent) {
      document.body.dataset.permit2Signing = 'true';
    } else {
      delete document.body.dataset.permit2Signing;
    }
    return () => {
      delete document.body.dataset.permit2Signing;
    };
  }, [intent]);
  const [hitInvalidContract, setHitInvalidContract] = useState(false);
  const [recreateErr, setRecreateErr] = useState<string | null>(null);
  const [recreatedBill, setRecreatedBill] = useState<Address | null>(null);
  const [addrCopied, setAddrCopied] = useState(false);
  // PHASE 1C: 1s ticker powering the MAX_HOLD expiry and safety window countdowns.
  const [holdNow, setHoldNow] = useState(0);
  const [proofCopied, setProofCopied] = useState(false);
  const [coordsCopied, setCoordsCopied] = useState(false);
  const [openTableUrlCfg, setOpenTableUrlCfg] = useState<{
    openTable: boolean;
    targetSeats: OpenTableSeatCount | null;
  }>({ openTable: false, targetSeats: null });
  const [openTableRecord, setOpenTableRecord] = useState<{
    openTable: boolean;
    targetSeats: OpenTableSeatCount;
    claims: Array<{ wallet: string; handle: string | null; claimedAtIso: string }>;
  } | null>(null);
  const [openTableBusy, setOpenTableBusy] = useState(false);
  const [openTableErr, setOpenTableErr] = useState<string | null>(null);
  const [openTableCopied, setOpenTableCopied] = useState(false);
  const [openTableAuthOpen, setOpenTableAuthOpen] = useState(false);
  const [openTableHost, setOpenTableHost] = useState('app.tandabill.world');
  const [openedFromProofs, setOpenedFromProofs] = useState(false);
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const fromProofsParam = sp.get('from')?.toLowerCase() === 'proofs';
      const refPath = document.referrer ? new URL(document.referrer).pathname : '';
      setOpenedFromProofs(fromProofsParam || refPath.startsWith('/proofs'));
    } catch {
      setOpenedFromProofs(false);
    }
  }, []);
  const lifecycle = useUserOpStatus();
  const handledSeq = useRef(0);
  const lastAction = useRef<string | null>(null);
  const feedbackAnchorRef = useRef<HTMLDivElement | null>(null);
  const recreateMetaRef = useRef<{
    seats: Address[];
    amount: string | null;
    handles: Record<string, string>;
  }>({ seats: [], amount: null, handles: {} });
  const router = useRouter();
  const session = useSession();
  const myWallet = (session.data?.user as { walletAddress?: string } | undefined)?.walletAddress;
  const sessionHandle = (session.data?.user as { username?: string } | undefined)?.username ?? null;

  useEffect(() => {
    setSavedCtx(readBillContext(billId));
    setHydratedToken(null);
    if (typeof window === 'undefined') return;
    try {
      const sp = new URLSearchParams(window.location.search);
      const parsed = parseInviteParams({
        amount: sp.get('amount') ?? undefined,
        who: sp.get('who') ?? undefined,
        redirect: sp.get('redirect') ?? undefined,
      });
      setUrlContext({
        amount: parsed.amount,
        who: parsed.who,
        token: sp.get('token'),
      });
      const ot = parseOpenTableSearch(window.location.search);
      setOpenTableUrlCfg({ openTable: ot.openTable, targetSeats: ot.targetSeats });
      if (window.location.host) setOpenTableHost(window.location.host);
    } catch {
      /* ignore malformed search */
    }
  }, [billId]);

  useEffect(() => {
    if (!isAddress(billId) || typeof fetch !== 'function') {
      setOpenTableRecord(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/open-table?bill=${encodeURIComponent(billId)}`, { cache: 'no-store' })
      .then((r) => (r && r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && d.schema === 'tanda-open-table/v1') {
          setOpenTableRecord({
            openTable: Boolean(d.openTable),
            targetSeats: d.targetSeats,
            claims: Array.isArray(d.claims) ? d.claims : [],
          });
        }
      })
      .catch(() => {
        /* keep URL fallback openTable state if endpoint fails */
      });
    return () => {
      cancelled = true;
    };
  }, [billId]);

  useEffect(() => {
    if (!isAddress(billId) || (status?.token && isAddress(status.token))) return;
    let cancelled = false;
    void hydrateBillTokenAddress(billId).then((tok) => {
      if (!cancelled && tok) setHydratedToken(tok);
    });
    return () => {
      cancelled = true;
    };
  }, [billId, status?.token]);

  // W3-T9: only an EXPLICIT unauthenticated session locks money buttons :
  // loading/unknown stays optimistic (same law as `available`: unknown = enabled).
  const signedOut = session.status === 'unauthenticated' && !myWallet;

  // PHASE 2A §3.5 + Category 3 hydration fix: on-chain token() truth (oracle or
  // direct client read) prevents WLD clones from ever rendering "USDC bill receipt".
  const tokenPresentation = resolveBillTokenPresentation({
    status,
    hydratedToken,
    savedTokenSym: savedCtx?.tokenSym ?? null,
    urlTokenHint: urlContext.token,
  });
  const dec = tokenPresentation.dec;
  const sym = tokenPresentation.sym;
  const billTokenAddr: Address = tokenPresentation.tokenAddr;

  const fetchStatus = useCallback(() => {
    let cancelled = false;
    // PHASE 2A §3.1: pass the session wallet so the oracle can read the
    // PERMIT2 standing allowance that decides the CONDITIONAL leg 1.
    const ownerQ = myWallet ? `&owner=${encodeURIComponent(myWallet)}` : '';
    const fallbackStatus: Status = (initialSnapshotBill as Status) ?? { missing: true };
    fetch(`/api/bill-status?bill=${encodeURIComponent(billId)}${ownerQ}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : r.status === 503 ? { degraded: true } : fallbackStatus))
      .then((d) => {
        if (!cancelled) {
          setStatus(d?.state ? d : d?.degraded ? ((initialSnapshotBill as Status) ?? d) : fallbackStatus);
        }
      })
      .catch(() => {
        if (!cancelled) setStatus(fallbackStatus);
      });
    return () => { cancelled = true; };
  }, [billId, myWallet, initialSnapshotBill]);

  useEffect(() => fetchStatus(), [fetchStatus]);

  useEffect(() => {
    const hasHold = Boolean(status?.initiated_at && status?.max_hold && status.max_hold > 0);
    const hasExpiry = Boolean(!status?.initiated_at && status?.expires_at && status.expires_at > 0);
    const hasSafetyWin = Boolean(status?.safety_window_ends_at && status.safety_window_ends_at > 0);
    if ((!hasHold && !hasExpiry && !hasSafetyWin) || status?.settled || status?.refunded) return;
    setHoldNow(Math.floor(Date.now() / 1000));
    const t = setInterval(() => setHoldNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, [status?.initiated_at, status?.max_hold, status?.expires_at, status?.safety_window_ends_at, status?.settled, status?.refunded]);

  useEffect(() => {
    if (!intent && !txState) return;
    feedbackAnchorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [intent, txState]);

  // Build the ops for one action AFTER input validation. Returns an ops list
  // or a human error line, never a half-encoded send. fundEscrowBatch throws
  // RangeError on <=0 amounts by contract-encoder law; parse first anyway so
  // the user sees the sentence, not the exception.
  function buildOps(spec: ActionSpec): { ops: WriteOp[]; amount?: string } | string {
    const bill = billId as Address;
    if (spec.amountField) {
      const raw = (spec.amountField === 'expense' ? expenseAmt : fundAmt).trim();
      const amt = parseTokenAmount(raw || '0', dec);
      if (amt === null) return `${spec.label}: numbers only, up to ${dec} decimals`;
      if (amt <= BigInt(0)) return `${spec.label}: enter an amount above zero`;
      if (spec.amountField === 'fund') {
        // PHASE 2A §3.1: router lane ships the conditional Permit2 bundle
        // for router-bound clones; factory-era clones fall back cleanly to
        // fundEscrowBatch without triggering ForeignRouter reverts.
        const allowance =
          status?.permit2Allowance != null && /^\d+$/.test(String(status.permit2Allowance))
            ? BigInt(String(status.permit2Allowance))
            : null;
        const res = (() => {
          try {
            return laneDeposit({
              bill,
              token: billTokenAddr,
              amount: amt,
              permit2Allowance: allowance,
              nowSec: Math.floor(Date.now() / 1000),
              billRouter: status?.bill_router,
              inWorldApp: isWorldAppRuntime(),
            });
          } catch (e) {
            return { ops: null, error: `${spec.label}: ${(e as Error).message}` } as const;
          }
        })();
        if (!res.ops) return res.error;
        return { ops: res.ops, amount: raw };
      }
      const add = laneAction(bill, 'addExpense', amt, status?.bill_router);
      if (!add.ops) return add.error;
      return { ops: add.ops, amount: raw };
    }
    if (spec.id === 'refundExpired') return { ops: [laneRefundExpired(bill, status?.bill_router)] };
    if (!spec.fn) return `${spec.label}: not wired`;
    const sid = BigInt(status?.settlement_id ?? 0);
    const act = laneAction(
      bill,
      spec.fn,
      spec.fn === 'initiateSettlement' ? undefined : sid,
      status?.bill_router,
    );
    if (!act.ops) return act.error;
    return { ops: act.ops };
  }

  function click(spec: ActionSpec, origin: 'primary' | 'advanced' = 'primary') {
    setIntentOrigin(origin);
    setRecreateErr(null);
    const built = buildOps(spec);
    if (typeof built === 'string') { setTxState(built); return; }
    setTxState(null);
    setIntent({ spec, ...built }); // ConfirmPreview gate, nothing signs yet
  }

  async function signAndTrack(i: { spec: ActionSpec; ops: WriteOp[] }) {
    setIntent(null);
    lastAction.current = i.spec.id;
    setPending(i.spec.id);
    setTxState(null);
    const r = await sendOps(i.ops);
    if (!r.ok) {
      setPending(null);
      const rawErr = `${r.reason}: ${r.detail}`;
      if (r.reason === 'contract_not_allowed' || /invalid_contract/i.test(rawErr)) {
        setHitInvalidContract(true);
      }
      setTxState(narrateTxError(rawErr));
      return;
    }
    const hash = r.hash ?? '';
    setTxState("Sent. Confirming on World Chain…");
    // M6-MINIKIT-HAPTICS (t_e914a5c7) G5: one decoration beat when a settle
    // leg actually went out. fireHaptic is capability-gated (lib/capability)
    // and a strict no-op in plain browsers, it can never throw here.
    void fireHaptic('success');
    lifecycle.track(hash, { bill: billId });
  }

  async function launchUpgradeBill(seats: Address[], plannedTotal: string | null) {
    if (seats.length === 0) return;
    const built = laneCreateBill(billTokenAddr, seats);
    if (!built.ops) {
      setRecreateErr(built.error);
      return;
    }
    const handleMap: Record<string, string> = {};
    for (const [k, v] of seatHandles.entries()) {
      if (v) handleMap[k.toLowerCase()] = v.replace(/^@+/, '');
    }
    if (savedCtx?.handles) {
      for (const [k, v] of Object.entries(savedCtx.handles)) {
        if (v && !handleMap[k.toLowerCase()]) {
          handleMap[k.toLowerCase()] = v.replace(/^@+/, '');
        }
      }
    }
    recreateMetaRef.current = { seats, amount: plannedTotal, handles: handleMap };
    setIntent(null);
    setTxState(null);
    setRecreateErr(null);
    lastAction.current = 'recreate';
    setPending('recreate');
    const r = await sendOps(built.ops);
    if (!r.ok || !r.hash) {
      setPending(null);
      const reason = r.ok ? 'not_ready' : r.reason;
      setRecreateErr(deadEndLine(reason));
      return;
    }
    void fireHaptic('success');
    lifecycle.track(r.hash);
  }

  // Terminal handler: apply each completed op EXACTLY ONCE (seq-gated, so a
  // retry that re-terminates re-applies). Success refreshes the chain oracle;
  // failure NAMES the stuck stage and offers retry, never an empty spinner.
  useEffect(() => {
    const s = lifecycle.snapshot;
    if (!s.terminal || s.seq <= handledSeq.current) return;
    handledSeq.current = s.seq;
    const label = lastAction.current ?? 'action';
    setPending(null);
    if (label === 'recreate') {
      if (s.stage === 'failed') {
        setRecreateErr(narrateTxError(stuckMessage(s)));
        return;
      }
      if (s.billAddress && isAddress(s.billAddress)) {
        const nextAddr = getAddress(s.billAddress) as Address;
        setRecreatedBill(nextAddr);
        const meta = recreateMetaRef.current;
        if (meta.amount) {
          saveBillContext({
            billId: nextAddr,
            plannedAmount: meta.amount,
            tokenSym: sym === 'WLD' ? 'WLD' : 'USDC',
            seats: meta.seats,
            handles: meta.handles,
          });
        }
        const qs = meta.amount ? `?amount=${encodeURIComponent(meta.amount)}` : '';
        router.push(`/bills/${nextAddr}${qs}`);
      } else {
        setRecreateErr('New World App bill confirmed: open it from your Bills tab.');
      }
      return;
    }
    if (s.stage === 'failed') {
      setTxState(narrateTxError(stuckMessage(s)));
      return;
    }
    // UX-TRUST §6: the success line names what the money did ("Locked in
    // escrow ✓"), never the pipeline stage. `label` stays the internal id.
    void label;
    setTxState(successCaption(lastAction.current));
    void fetchStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lifecycle.snapshot]);

  const intentSummary = (i: { spec: ActionSpec; ops: WriteOp[]; amount?: string }): IntentSummary => ({
    fn: i.spec.verb,
    amount: i.amount,
    target: i.ops[i.ops.length - 1].to,
    token: sym,
  });

  const dead = !!status?.missing;
  // PHASE 1C fail-closed: a degraded oracle means NOTHING may be signed.
  const degraded = !!status?.degraded;
  const hold = status && !dead ? holdCountdown(status, holdNow) : null;

  // Seat & mask telemetry for viewer-specific action gating & circle status.
  const committedUnits = Number(status?.committed_units ?? 0);
  const viewerSeatIdx =
    myWallet && Array.isArray(status?.seat_wallets)
      ? status.seat_wallets.findIndex((w) => w.toLowerCase() === myWallet.toLowerCase())
      : -1;
  const confirmedMaskBits = maskBits(BigInt(status?.confirmed_mask ?? '0'));
  const claimedMaskBits = status?.claimed_mask != null ? maskBits(BigInt(status.claimed_mask)) : [];
  const viewerIsOwner =
    !myWallet || !status?.bill_owner
      ? null
      : myWallet.toLowerCase() === status.bill_owner.toLowerCase();
  const viewerConfirmed = viewerSeatIdx >= 0 && confirmedMaskBits.includes(viewerSeatIdx);
  const viewerClaimed =
    viewerSeatIdx >= 0 && status?.claimed_mask != null && claimedMaskBits.includes(viewerSeatIdx);
  const safetyRemainingSec =
    status?.safety_window_ends_at && holdNow > 0
      ? Math.max(0, status.safety_window_ends_at - holdNow)
      : null;

  const viewerCanRun = (actionId: string): boolean => {
    if (!status) return true;
    if (actionId === 'confirm' && viewerConfirmed) return false;
    if (actionId === 'claim' && viewerClaimed) return false;
    if ((actionId === 'expense' || actionId === 'initiate' || actionId === 'refund') && viewerIsOwner === false) {
      return false;
    }
    return true;
  };

  // M3 CONSUMER RECEIPT (owner 2026-12-02): calm lifecycle story, not an ABI wall.
  // Pure function of the chain oracle, stages never paint ahead of truth.
  const au = Number(status?.amount_units ?? 0);
  const su = Number(status?.settled_units ?? 0);
  // #321 (receipt-truth): 'Paid Out' means money PULLED to wallets (every seat
  // claimed), NOT merely escrow released at settlement execution. A settled-but-
  // unclaimed bill must read 'Settled, ready to claim', never 'paid out in full'.
  const seatTotal = status?.seat_wallets?.length ?? 0;
  const settledReleased = su > 0 && (au === 0 || su >= au);
  const allClaimed = settledReleased && seatTotal > 0 && claimedMaskBits.length >= seatTotal;
  const hasEscrowedFunds = au > 0 || committedUnits > 0;
  const expiredUnfundedDraft =
    !!status &&
    !dead &&
    !status.settled &&
    !status.refunded &&
    !status.initiated &&
    !hasEscrowedFunds &&
    su === 0 &&
    hold?.kind === 'open';
  const STAGES: Array<{ key: string; label: string; done: boolean }> = [
    { key: "created", label: "Created", done: !!status && !dead && !degraded },
    { key: "funded", label: "Funded", done: au > 0 || su > 0 }, // LATCH: drained escrow still proves funding
    { key: "confirmed", label: "Confirmed", done: !!status?.initiated },
    { key: "paidout", label: "Paid Out", done: allClaimed }, // #321: claims complete, not just executed
  ];
  const NEXT_LINE = !status
    ? "Reading the chain. Nothing here is invented while it loads."
    : dead
      ? "This address has no bill on the watched network."
      : degraded
        ? "Chain state could not be read right now: refresh in a moment before signing anything."
      : settledReleased
        ? status.unclaimed_payouts
          ? signedOut || viewerSeatIdx < 0
            ? "Settlement executed ✓: seated participants claim payouts directly to their wallets."
            : "Settlement executed ✓: claim your payout directly to your wallet."
          : "Settled. Every seat was paid from escrow. No further action."
        : status.refunded
          ? "Closed via 72h self-rescue. Every funder received 100% back with zero TandaHBS penalty."
          : status.settled
            ? "Closed. Nothing more can be signed on this receipt."
            : status.executable
              ? "What happens next: all seats confirmed and the safety window cleared. Tap Execute to release payouts."
              : status.fully_confirmed
                ? "What happens next: once the last seat confirms, funds release automatically after the safety window so nobody can ghost a payout."
                : hold?.kind === 'open' && !STAGES[2].done
                  ? hasEscrowedFunds
                    ? "The 72-hour hold ended. Pull 100% of escrowed funds back below: zero TandaHBS penalty."
                    : "The 72-hour window closed with 0.00 escrowed: no funds were locked and nothing needs refunding."
                  : STAGES[2].done
                    ? "What happens next: once the last seat confirms, funds release automatically so nobody can ghost a payout."
                    : STAGES[1].done
                      ? Number(status?.total_expenses_units ?? 0) === 0
                        ? "What happens next: log the final bill total to start confirmations."
                        : "What happens next: start the settlement to freeze the split and open confirmations."
                      : "What happens next: the payer funds escrow so money sits with the contract, not a person.";
  // P2A-DEVICE-1 (owner phone catch 12-15): once a bill is SETTLED or EXPIRED
  // (refund door open past MAX_HOLD, or refunded), inviting more seats into
  // this receipt is dead affordance, the whole 'Invite your bill' block hides
  // so the 'Split again' control fits the phone screen.
  const inviteSuppressed =
    !!status &&
    (settledReleased ||
      status.settled === true ||
      status.refunded === true ||
      hold?.kind === 'open');
  // #247 DEFECT-1 (owner phone walkthrough 12-03): a settled / paid-out /
  // refunded receipt is CLOSED, zero active write buttons may survive inside
  // Details & advanced actions (fund, confirm, execute, claim, refund) or the
  // next-action face. The oracle flags settled/refunded even when the painted
  // stage lags; any one of them closes the whole contract surface (dead ⊆).
  const closed =
    dead ||
    STAGES[3].done ||
    status?.settled === true ||
    status?.refunded === true;
  // ONE next action on the face of the receipt; the contract wall goes in a drawer.
  const primaryId = dead ? null
    : closed ? null
      : status?.claimable && !viewerClaimed ? "claim"
        : status?.executable ? "execute"
          : STAGES[2].done && !status?.fully_confirmed && !viewerConfirmed ? "confirm"
            : status?.refund_window_open && viewerIsOwner !== false ? "refund"
              : hold?.kind === 'open' && !STAGES[2].done ? null
                : !STAGES[2].done && STAGES[1].done && Number(status?.total_expenses_units ?? 0) > 0 && viewerIsOwner !== false ? "initiate"
                  : !STAGES[2].done && STAGES[1].done && Number(status?.total_expenses_units ?? 0) === 0 && viewerIsOwner !== false ? "expense"
                    : "fund";
  const primaryCandidate =
    ACTIONS.find(
      (a) => a.id === primaryId && !(a.available && status && !a.available(status)),
    ) ?? null;
  const primary = primaryCandidate && viewerCanRun(primaryCandidate.id) ? primaryCandidate : null;
  // UX-TRUST §5 (owner brief 12-03): an action the bill state does not allow
  // is HIDDEN, not a grayed box with a second explanation line. The oracle
  // answer is the availability truth; unknown status stays optimistic (the
  // contract is the final gate and reverts narrate honestly).
  const advanced = ACTIONS.filter(
    (a) => a !== primary && !(status && !dead && a.available && !a.available(status)),
  ).filter((a) => viewerCanRun(a.id));

  const showStewardshipCallout =
    !!status &&
    !closed &&
    !dead &&
    !degraded &&
    (!!status.executable || (hold?.kind === 'open' && !STAGES[2].done && hasEscrowedFunds));

  const rosterWalletsKey = [
    ...(status?.seat_wallets ?? []),
    ...(status?.bill_owner ? [status.bill_owner] : []),
    ...(myWallet ? [myWallet] : []),
  ]
    .filter((w) => isAddress(w))
    .map((w) => w.toLowerCase())
    .filter((w, i, arr) => arr.indexOf(w) === i)
    .sort()
    .join(',');

  useEffect(() => {
    if (!rosterWalletsKey) return;
    const addrs = rosterWalletsKey
      .split(',')
      .filter((w): w is Address => isAddress(w));
    if (addrs.length === 0) return;
    let cancelled = false;
    lookupUsernamesForWallets(addrs)
      .then((byWallet) => {
        if (cancelled) return;
        setSeatHandles(
          new Map([...byWallet].map(([w, rec]) => [w.toLowerCase(), rec.username])),
        );
      })
      .catch(() => {
        /* fail-soft: short addresses stay rendered */
      });
    return () => {
      cancelled = true;
    };
  }, [rosterWalletsKey]);

  const historyLookupAddr = useMemo(() => {
    const candidate = myWallet || status?.bill_owner || '';
    return isAddress(candidate) ? candidate.toLowerCase() : '';
  }, [myWallet, status?.bill_owner]);

  useEffect(() => {
    if (
      !status ||
      dead ||
      degraded ||
      closed ||
      hasEscrowedFunds ||
      expiredUnfundedDraft ||
      !isAddress(historyLookupAddr) ||
      typeof fetch !== 'function'
    ) {
      return;
    }
    let cancelled = false;
    fetch(`/api/bills-for?address=${encodeURIComponent(historyLookupAddr)}&live=1`, {
      cache: 'no-store',
    })
      .then((r) => (r && r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && Array.isArray(d?.bills)) {
          setHistoryBills(d.bills);
        }
      })
      .catch(() => {
        /* fail-soft: history suggestions remain optional */
      });
    return () => {
      cancelled = true;
    };
  }, [
    status,
    dead,
    degraded,
    closed,
    hasEscrowedFunds,
    expiredUnfundedDraft,
    historyLookupAddr,
  ]);

  const urlAmount = urlContext.amount;
  const urlWho = urlContext.who;
  const rawPlanned = urlAmount ?? savedCtx?.plannedAmount ?? null;
  const plannedAmount =
    rawPlanned && isValidDraftDecimal(rawPlanned, sym === 'WLD' ? 'WLD' : 'USDC')
      ? normalizeDisplayDecimal(rawPlanned)
      : null;
  const showPlannedDraft =
    Boolean(plannedAmount) &&
    !hasEscrowedFunds &&
    !closed &&
    !expiredUnfundedDraft &&
    !degraded;

  const myHandle = myWallet
    ? seatHandles.get(myWallet.toLowerCase()) ??
      savedCtx?.handles?.[myWallet.toLowerCase()]
    : undefined;
  const ownerHandle = status?.bill_owner
    ? seatHandles.get(status.bill_owner.toLowerCase()) ??
      savedCtx?.handles?.[status.bill_owner.toLowerCase()] ??
      urlWho ??
      undefined
    : urlWho ?? undefined;

  const viewerRefLower = (myWallet || status?.bill_owner || '').toLowerCase() || null;
  const peerSeatSet = new Set(
    (status?.seat_wallets ?? [])
      .filter((w) => isAddress(w))
      .map((w) => w.toLowerCase())
      .filter((w) => !viewerRefLower || w !== viewerRefLower),
  );
  if (
    status?.bill_owner &&
    isAddress(status.bill_owner) &&
    (!viewerRefLower || status.bill_owner.toLowerCase() !== viewerRefLower)
  ) {
    peerSeatSet.add(status.bill_owner.toLowerCase());
  }
  const contactProfile =
    deriveContactProfiles({
      bills: historyBills.filter(
        (b) => b.bill_id?.toLowerCase() !== billId.toLowerCase(),
      ),
      localContacts: readLocalContacts(myWallet ?? status?.bill_owner ?? null),
      handles: seatHandles,
      excludeWallet: myWallet ?? status?.bill_owner ?? null,
    }).find((cp) => peerSeatSet.has(cp.address.toLowerCase())) ?? null;

  const totalExp = Number(status?.total_expenses_units ?? 0);
  const seatCnt = Number(status?.active_seats ?? status?.seat_wallets?.length ?? 0);
  const fundSuggestions = buildSmartFundSuggestions({
    dec,
    sym,
    seatCount: seatCnt,
    onChainExpenseUnits: totalExp,
    urlAmount,
    savedCtx,
    contactProfile,
  });

  const upgradeSeats: Address[] = (() => {
    const rawSeats = (status?.seat_wallets ?? []).filter((w): w is Address => isAddress(w));
    if (rawSeats.length > 0) return rawSeats.map((w) => getAddress(w) as Address);
    if (status?.bill_owner && isAddress(status.bill_owner)) {
      return [getAddress(status.bill_owner) as Address];
    }
    return [];
  })();

  const upgradeTotalAmt: string | null = (() => {
    if (plannedAmount) return plannedAmount;
    if (contactProfile?.lastAmount && isValidDraftDecimal(contactProfile.lastAmount, sym === 'WLD' ? 'WLD' : 'USDC')) {
      return normalizeDisplayDecimal(contactProfile.lastAmount);
    }
    const trimmed = fundAmt.trim();
    if (trimmed && isValidDraftDecimal(trimmed, sym === 'WLD' ? 'WLD' : 'USDC')) {
      return normalizeDisplayDecimal(trimmed);
    }
    return null;
  })();

  useEffect(() => {
    if (userEditedFund.current) return;
    if (fundAmt !== '') return;
    if (!status || dead || degraded || closed) return;
    if (fundSuggestions.autoFillAmount) {
      setFundAmt(fundSuggestions.autoFillAmount);
    }
  }, [fundAmt, fundSuggestions.autoFillAmount, status, dead, degraded, closed]);

  useEffect(() => {
    if (userEditedExpense.current) return;
    if (expenseAmt !== '') return;
    if (!status || dead || degraded || closed) return;
    if (au > 0) {
      const matched = fixedAmount(status.amount_units, dec, 2, '');
      if (matched && Number(matched) > 0) {
        setExpenseAmt(matched);
      }
    }
  }, [expenseAmt, au, status, dec, dead, degraded, closed]);

  const hasLifecycleFeedback =
    lastAction.current !== 'recreate' &&
    (lifecycle.isTracking || lifecycle.stage === 'failed' || pending !== null);
  const signFeedbackNode =
    intent || hasLifecycleFeedback || txState ? (
      <div
        ref={feedbackAnchorRef}
        data-testid="bill-sign-feedback"
        className="flex flex-col gap-2"
      >
        {intent && intent.spec.id === 'fund' && (() => {
          const nowSec = Math.floor(Date.now() / 1000);
          const amtMinor = parseTokenAmount(intent.amount ?? '0', dec);
          const windowEndSec =
            status?.expires_at && status.expires_at > 0
              ? status.expires_at
              : status?.initiated_at && status?.max_hold
                ? status.initiated_at + status.max_hold
                : status && !degraded && !dead
                  ? nowSec + holdConstantsFor(CHAIN.chainId).MAX_HOLD_SEC
                  : undefined;
          const activeTok = status?.token ?? hydratedToken;
          const symbolFor = (addr: string) =>
            tokensForChain(CHAIN.chainId).find(
              (t) => t.address.toLowerCase() === addr.toLowerCase(),
            )?.symbol ??
            (activeTok && addr.toLowerCase() === activeTok.toLowerCase()
              ? sym
              : undefined);
          const inWorldApp = isWorldAppRuntime();
          const spenderAddr = inWorldApp
            ? isAddress(billId)
              ? getAddress(billId)
              : DEPLOY_STATE.factory
            : cloneUsesRouter(status?.bill_router) && TANDA_ROUTER
              ? TANDA_ROUTER
              : isAddress(billId)
                ? getAddress(billId)
                : DEPLOY_STATE.factory;
          const card = deriveWitnessCard(
            status && !degraded && !dead
              ? {
                  billId,
                  intentHash: billId,
                  payers: status.active_seats ?? status.seat_wallets?.length ?? undefined,
                  mOfN: status.active_seats ?? status.seat_wallets?.length ?? undefined,
                  shareMinor: amtMinor,
                  decimals: dec,
                  asset: billTokenAddr,
                  windowEndSec,
                }
              : null,
            inWorldApp
              ? {
                  token: billTokenAddr,
                  amountMinor: amtMinor ?? undefined,
                  sameTxOnly: true,
                  spender: spenderAddr,
                }
              : {
                  token: billTokenAddr,
                  amountMinor: amtMinor ?? undefined,
                  expirationSec: nowSec + DEFAULT_DEPOSIT_TTL,
                  spender: spenderAddr,
                },
            nowSec,
            symbolFor,
          );
          return (
            <GuardianVisionCard
              card={card}
              onSign={() => void signAndTrack(intent)}
              onDismiss={() => {
                setIntent(null);
                setTxState("Sign cancelled. Nothing was sent.");
              }}
            />
          );
        })()}

        {intent && intent.spec.id !== 'fund' && (
          <ConfirmPreview
            summary={intentSummary(intent)}
            onConfirm={() => void signAndTrack(intent)}
            onCancel={() => { setIntent(null); setTxState("Sign cancelled. Nothing was sent."); }}
          />
        )}

        {lastAction.current !== 'recreate' && (lifecycle.isTracking || pending !== null) && (
          <TxFlightStrip
            snapshot={lifecycle.snapshot}
            captionTestId="lifecycle-stage"
            onRetry={lifecycle.retry}
          />
        )}
        {lastAction.current !== 'recreate' && lifecycle.stage === 'failed' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-700/50 bg-red-950/30 px-3 py-2">
            <p role="status" data-testid="lifecycle-stuck" className="break-all text-xs text-red-300">
              {stuckMessage(lifecycle.snapshot)}
            </p>
            <button type="button" onClick={lifecycle.retry} className="min-h-[44px] rounded-lg border border-red-600 px-3 py-1.5 text-xs text-red-200">
              Retry tracking
            </button>
          </div>
        )}
        {txState && (
          <p role="status" data-testid="bill-tx-state" className="rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-center text-xs text-neutral-300">
            {txState}
          </p>
        )}
      </div>
    ) : null;

  const isCanaryReceipt = Boolean(
    (status?.bill_owner && isCanaryHba(status.bill_owner)) ||
      (Array.isArray(status?.seat_wallets) && status.seat_wallets.some((w) => isCanaryHba(w))),
  );
  const viewerOwnsOrSeated =
    Boolean(myWallet) &&
    !isCanaryReceipt &&
    (viewerIsOwner === true ||
      viewerSeatIdx >= 0 ||
      Boolean(savedCtx) ||
      historyBills.some((b) => b.bill_id?.toLowerCase() === billId.toLowerCase()));
  const backHref = openedFromProofs || !viewerOwnsOrSeated ? '/proofs' : '/profile#splits';
  const backLabel = openedFromProofs || !viewerOwnsOrSeated ? '← Live Proofs' : '← My TandaBill Splits';

  return (
    <div className="flex flex-col gap-6" data-testid="bill-screen">
      <section className="tb-v3-card" data-testid="bill-header">
        <div className="mb-1 flex items-center justify-between gap-2">
          <Link
            href={backHref}
            data-testid="bill-top-back-link"
            className="inline-flex min-h-[28px] items-center text-[12px] font-semibold text-[#94A3B8] hover:text-[#F1F5F9] hover:underline"
          >
            {backLabel}
          </Link>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p data-testid="bill-title" className="text-lg font-semibold tracking-tight text-[#F5F7FA]">{sym} bill receipt</p>
          {isCanaryReceipt && (
            <span
              data-testid="bill-protocol-canary"
              className="text-[12px] font-medium text-[#EC4899]"
            >
              Protocol Canary · Sponsored HBA
            </span>
          )}
        </div>
        <details className="mt-0.5" data-testid="bill-address-details">
          <summary className="inline-flex min-h-[36px] cursor-pointer items-center text-[12px] font-mono text-[#94A0B8]">{billId.slice(0, 10)}…{billId.slice(-6)}</summary>
          <p className="break-all pt-1 font-mono text-[11px] text-[#94A0B8]" data-testid="bill-address-full">{billId}</p>
          {isAddress(billId) && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="bill-copy-address"
                onClick={() => {
                  void navigator.clipboard?.writeText(getAddress(billId)).catch(() => {});
                  void fireHaptic('impact');
                  setAddrCopied(true);
                  setTimeout(() => setAddrCopied(false), 2000);
                }}
                className="v3-well-btn min-h-[40px] rounded-xl border-0 bg-[#171E2C] px-3 text-xs font-semibold text-[#F5F7FA]"
              >
                {addrCopied ? 'Contract copied ✓' : 'Copy contract'}
              </button>
              <a
                data-testid="bill-header-explorer"
                href={`${CHAIN.explorerBase}/address/${getAddress(billId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="v3-well-btn inline-flex min-h-[40px] items-center rounded-xl border-0 bg-[#171E2C] px-3 text-xs font-semibold text-[#EC4899]"
              >
                Verify on Worldscan ↗
              </a>
            </div>
          )}
        </details>
        <p data-testid="bill-state" className="mt-1 text-sm font-semibold text-[#F5F7FA]">
          {status ? (degraded ? 'Chain state temporarily unavailable'
            : status.refunded ? 'Refunded via 72h self-rescue ✓'
            : STAGES[3].done ? 'Paid out ✓'
            : settledReleased ? 'Settled ✓: ready to claim'
            : STAGES[2].done ? (status.executable ? "Confirmed ✓ Ready to execute payout" : status.fully_confirmed ? "Confirmed ✓ Safety window active" : "Confirmed · awaiting remaining seats")
            : STAGES[1].done ? "Funded · Escrow holds the money"
            : hold?.kind === 'open' && !hasEscrowedFunds ? "Window closed · No funds were escrowed"
            : status.missing ? "Bill not found on World Chain"
            : "Created · Waiting on funding")
            : 'Reading the chain…'}
        </p>
        {degraded && <StaleBanner kind="degraded" />}
        {status?.missing ? (
          <div data-testid="bill-missing-note" className="v3-well mt-3 border-0 bg-[#171E2C] p-3">
            <p className="text-[13px] leading-[19px] text-[#F7931A]">
              We could not find this bill on World Chain. Check the link or browse live receipts.
            </p>
          </div>
        ) : null}
        {!status?.missing && status?.amount_units != null && (
          <p data-testid="bill-money" className="mt-1 text-[13px] tabular-nums text-[#EC4899]">
            {Number(status.amount_units) > 0
              ? `${fixedAmount(status.amount_units, dec, 2, "0.00")} ${sym} escrowed`
              : committedUnits > 0 && !settledReleased && !status.refunded
                ? `${fixedAmount(status.committed_units, dec, 2, "0.00")} ${sym} committed in escrow · awaiting release`
                : Number(status.settled_units ?? 0) > 0
                  ? `${fixedAmount(status.settled_units, dec, 2, "0.00")} ${sym} settled, ${allClaimed ? "paid out in full" : "ready to claim"}`
                  : status.refunded
                    ? "Returned in full via 72h self-rescue"
                    : `0.00 ${sym} escrowed`}
          </p>
        )}
        {!status?.missing && showPlannedDraft && plannedAmount && (
          <p
            data-testid="bill-planned-badge"
            className="mt-1.5 inline-flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-[#EC4899] tabular-nums"
          >
            <span>{`Planned split: ${plannedAmount} ${sym}`}</span>
            {savedCtx?.note && <span className="text-[#94A0B8]">{`· ${savedCtx.note}`}</span>}
            {!savedCtx?.note && urlWho && (
              <span className="text-[#94A0B8]">{`· from @${urlWho}`}</span>
            )}
          </p>
        )}
        {!status?.missing && (
          <p data-testid="bill-source-badge" className="mt-2 text-[12px] text-[#94A0B8]">
            {!status
              ? "Reading chain. The first answer can take a few seconds."
              : degraded
                ? "Chain read degraded. Retry on refresh."
                : status.source === "snapshot"
                  ? `Snapshot receipt · ${CHAIN.shortLabel} block ${String(status.as_of_block ?? "")}`
                  : `Live readback · ${CHAIN.shortLabel} · just now`}
          </p>
        )}
        {!status?.missing && signedOut && (
          <p data-testid="bill-readonly-status" className="v3-well mt-2 border-0 bg-[#171E2C] px-3 py-2 text-[12px] text-[#94A0B8]">
            Read-only view: this bill is shown for transparency. Sign in to fund, confirm or claim.
          </p>
        )}
        {!signedOut && myWallet && !closed && !dead && (
          <div className="mt-2 flex justify-start">
            <WalletRailStatus sessionWallet={myWallet} testId="bill-wallet-rail" />
          </div>
        )}
        {!status?.missing && (
          <div data-testid="bill-stepper" className="mt-3 flex items-stretch gap-1" role="list" aria-label="Bill lifecycle">
            {STAGES.map((s) => {
              const visualDone =
                s.done ||
                (s.key === "funded" && committedUnits > 0) ||
                (s.key === "confirmed" && !!status?.fully_confirmed);
              return (
                <div key={s.key} role="listitem" className="flex flex-1 flex-col items-center gap-1" data-testid={`stage-${s.key}`} data-done={s.done ? "yes" : "no"}>
                  <div className={"h-1.5 w-full rounded-full " + (visualDone ? "bg-[#EC4899]" : "bg-[#242E42]")} />
                  <span className={"text-[0.6rem] font-semibold uppercase tracking-wide " + (visualDone ? "text-[#EC4899]" : "text-[#647087]")}>{s.label}</span>
                </div>
              );
            })}
          </div>
        )}
        {!status?.missing && (
          <p data-testid="bill-what-next" className="v3-well mt-3 border-0 bg-[#171E2C] px-3 py-2.5 text-[12px] font-medium text-[#F5F7FA]">
            {NEXT_LINE}
          </p>
        )}
        {!status?.missing && showStewardshipCallout && (
          <p
            data-testid="bill-stewardship-callout"
            className="v3-well mt-2 border-0 bg-[#171E2C] px-3 py-2 text-[11px] leading-relaxed text-[#94A0B8]"
          >
            Community Stewardship: this step is permissionless on World Chain, any participant or Steward can complete it ($0 platform fee, no trust-score penalty, eligible for Stewardship recognition).
          </p>
        )}
        {!status?.missing && status?.fully_confirmed && !status?.executable && !closed && safetyRemainingSec !== null && (
          <div
            data-testid="bill-safety-window"
            className="v3-well mt-2 flex items-center justify-between gap-2 border-0 bg-[#171E2C] px-3 py-2"
          >
            <p role="status" className="text-xs font-medium text-[#EC4899] tabular-nums">
              All seats confirmed ✓ · Payout release unlocks in {formatHoldClock(safetyRemainingSec)}.
            </p>
          </div>
        )}
        {/* PHASE 1C: MAX_HOLD expiry countdown + 1-tap refund once the door opens.
            #247 DEFECT-1: a closed receipt shows no refund door and no 1-tap.
            Smelling-Salts UX truth: an expired bill with 0.00 escrowed has no funds to pull back. */}
        {!status?.missing && hold !== null && !closed && (hold.kind === 'countdown' || hasEscrowedFunds) && (
          <div
            data-testid="hold-countdown"
            className="v3-well mt-2 flex flex-wrap items-center justify-between gap-3 border-0 bg-[#171E2C] px-3 py-2"
          >
            <p role="status" className={`text-xs font-medium tabular-nums ${hold.kind === 'open' ? 'text-[#EC4899]' : 'text-[#F7931A]'}`}>
              {hold.kind === 'countdown'
                ? !hasEscrowedFunds
                  ? plannedAmount
                    ? `Awaiting ${plannedAmount} ${sym} deposit (0.00 locked so far). Draft expires in ${formatHoldClock(hold.remainingSec)} if nobody funds.`
                    : `Unfunded $0.00 draft (zero funds locked). Draft expires in ${formatHoldClock(hold.remainingSec)} if nobody funds.`
                  : `Refund door opens in ${formatHoldClock(hold.remainingSec)}. Until then, cancel-early returns the escrow in full.`
                : "Refund door is open. The escrow is refundable now."}
            </p>
            {hold.kind === 'open' && (
              <button
                type="button"
                data-testid="refund-1tap"
                data-cta={signedOut ? undefined : true}
                disabled={pending !== null || signedOut}
                onClick={() => {
                  const targetId = status?.initiated ? 'refund' : 'refundExpired';
                  const spec = ACTIONS.find((a) => a.id === targetId);
                  if (spec) click(spec);
                }}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-40 ${
                  signedOut ? "bg-neutral-800 text-neutral-500" : "bg-rose-500 hover:bg-rose-600 text-[#0a0b10]"
                }`}
              >
                {pending === 'refund' || pending === 'refundExpired' ? 'Confirming…' : 'Refund now'}
              </button>
            )}
          </div>
        )}
      </section>

      {!dead && status && Array.isArray(status.seat_wallets) && status.seat_wallets.length > 0 && (
        <section
          data-testid="bill-roster"
          aria-label="Circle roster"
          className="flex flex-col gap-2 rounded-2xl border border-neutral-800 bg-neutral-900/75 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">
              Circle roster ({status.seat_wallets.length} {status.seat_wallets.length === 1 ? 'seat' : 'seats'})
            </p>
            <div
              data-testid="bill-consensus-heartbeat"
              aria-label="Live seat consensus heartbeat"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#171E2C] px-2.5 py-1"
            >
              {status.seat_wallets.map((w, idx) => {
                const claimed = status.claimed_mask != null && claimedMaskBits.includes(idx);
                const confirmed = confirmedMaskBits.includes(idx);
                const funded = Array.isArray(status.funded_wallets)
                  ? status.funded_wallets.some((fw) => fw.toLowerCase() === w.toLowerCase())
                  : false;
                const dotState = status.refunded
                  ? 'refunded'
                  : claimed
                    ? 'claimed'
                    : confirmed
                      ? 'confirmed'
                      : funded
                        ? 'funded'
                        : 'pending';
                const dotClass =
                  dotState === 'claimed' || dotState === 'confirmed'
                    ? 'bg-[#EC4899]'
                    : dotState === 'funded'
                      ? 'bg-[#EC4899]'
                      : dotState === 'refunded'
                        ? 'bg-[#F7931A]'
                        : 'bg-neutral-600 animate-pulse';
                return (
                  <span
                    key={`${w}-hb-${idx}`}
                    data-testid={`consensus-dot-${idx}`}
                    data-state={dotState}
                    title={`Seat ${idx + 1}: ${dotState}`}
                    className={`h-2 w-2 rounded-full ${dotClass}`}
                  />
                );
              })}
            </div>
            <span className="text-[0.68rem] text-neutral-400">
              $0 platform fee · {status.refunded ? 'Returned via self-rescue refund' : 'Settles via per-seat claim'}
            </span>
          </div>
          {myWallet && (
            <p data-testid="bill-viewer-role" className="text-[0.7rem] text-slate-400">
              Signed in as{' '}
              <span className="font-semibold text-neutral-200">
                {myHandle
                  ? `@${myHandle.replace(/^@+/, '')}`
                  : shortChecksumAddr(myWallet)}
              </span>
              {viewerSeatIdx >= 0
                ? ` · You are Seat ${viewerSeatIdx + 1} of ${status.seat_wallets.length}`
                : viewerIsOwner
                  ? ' · Bill creator'
                  : ' · Viewing receipt'}
            </p>
          )}
          <ul className="flex flex-col gap-1.5">
            {status.seat_wallets.map((w, idx) => {
              const lower = w.toLowerCase();
              const seatHandle = seatHandles.get(lower) ?? savedCtx?.handles?.[lower];
              const isYou = !!myWallet && lower === myWallet.toLowerCase();
              const isCreator = !!status.bill_owner && lower === status.bill_owner.toLowerCase();
              const hasFundedList = Array.isArray(status.funded_wallets) && status.funded_wallets.length > 0;
              const isFunded = Array.isArray(status.funded_wallets)
                ? status.funded_wallets.some((fw) => fw.toLowerCase() === lower)
                : false;
              const isConfirmed = confirmedMaskBits.includes(idx);
              const isClaimed = status.claimed_mask != null && claimedMaskBits.includes(idx);
              const windowClosedUnfunded =
                !status.refunded &&
                !status.settled &&
                !settledReleased &&
                !status.initiated &&
                hold?.kind === 'open' &&
                !hasEscrowedFunds;
              const pill = isClaimed
                ? { text: 'Claimed ✓', cls: 'bg-[#EC4899]/12 text-[#EC4899]' }
                : status.refunded
                  ? isFunded || (!hasFundedList && isCreator)
                    ? { text: 'Returned ✓', cls: 'bg-[#EC4899]/12 text-[#EC4899]' }
                    : { text: 'Closed', cls: 'bg-[#242E42] text-[#94A3B8]' }
                  : status.settled || settledReleased
                    ? isFunded || isConfirmed
                      ? { text: 'Settled ✓', cls: 'bg-[#EC4899]/12 text-[#EC4899]' }
                      : { text: 'Closed', cls: 'bg-[#242E42] text-[#94A3B8]' }
                    : windowClosedUnfunded
                      ? { text: 'Closed', cls: 'bg-[#242E42] text-[#94A3B8]' }
                      : isConfirmed
                        ? { text: 'Confirmed ✓', cls: 'bg-[#EC4899]/12 text-[#EC4899]' }
                        : isFunded || committedUnits > 0
                          ? { text: 'Funded', cls: 'bg-[#EC4899]/12 text-[#EC4899]' }
                          : { text: 'Pending', cls: 'bg-[#242E42] text-[#94A3B8]' };
              return (
                <li
                  key={w}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#171E2C] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {(() => {
                      const rowState = status.refunded
                        ? 'refunded'
                        : isClaimed
                          ? 'claimed'
                          : isConfirmed
                            ? 'confirmed'
                            : isFunded
                              ? 'funded'
                              : 'pending';
                      const rowDotClass =
                        rowState === 'claimed' || rowState === 'confirmed'
                          ? 'bg-[#EC4899]'
                          : rowState === 'funded'
                            ? 'bg-[#EC4899]'
                            : rowState === 'refunded'
                              ? 'bg-[#F7931A]'
                              : 'bg-neutral-600 animate-pulse';
                      return (
                        <span
                          data-testid={`roster-seat-dot-${idx}`}
                          data-state={rowState}
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 rounded-full ${rowDotClass}`}
                        />
                      );
                    })()}
                    {seatHandle && (
                      <span className="truncate font-semibold text-[#F1F5F9]">
                        @{seatHandle.replace(/^@+/, '')}
                      </span>
                    )}
                    <span className={seatHandle ? "font-mono text-[10px] text-slate-400" : "font-mono text-neutral-200"}>
                      {seatHandle ? `(${shortChecksumAddr(w)})` : shortChecksumAddr(w)}
                    </span>
                    {isCreator && <span className="text-[0.65rem] text-neutral-400">· Creator</span>}
                    {isYou && (
                      <span className="rounded-full bg-[#EC4899]/15 px-2 py-0.5 text-[0.65rem] font-semibold text-[#EC4899]">
                        You
                      </span>
                    )}
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[0.65rem] font-semibold ${pill.cls}`}>
                    {pill.text}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!dead && !closed && !degraded && isAddress(billId) && (openTableUrlCfg.openTable || openTableRecord?.openTable === true) && (() => {
        const otSeats = openTableRecord?.targetSeats ?? openTableUrlCfg.targetSeats ?? 3;
        const otOpenLimit = Math.max(1, otSeats - 1);
        const otClaims = openTableRecord?.claims ?? [];
        const onChainLowers = new Set((status?.seat_wallets ?? []).map((w) => w.toLowerCase()));
        const myLower = myWallet?.toLowerCase() ?? '';
        const alreadyClaimed = !!myLower && otClaims.some((c) => c.wallet.toLowerCase() === myLower);
        const alreadyOnChain = !!myLower && onChainLowers.has(myLower);
        const otFull = otClaims.length >= otOpenLimit;
        const otAmt = au > 0 || su > 0 ? fixedAmount(au > 0 ? au : su, dec, 6, undefined) : plannedAmount ?? undefined;
        const otClaimUrl = buildOpenTableClaimUrl({
          host: openTableHost,
          bill: getAddress(billId),
          seats: otSeats,
          amount: otAmt,
          token: sym === 'WLD' ? 'WLD' : 'USDC',
        });
        const otQr = qrSvg(otClaimUrl);
        return (
          <section
            data-testid="bill-open-table-card"
            aria-label="Open Table seat claim"
            className="obsidian-tonal-well flex flex-col gap-3 rounded-2xl border border-[#EC4899]/35 p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-50">Open Table Split</h3>
                  <span
                    data-testid="bill-open-table-counter"
                    className="rounded-full border border-[#EC4899]/40 bg-[#EC4899]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#EC4899]"
                  >
                    {otClaims.length} / {otOpenLimit} open seats claimed ({otSeats} total)
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  Organizer holds seat 1. Participants sign in with a wallet to claim an open chair, then the organizer approves each seat on-chain.
                </p>
              </div>
              <div className="shrink-0 rounded-xl bg-[#F8FAFC] p-2">
                <svg
                  viewBox={`0 0 ${otQr.size} ${otQr.size}`}
                  width={92}
                  height={92}
                  role="img"
                  aria-label="Open Table split QR code"
                  data-testid="bill-open-table-qr"
                >
                  <path d={otQr.d} fill="#06090F" />
                </svg>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="bill-open-table-copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(otClaimUrl).catch(() => {});
                  setOpenTableCopied(true);
                  setTimeout(() => setOpenTableCopied(false), 1800);
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#EC4899]/45 bg-[#EC4899]/15 px-3.5 text-xs font-semibold text-[#EC4899] transition hover:border-[#EC4899] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
              >
                Copy Protected Link
              </button>
              <span
                role="status"
                aria-live="polite"
                data-testid="bill-open-table-copy-status"
                className="text-xs font-medium text-emerald-300"
              >
                {openTableCopied ? "Copied Open Table link" : ""}
              </span>
            </div>

            {signedOut ? (
              <button
                type="button"
                data-testid="bill-open-table-signin"
                onClick={() => {
                  if (isWorldAppRuntime()) {
                    void signInAtIntent(`/bills/${billId}?openTable=1&seats=${otSeats}`);
                  } else {
                    setOpenTableAuthOpen(true);
                  }
                }}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-rose-500 px-4 text-sm font-bold text-[#0a0b10] transition hover:bg-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
              >
                Sign in to claim open seat
              </button>
            ) : !alreadyOnChain && !alreadyClaimed && !otFull ? (
              <button
                type="button"
                data-testid="bill-open-table-claim"
                disabled={openTableBusy}
                onClick={async () => {
                  if (!myWallet) return;
                  setOpenTableBusy(true);
                  setOpenTableErr(null);
                  try {
                    const res = await fetch('/api/open-table', {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({
                        action: 'claim',
                        bill: billId,
                        targetSeats: otSeats,
                        wallet: myWallet,
                        handle: myHandle ?? sessionHandle,
                      }),
                    });
                    const payload = (await res.json()) as {
                      error?: string;
                      openTable?: boolean;
                      targetSeats?: OpenTableSeatCount;
                      claims?: Array<{ wallet: string; handle: string | null; claimedAtIso: string }>;
                    };
                    if (!res.ok) {
                      setOpenTableErr(payload.error ?? 'Could not claim open seat.');
                    } else if (Array.isArray(payload.claims)) {
                      setOpenTableRecord({
                        openTable: Boolean(payload.openTable ?? true),
                        targetSeats: payload.targetSeats ?? otSeats,
                        claims: payload.claims,
                      });
                    }
                  } catch {
                    setOpenTableErr('Could not reach Open Table service right now.');
                  } finally {
                    setOpenTableBusy(false);
                  }
                }}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-rose-500 px-4 text-sm font-bold text-[#0a0b10] transition hover:bg-rose-600 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]"
              >
                {openTableBusy ? "Claiming seat…" : "Claim open seat"}
              </button>
            ) : alreadyClaimed && !alreadyOnChain ? (
              <p data-testid="bill-open-table-pending" className="text-xs font-medium text-amber-200">
                Seat claimed · waiting for organizer on-chain approval.
              </p>
            ) : alreadyOnChain ? (
              <p data-testid="bill-open-table-onchain" className="text-xs font-medium text-emerald-300">
                You hold a confirmed seat on this split.
              </p>
            ) : null}

            {openTableErr && (
              <p role="alert" data-testid="bill-open-table-error" className="text-xs font-medium text-rose-300">
                {openTableErr}
              </p>
            )}

            {otClaims.length > 0 && (
              <ul data-testid="bill-open-table-claims" className="flex flex-col gap-2 pt-1">
                {otClaims.map((claim, claimIdx) => {
                  const approved = onChainLowers.has(claim.wallet.toLowerCase());
                  return (
                    <li
                      key={claim.wallet}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-800 bg-neutral-950/60 px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {claim.handle && (
                          <span className="truncate font-semibold text-[#EC4899]">@{claim.handle}</span>
                        )}
                        <span className={claim.handle ? "font-mono text-[10px] text-slate-400" : "font-mono text-slate-200"}>
                          {claim.handle ? `(${shortChecksumAddr(claim.wallet)})` : shortChecksumAddr(claim.wallet)}
                        </span>
                      </div>
                      {approved ? (
                        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                          Approved on-chain ✓
                        </span>
                      ) : viewerIsOwner === true ? (
                        <button
                          type="button"
                          data-testid={`bill-open-table-approve-${claimIdx}`}
                          disabled={pending !== null || intent !== null}
                          onClick={() => {
                            const built = laneAddSeat(
                              billId as Address,
                              claim.wallet as Address,
                              status?.bill_router,
                            );
                            setIntentOrigin('primary');
                            setIntent({
                              spec: {
                                id: 'addSeat',
                                label: 'Approve seat on-chain',
                                hint: 'Registers the claimed participant wallet onto the bill roster.',
                                verb: 'addSeat',
                              },
                              ops: built.ops,
                            });
                          }}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition hover:border-emerald-400 disabled:opacity-40"
                        >
                          Approve seat on-chain
                        </button>
                      ) : (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                          Waiting on organizer
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {openTableAuthOpen && (
              <InAppAuthDialog
                open={openTableAuthOpen}
                redirectPath={`/bills/${billId}?openTable=1&seats=${otSeats}`}
                onClose={() => setOpenTableAuthOpen(false)}
                title="Sign in to claim an open seat"
              />
            )}
          </section>
        );
      })()}

      {status?.unclaimed_payouts === true && !viewerClaimed && !status?.refunded && !dead && !degraded && isAddress(billId) && (
        <section
          data-testid="bill-unclaimed-payout"
          className="flex flex-col gap-2 rounded-2xl border border-rose-500/40 bg-neutral-900 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-neutral-100">
                {signedOut || viewerSeatIdx < 0
                  ? "Participant payout claim: settlement ready for participants to claim"
                  : "Your settlement payout is ready to claim"}
              </p>
              <p className="text-xs text-neutral-400">
                {signedOut || viewerSeatIdx < 0
                  ? "Executed on World Chain. Seated participants can claim their share into their wallet."
                  : "Executed on-chain. Pull your share straight into your wallet."}
              </p>
            </div>
            <button
              type="button"
              data-testid="claim-payout-btn"
              data-cta={signedOut ? undefined : true}
              disabled={pending !== null || intent !== null || signedOut}
              onClick={() => {
                const spec = ACTIONS.find((a) => a.id === 'claim');
                if (spec) click(spec);
              }}
              className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-40 ${
                signedOut ? "bg-neutral-800 text-neutral-500" : "bg-rose-500 hover:bg-rose-600 text-[#0a0b10]"
              }`}
            >
              {signedOut ? "Sign in to claim" : pending === 'claim' ? "Confirming…" : "Claim my payout"}
            </button>
          </div>
        </section>
      )}

      {hitInvalidContract && upgradeSeats.length > 0 && !closed && !dead && !degraded && (
        <section
          data-testid="bill-legacy-rail-upgrade"
          aria-label="World App contract rail upgrade"
          className="flex flex-col gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4"
        >
          <p className="text-sm font-semibold text-amber-200">
            World App blocked that contract call: switch to a fresh bill
          </p>
          <p className="text-xs leading-relaxed text-neutral-300">
            This bill contract needs a newer World App allowlist entry. Zero funds moved: launch a fresh World App bill for this exact {upgradeSeats.length}-seat circle in one tap.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="bill-recreate-router-cta"
              data-cta={signedOut ? undefined : true}
              disabled={pending !== null || intent !== null || signedOut}
              onClick={() => void launchUpgradeBill(upgradeSeats, upgradeTotalAmt)}
              className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-40 ${
                signedOut ? "bg-neutral-800 text-neutral-500" : "bg-rose-500 hover:bg-rose-600 text-[#0a0b10]"
              }`}
            >
              {signedOut
                ? "Sign in to launch World App bill"
                : pending === 'recreate'
                  ? "Launching World App bill…"
                  : `Launch World App bill${upgradeTotalAmt ? ` (${upgradeTotalAmt} ${sym})` : ''}`}
            </button>
            {isAddress(billId) && (
              <Link
                href={`/create?draft=${encodeURIComponent(
                  JSON.stringify({
                    from: getAddress(billId),
                    amount: upgradeTotalAmt ?? '0.20',
                    seats: upgradeSeats.slice(0, 5),
                  }),
                )}`}
                data-testid="bill-recreate-edit-draft"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-neutral-700 px-3 text-xs font-semibold text-neutral-200"
              >
                Edit circle or amount first →
              </Link>
            )}
          </div>
          {pending === 'recreate' && lifecycle.isTracking && (
            <p role="status" data-testid="bill-recreate-status" className="text-xs text-[#EC4899]">
              {stageCaption(lifecycle.snapshot)}
            </p>
          )}
          {recreatedBill && (
            <Link
              href={`/bills/${recreatedBill}${upgradeTotalAmt ? `?amount=${encodeURIComponent(upgradeTotalAmt)}` : ''}`}
              data-testid="bill-recreate-open"
              className="text-xs font-semibold text-emerald-300 underline"
            >
              Open new World App bill ({shortChecksumAddr(recreatedBill)}) →
            </Link>
          )}
          {recreateErr && (
            <p role="status" data-testid="bill-recreate-error" className="text-xs text-amber-300">
              {recreateErr}
            </p>
          )}
        </section>
      )}

      {status && !dead && !degraded && !closed && hold?.kind !== 'open' && (() => {
        const creatorLabel = ownerHandle
          ? `@${ownerHandle.replace(/^@+/, '')}`
          : status.bill_owner && isAddress(status.bill_owner)
            ? shortChecksumAddr(status.bill_owner)
            : 'the bill creator';
        const isObserver = signedOut || viewerSeatIdx < 0;
        const turnInfo = (() => {
          if (status.claimable && !viewerClaimed) {
            return isObserver
              ? {
                  step: 4,
                  badge: 'Payout ready · Participant claim',
                  badgeCls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
                  title: 'Step 4 of 4: Seated participants claim payouts',
                  detail: 'Settlement executed on World Chain. Seated participants sign in to claim payouts directly from escrow ($0 platform fee).',
                }
              : {
                  step: 4,
                  badge: 'Your turn · Payout ready',
                  badgeCls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
                  title: 'Step 4 of 4: Claim your share to your wallet',
                  detail: 'Settlement executed on-chain. Tap Claim payout to pull your share directly out of escrow ($0 platform fee).',
                };
          }
          if (status.executable) {
            return isObserver
              ? {
                  step: 4,
                  badge: 'Payout release ready',
                  badgeCls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
                  title: 'Step 4 of 4: Safety timer complete, payouts ready to release',
                  detail: 'All seats confirmed and the safety window elapsed. Seated participants can sign in to release payouts.',
                }
              : {
                  step: 4,
                  badge: 'Your turn · Anyone can finish',
                  badgeCls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
                  title: 'Step 4 of 4: Safety timer complete, release payouts',
                  detail: 'All seats confirmed and the safety window elapsed. Tap Execute below to unlock payouts for every seat.',
                };
          }
          if (STAGES[2].done && status.fully_confirmed) {
            return {
              step: 3,
              badge: 'Safety timer active',
              badgeCls: 'border-[#EC4899]/40 bg-[#EC4899]/15 text-[#EC4899]',
              title: 'Step 3 of 4: Everyone confirmed, waiting on timer',
              detail: 'When the countdown hits 0:00, anyone in the circle can tap Execute to unlock claims.',
            };
          }
          if (STAGES[2].done) {
            if (!viewerConfirmed && viewerCanRun('confirm')) {
              return {
                step: 3,
                badge: 'Your turn · Confirm split',
                badgeCls: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
                title: 'Step 3 of 4: Confirm the final split amount',
                detail: 'Tap Confirm settlement below to agree on the total and start the safety release timer.',
              };
            }
            return {
              step: 3,
              badge: 'Waiting on remaining seats',
              badgeCls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
              title: 'Step 3 of 4: Your confirmation is locked',
              detail: 'Waiting on the remaining seat(s) to confirm from their wallet before payouts can unlock.',
            };
          }
          if (STAGES[1].done) {
            const hasTotal = Number(status.total_expenses_units ?? 0) > 0;
            if (viewerIsOwner !== false) {
              return {
                step: 2,
                badge: 'Your turn · Creator step',
                badgeCls: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
                title: hasTotal
                  ? 'Step 2 of 4: Open confirmations for everyone'
                  : 'Step 2 of 4: Confirm final total & start settlement',
                detail: hasTotal
                  ? 'Tap Start settlement below to freeze the split so every seat can confirm.'
                  : 'Escrow is funded. Tap Log expense (pre-filled to match escrow), then tap Start settlement so your circle can confirm.',
              };
            }
            return {
              step: 2,
              badge: 'Waiting on creator',
              badgeCls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
              title: `Step 2 of 4: Waiting on ${creatorLabel} to lock the split`,
              detail: hasTotal
                ? `The final total is set. Once ${creatorLabel} taps Start settlement, your Confirm button appears right here.`
                : `Escrow holds funds. Only bill creator ${creatorLabel} can lock the expense total and open confirmations, you are up next in Step 3.`,
            };
          }
          return {
            step: 1,
            badge: 'Your turn · Fund share',
            badgeCls: 'border-[#EC4899]/40 bg-[#EC4899]/15 text-[#EC4899]',
            title: 'Step 1 of 4: Deposit your share into escrow',
            detail: 'Review or adjust your amount below and tap Sign. Funds sit in neutral escrow until every seat confirms (or refund after the 72h hold).',
          };
        })();
        return (
          <section
            data-testid="bill-turn-guide"
            aria-label="How to complete this bill"
            className="flex flex-col gap-2 rounded-2xl border border-neutral-800 bg-neutral-900/80 p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                data-testid="bill-turn-pill"
                className={`rounded-full border px-2.5 py-0.5 text-[0.7rem] font-semibold ${turnInfo.badgeCls}`}
              >
                {turnInfo.badge}
              </span>
              <span className="text-[0.7rem] text-neutral-400">
                $0 platform fee · self-custody escrow
              </span>
            </div>
            <p className="text-xs font-semibold text-neutral-100">{turnInfo.title}</p>
            <p className="text-xs leading-relaxed text-neutral-400">{turnInfo.detail}</p>
            <div className="grid grid-cols-4 gap-1 pt-0.5 text-[0.65rem] font-semibold">
              {[
                { n: 1, label: '1. Fund' },
                { n: 2, label: '2. Lock split' },
                { n: 3, label: '3. Confirm' },
                { n: 4, label: '4. Payout' },
              ].map((s) => {
                const done = s.n < turnInfo.step;
                const current = s.n === turnInfo.step;
                return (
                  <span
                    key={s.n}
                    className={`rounded-lg px-1.5 py-1 text-center ${
                      done
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : current
                          ? 'bg-[#EC4899]/20 text-[#EC4899] ring-1 ring-[#EC4899]/40'
                          : 'bg-neutral-950/70 text-neutral-500'
                    }`}
                  >
                    {done ? `✓ ${s.label.slice(3)}` : s.label}
                  </span>
                );
              })}
            </div>
          </section>
        );
      })()}

      {primary && (
        <section className="flex flex-col gap-2" data-testid="bill-next-action" aria-label="Next action">
        {[primary].map((a) => {
          // #247 DEFECT-1: a closed receipt blocks every write, whatever the
          // per-action availability says.
          const locked = signedOut && !!a.money;
          const escrowedText =
            a.amountField === 'expense' && Number(status?.amount_units ?? 0) > 0
              ? fixedAmount(status?.amount_units, dec, 2, undefined)
              : undefined;
          const activeInput =
            a.amountField === 'expense'
              ? expenseAmt.trim()
              : a.amountField === 'fund'
                ? fundAmt.trim()
                : '';
          return (
            <div key={a.id} className="flex flex-col gap-2 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-neutral-100">
                  {locked && a.id === 'claim' ? 'Seated participants claim payouts' : a.label}
                </span>
                <button
                  type="button"
                  data-testid={`action-${a.id}`}
                  data-cta={locked || degraded ? undefined : true}
                  disabled={pending !== null || intent !== null || locked || degraded}
                  onClick={() => click(a)}
                  className={`rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-40 ${
                    locked ? "bg-neutral-800 text-neutral-500" : "bg-rose-500 hover:bg-rose-600 text-[#0a0b10]"
                  }`}
                >
                  {locked
                    ? a.signLabel
                    : pending === a.id
                      ? "Confirming…"
                      : a.amountField && activeInput && Number(activeInput) > 0
                        ? `Sign ${activeInput} ${sym}`
                        : "Sign"}
                </button>
              </div>
              {/* ONE helper line per control (§5): the locked sentence replaces
                  the hint, it never stacks under it. */}
              <p className="text-xs text-neutral-500">
                {locked
                  ? "Nothing was sent, nothing can be charged. Sign in inside World App to begin."
                  : a.hint}
              </p>
              {locked && (
                <button
                  type="button"
                  data-testid="bill-signin-intent"
                  onClick={() => void signInAtIntent(`/bills/${billId}`)}
                  className="self-start min-h-[44px] rounded-xl border border-[#EC4899]/40 bg-[#EC4899]/10 px-3 text-xs font-semibold text-[#EC4899] hover:border-[#EC4899]"
                >
                  Connect wallet to continue →
                </button>
              )}
              {a.amountField === 'fund' && fundSuggestions.chips.length > 0 && (
                <div className="flex flex-wrap gap-1.5" data-testid="fund-quick-presets">
                  {fundSuggestions.chips.map((chip) => (
                    <button
                      key={chip.amount}
                      type="button"
                      data-tap-tight
                      aria-pressed={fundAmt === chip.amount}
                      onClick={() => {
                        userEditedFund.current = true;
                        setFundAmt(chip.amount);
                      }}
                      className="min-h-[44px] rounded-full border border-[#EC4899]/40 bg-[#EC4899]/10 px-3 text-xs font-semibold text-[#EC4899] tabular-nums"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}
              {a.amountField === 'expense' && escrowedText && (
                <div className="flex flex-wrap gap-1.5" data-testid="expense-quick-presets">
                  {[escrowedText].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      data-tap-tight
                      aria-pressed={expenseAmt === preset}
                      onClick={() => {
                        userEditedExpense.current = true;
                        setExpenseAmt(preset);
                      }}
                      className="min-h-[44px] rounded-full border border-[#EC4899]/40 bg-[#EC4899]/10 px-3 text-xs font-semibold text-[#EC4899] tabular-nums"
                    >
                      {`Match escrowed (${preset} ${sym})`}
                    </button>
                  ))}
                </div>
              )}
              {a.amountField && (
                <input
                  data-testid={`amount-${a.amountField}`}
                  inputMode="decimal"
                  placeholder={
                    a.amountField === 'fund'
                      ? fundSuggestions.placeholder
                      : escrowedText
                        ? `${escrowedText} ${sym}`
                        : `0.02 or 5.00 ${sym}`
                  }
                  value={a.amountField === 'expense' ? expenseAmt : fundAmt}
                  onChange={(e) => {
                    if (a.amountField === 'expense') {
                      userEditedExpense.current = true;
                      setExpenseAmt(e.target.value);
                    } else {
                      userEditedFund.current = true;
                      setFundAmt(e.target.value);
                    }
                  }}
                  className="rounded-xl border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100"
                />
              )}
              {a.amountField === 'fund' && fundSuggestions.autoFillSource && (
                <p data-testid="amount-prefill-source" className="text-[0.7rem] text-[#EC4899]/90">
                  {fundSuggestions.autoFillSource}
                </p>
              )}
              {!locked &&
                a.amountField === 'fund' &&
                status?.ownerBalance != null &&
                /^\d+$/.test(String(status.ownerBalance)) && (() => {
                  const ownerBalUnits = BigInt(String(status.ownerBalance));
                  const enteredUnits = activeInput ? parseTokenAmount(activeInput, dec) : null;
                  const balDisplay = fixedAmount(status.ownerBalance, dec, 2, '0.00');
                  return (
                    <>
                      <p data-testid="bill-owner-balance" className="text-[0.7rem] text-neutral-400 tabular-nums">
                        Wallet balance: {balDisplay} {sym} on {CHAIN.chipName}
                      </p>
                      {enteredUnits !== null && enteredUnits > BigInt(0) && enteredUnits > ownerBalUnits && (
                        <p data-testid="bill-balance-shortfall" role="status" className="text-xs text-amber-300">
                          This wallet holds {balDisplay} {sym} on {CHAIN.displayName}: add {sym} or adjust the amount before signing.
                        </p>
                      )}
                      {enteredUnits !== null && enteredUnits > BigInt(0) && enteredUnits <= ownerBalUnits && (
                        <p data-testid="bill-balance-ready" className="text-xs font-medium text-emerald-300">
                          ✓ Balance covers this share · Exact-amount Permit2 approval
                        </p>
                      )}
                    </>
                  );
                })()}
            </div>
          );
        })}
      </section>
      )}

      {intentOrigin === 'primary' && !closed && signFeedbackNode}

      {!closed && !dead && !degraded && !inviteSuppressed && status && !status.initiated && isAddress(billId) && (() => {
        const fundedSet = Array.isArray(status.funded_wallets)
          ? new Set(status.funded_wallets.map((w) => w.toLowerCase()))
          : STAGES[1].done
            ? new Set((status.seat_wallets ?? []).map((w) => w.toLowerCase()))
            : new Set<string>();
        const unfundedPeers = (status.seat_wallets ?? []).filter(
          (w) =>
            isAddress(w) &&
            !fundedSet.has(w.toLowerCase()) &&
            (!myWallet || w.toLowerCase() !== myWallet.toLowerCase()),
        );
        if (unfundedPeers.length === 0) return null;
        const viewerIsMember =
          !!myWallet &&
          (status.seat_wallets ?? []).some(
            (w) => w.toLowerCase() === myWallet.toLowerCase(),
          );
        const pingState = 'live' as const;
        return (
          <section
            data-testid="bill-unfunded-seats"
            aria-label="Unfunded seats"
            className="flex flex-col gap-2 rounded-2xl border border-neutral-800 bg-neutral-900 p-4"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">
              Waiting to fund
            </p>
            {unfundedPeers.map((w) => {
              const peerHandle =
                seatHandles.get(w.toLowerCase()) ??
                savedCtx?.handles?.[w.toLowerCase()];
              const seatLabel = peerHandle
                ? `@${peerHandle.replace(/^@+/, '')}`
                : shortChecksumAddr(w);
              return (
                <PingUnfundedSeat
                  key={w}
                  seatLabel={seatLabel}
                  billAddress={getAddress(billId)}
                  seatWallet={getAddress(w)}
                  state={pingState}
                  seatFunded={false}
                  isSelf={false}
                  viewerIsMember={viewerIsMember}
                  lastPingMs={null}
                />
              );
            })}
          </section>
        );
      })()}

      {/* M6-QR-AND-1TAP-SHARE (t_b6e1d2f4): the /bills/<id> receipt owns the
          canonical link + client QR + G7 share lane. Issuance/revocation is
          server-side law (lib/shareCanonical).
          P2A-DEVICE-1: hidden once the bill is settled or expired. */}
      {!dead && isAddress(billId) && !inviteSuppressed && (
        <InvitePanel
          bill={getAddress(billId)}
          ownerUsername={ownerHandle ? ownerHandle.replace(/^@+/, '') : undefined}
          usdc={
            au > 0 || su > 0
              ? fixedAmount(au > 0 ? au : su, dec, 6, undefined)
              : plannedAmount ?? undefined
          }
        />
      )}

      <SettlementTimeline bill={billId} />

      {/* M6-REPEAT-GROUP-SPLIT-AGAIN (t_d803f4b6) G4/G8: settled receipts offer
          a DRAFT-ONLY restart. This click touches no signer, no TxLane import,
          no intent state, it only navigates to /create with prefilled form
          state. The roster comes from the on-chain seat truth on the oracle. */}
      {settledReleased && !dead && status && isAddress(billId) && ( // #321: split-again at settlement, not claim-gated
        <section
          className="flex flex-col gap-2 rounded-2xl border border-neutral-800 bg-neutral-900 p-4"
          data-testid="split-again-panel"
        >
          <p className="text-sm font-medium text-neutral-100">
            Settled with this circle? Run the next one in seconds.
          </p>
          <button
            type="button"
            data-testid="split-again"
            onClick={() => {
              const units = au > 0 ? au : su;
              const draft = {
                from: getAddress(billId),
                amount: fixedAmount(units, dec, 6, "0.000000"),
                seats: (status.seat_wallets ?? [])
                  .filter((w) => isAddress(w))
                  .slice(0, 5),
              };
              router.push(
                `/create?draft=${encodeURIComponent(JSON.stringify(draft))}`,
              );
            }}
            className="self-start inline-flex min-h-[44px] items-center rounded-xl border border-[#EC4899] bg-[#EC4899] px-4 py-2 text-xs font-bold text-[#070A10]"
          >
            Split again
          </button>
          <p data-testid="split-again-privacy" className="text-xs text-neutral-500">
            Names &amp; memos stay private; settlement status is publicly verifiable on World Chain.
          </p>
        </section>
      )}

      {(settledReleased || status?.refunded || status?.settled || expiredUnfundedDraft) && !dead && status && isAddress(billId) && (() => {
        const explorerHref = `${CHAIN.explorerBase}/address/${getAddress(billId)}`;
        const receiptShareUrl = `https://app.tandabill.world/bills/${getAddress(billId)}`;
        const receiptQr = qrSvg(explorerHref, { modulePx: 3 });
        return (
          <section
            data-testid="closed-receipt-proof"
            aria-label="Living receipt proof"
            className="flex flex-col gap-3 rounded-2xl border border-neutral-800 bg-neutral-900/70 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[#EC4899]">
                  Living receipt &amp; public proof
                </p>
                <p className="text-xs leading-relaxed text-neutral-300">
                  {status.refunded
                    ? "Returned to funders via permissionless 72h self-rescue. Zero TandaHBS penalty."
                    : expiredUnfundedDraft
                      ? "Expired with 0.00 USDC funded: zero funds moved, zero TandaHBS penalty."
                      : "Settled on-chain per seat. Zero custody."}
                </p>
              </div>
              <div
                data-testid="closed-receipt-qr"
                style={{ background: "#ffffff", padding: 8, borderRadius: 12 }}
                className="shrink-0 self-start"
              >
                <svg
                  width={88}
                  height={88}
                  viewBox={`0 0 ${receiptQr.size} ${receiptQr.size}`}
                  role="img"
                  aria-label="Worldscan proof QR"
                >
                  <rect width={receiptQr.size} height={receiptQr.size} fill="#ffffff" />
                  <path d={receiptQr.d} fill="#0a0b10" />
                </svg>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={explorerHref}
                target="_blank"
                rel="noreferrer"
                data-testid="closed-receipt-explorer"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-[#EC4899]/40 px-3 text-xs font-semibold text-[#EC4899]"
              >
                Verify on Worldscan ↗
              </a>
              <a
                href={`/api/og?bill=${encodeURIComponent(getAddress(billId))}`}
                target="_blank"
                rel="noreferrer"
                data-testid="closed-receipt-og"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-[#EC4899]/35 bg-[#EC4899]/5 px-3 text-xs font-semibold text-[#EC4899]"
              >
                Living Receipt PNG ↗
              </a>
              <button
                type="button"
                data-testid="closed-receipt-copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(explorerHref).catch(() => {});
                  setProofCopied(true);
                }}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-neutral-700 px-3 text-xs font-semibold text-neutral-200"
              >
                {proofCopied ? "Proof link copied ✓" : "Copy proof link"}
              </button>
              {/* G1-F (decree t_9d121222): 1-tap Share receipt, MiniKit.share
                  in World App, navigator.share elsewhere, clipboard fallback. */}
              <button
                type="button"
                data-testid="closed-receipt-share"
                onClick={() => {
                  void (async () => {
                    const shareUrl =
                      typeof window !== "undefined" && window.location.href
                        ? window.location.href
                        : receiptShareUrl;
                    const payload = {
                      title: "TandaBill living receipt",
                      text: "Settled on-chain per seat. Zero custody.",
                      url: shareUrl,
                    };
                    try {
                      if (isWorldAppRuntime() && typeof MiniKit.share === "function") {
                        await MiniKit.share(payload);
                        return;
                      }
                      if (
                        typeof navigator !== "undefined" &&
                        typeof navigator.share === "function"
                      ) {
                        await navigator.share(payload);
                        return;
                      }
                    } catch {
                      /* sheet dismissed - clipboard fallback below */
                    }
                    void navigator.clipboard?.writeText(shareUrl).catch(() => {});
                  })();
                }}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-[#EC4899]/40 px-3 text-xs font-semibold text-[#EC4899]"
              >
                Share receipt
              </button>
              <div className="flex flex-wrap items-center gap-1.5" data-testid="closed-receipt-share-chips">
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(receiptShareUrl)}&text=${encodeURIComponent("Settled on-chain per seat. Zero custody.")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-tap-tight
                  data-testid="closed-receipt-telegram"
                  className="inline-flex h-8 items-center rounded-lg bg-[#EC4899] px-2.5 text-[11px] font-semibold text-white"
                >
                  Telegram
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent("Settled on-chain per seat. Zero custody.")}&url=${encodeURIComponent(receiptShareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-tap-tight
                  data-testid="closed-receipt-x"
                  className="inline-flex h-8 items-center rounded-lg bg-[#EC4899] px-2.5 text-[11px] font-semibold text-[#070A10]"
                >
                  X
                </a>
              </div>
              {(() => {
                const sessionHandle = (
                  session.data?.user as { username?: string } | undefined
                )?.username?.trim();
                const seatHandle = myWallet
                  ? seatHandles.get(myWallet.toLowerCase())
                  : undefined;
                const viewerHandle = (sessionHandle || seatHandle || "").replace(/^@+/, "");
                const inviteHref = viewerHandle
                  ? `/learn?door=both&who=${encodeURIComponent(viewerHandle)}`
                  : "/learn?door=both";
                return (
                  <Link
                    href={inviteHref}
                    data-testid="closed-receipt-invite-link"
                    className="inline-flex min-h-[44px] items-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300"
                  >
                    Invite friends →
                  </Link>
                );
              })()}
            </div>
            {(settledReleased || status?.settled) && !status?.refunded && !expiredUnfundedDraft ? (() => {
              const checksumBill = getAddress(billId);
              const completionDigest = keccak256(
                stringToHex(
                  `TANDABILL_LIVING_RECEIPT_EIP712_V1|480|${checksumBill}|${String(status.settled_units ?? 0)}|${String(status.as_of_block ?? 0)}`,
                ),
              );
              const claimHref = `https://fluxnimbusai.com/#a2a-town-square?from=receipt&bill=${encodeURIComponent(checksumBill)}&digest=${completionDigest}`;
              return (
                <div
                  data-testid="living-receipt-contributor-hook"
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-[11px] leading-[16px]"
                >
                  <div className="min-w-0">
                    <p
                      data-testid="living-receipt-eip712-digest"
                      className="font-mono text-[#94A3B8]"
                    >
                      EIP-712 Completion · {completionDigest.slice(0, 10)}...{completionDigest.slice(-6)}
                    </p>
                    <p className="text-[#94A3B8]">
                      Qualifies 50.0 B1 peers for B2 Apprentice tasks toward Earned Steward · Verified Work.
                    </p>
                  </div>
                  <a
                    href={claimHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="living-receipt-claim-starter-task"
                    className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl border border-[#EC4899]/40 bg-[#EC4899]/10 px-3 text-xs font-semibold text-[#EC4899] hover:underline"
                  >
                    Claim Next Starter Task ↗
                  </a>
                </div>
              );
            })() : null}
          </section>
        );
      })()}

      {/* M3 specialist catch #3: a settled bill shows no open identity CTA, verification is history here, not a task.
          #247 DEFECT-1: extended to closed (settled/refunded-flagged) receipts, not just painted-paid-out. */}
      {!closed && (
      <section data-testid="action-verify" className="rounded-2xl border border-neutral-800 bg-neutral-900/75 p-4">
        {status?.initiated ? (
          <p className="text-xs leading-relaxed text-neutral-400" data-testid="verify-locked-note">
            Circle roster locked for active settlement · Escrow actions require no separate World ID check.
          </p>
        ) : (
          <details data-testid="verify-optional-disclosure">
            <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-neutral-200">
              <span>Optional: Verified human badge (boosts $TANDA standing)</span>
              <span aria-hidden className="text-neutral-500">↓</span>
            </summary>
            <p className="mb-3 mt-1 text-xs leading-relaxed text-neutral-400">
              Not required to fund, split, or settle {sym}. Verify once per circle if you want Verified human $TANDA standing.
            </p>
            {myWallet && isWorldAppRuntime() ? (
              <Verify
                compact
                action={SEAT_JOIN_ACTION}
                seat={{ bill: billId, wallet: myWallet }}
                onVerified={() => void fetchStatus()}
              />
            ) : (
              <p className="text-xs text-neutral-500" data-testid="verify-honest-label">
                World ID verification opens inside World App with your wallet connected. Here we show the roster status only.
              </p>
            )}
          </details>
        )}
      </section>
      )}

{!closed && (
      <details className="rounded-2xl border border-neutral-800 bg-neutral-900/60 p-4" data-testid="bill-advanced-drawer"><summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-neutral-400">Details & advanced actions</summary><section className="mt-3 flex flex-col gap-2" data-testid="bill-actions" aria-label="Advanced settlement actions" data-closed="no">
        {advanced.map((a) => {
          // #247 DEFECT-1: a closed receipt blocks every write, whatever the
          // per-action availability says.
          const locked = signedOut && !!a.money;
          const escrowedTextAdv =
            a.amountField === 'expense' && Number(status?.amount_units ?? 0) > 0
              ? fixedAmount(status?.amount_units, dec, 2, undefined)
              : undefined;
          const activeInputAdv =
            a.amountField === 'expense'
              ? expenseAmt.trim()
              : a.amountField === 'fund'
                ? fundAmt.trim()
                : '';
          return (
            <div key={a.id} className="flex flex-col gap-2 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-neutral-100">{a.label}</span>
                <button
                  type="button"
                  data-testid={`action-${a.id}`}
                  data-cta={locked || degraded ? undefined : true}
                  disabled={pending !== null || intent !== null || locked || degraded}
                  onClick={() => click(a, 'advanced')}
                  className={`rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-40 ${
                    locked ? "bg-neutral-800 text-neutral-500" : "bg-rose-500 hover:bg-rose-600 text-[#0a0b10]"
                  }`}
                >
                  {locked
                    ? a.signLabel
                    : pending === a.id
                      ? "Confirming…"
                      : a.amountField && activeInputAdv && Number(activeInputAdv) > 0
                        ? `Sign ${activeInputAdv} ${sym}`
                        : "Sign"}
                </button>
              </div>
              {/* ONE helper line per control (§5): the locked sentence replaces
                  the hint, it never stacks under it. */}
              <p className="text-xs text-neutral-500">
                {locked
                  ? "Nothing was sent, nothing can be charged. Sign in inside World App to begin."
                  : a.hint}
              </p>
              {a.amountField && (
                <input
                  data-testid={`amount-${a.amountField}`}
                  inputMode="decimal"
                  placeholder={
                    a.amountField === 'fund'
                      ? fundSuggestions.placeholder
                      : escrowedTextAdv
                        ? `${escrowedTextAdv} ${sym}`
                        : `0.02 or 5.00 ${sym}`
                  }
                  value={a.amountField === 'expense' ? expenseAmt : fundAmt}
                  onChange={(e) => {
                    if (a.amountField === 'expense') {
                      userEditedExpense.current = true;
                      setExpenseAmt(e.target.value);
                    } else {
                      userEditedFund.current = true;
                      setFundAmt(e.target.value);
                    }
                  }}
                  className="rounded-xl border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100"
                />
              )}
            </div>
          );
        })}
        {advanced.length === 0 && (
          <p className="text-xs text-neutral-400">
            No secondary transactions are required in the current settlement stage.
          </p>
        )}
        {!dead && status && (
          <div
            data-testid="bill-agent-coords"
            className="mt-2 rounded-xl border border-neutral-800 bg-neutral-950/70 p-3 text-xs text-neutral-400"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-neutral-200">Multisig &amp; Agent Coordinates</span>
              <button
                type="button"
                data-tap-tight
                onClick={() => {
                  const entrypoint =
                    cloneUsesRouter(status.bill_router) && TANDA_ROUTER
                      ? TANDA_ROUTER
                      : DEPLOY_STATE.factory;
                  const payload = {
                    chainId: CHAIN.chainId,
                    bill: billId,
                    entrypoint,
                    lane: cloneUsesRouter(status.bill_router) ? 'router' : 'factory_callBill',
                    token: status.token ?? DEPLOY_STATE.usdc,
                    settlementId: status.settlement_id ?? 0,
                    expectedMask: status.expected_mask ?? '0',
                    confirmedMask: status.confirmed_mask ?? '0',
                    claimedMask: status.claimed_mask ?? null,
                    feeBps: 0,
                  };
                  void navigator.clipboard?.writeText(JSON.stringify(payload, null, 2)).catch(() => {});
                  setCoordsCopied(true);
                }}
                className="min-h-[44px] rounded-lg border border-[#EC4899]/40 bg-[#EC4899]/10 px-3 text-xs font-semibold text-[#EC4899]"
              >
                {coordsCopied ? "Copied JSON ✓" : "Copy Agent JSON"}
              </button>
            </div>
            <p className="mt-1.5 font-mono text-[0.68rem] break-all">
              chain={CHAIN.chainId} · lane={cloneUsesRouter(status.bill_router) ? 'router' : 'factory.callBill'} · sid={status.settlement_id ?? 0} · masks={status.confirmed_mask ?? '0'}/{status.expected_mask ?? '0'}
            </p>
          </div>
        )}
      </section></details>
      )}

      {(intentOrigin === 'advanced' || closed) && signFeedbackNode}

      <nav
        data-testid="bill-wayfinding-bar"
        aria-label="Bill navigation"
        className="flex flex-wrap items-center justify-between gap-3 px-1 text-[12px] font-medium text-[#94A0B8]"
      >
        <Link
          href={backHref}
          data-testid="bill-back-to-bills"
          className="inline-flex min-h-[36px] items-center border-0 bg-transparent text-[#94A0B8] hover:text-[#F1F5F9]"
        >
          {backLabel}
        </Link>
        <div className="flex items-center gap-4">
          <button
            type="button"
            data-testid="bill-refresh-btn"
            onClick={() => void fetchStatus()}
            className="inline-flex min-h-[36px] items-center border-0 bg-transparent p-0 text-[12px] font-medium text-[#94A0B8] hover:text-[#F1F5F9]"
          >
            Refresh
          </button>
          <Link
            href="/create"
            data-testid="bill-new-split-link"
            className="inline-flex min-h-[36px] items-center border-0 bg-transparent text-[#EC4899] hover:underline"
          >
            + New TandaBill Split
          </Link>
        </div>
      </nav>

      <p data-testid="bill-safety-line" className="text-center text-[0.7rem] text-neutral-600">
        Funds are held in escrow until everyone is paid.
      </p>
    </div>
  );
}

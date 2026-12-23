"use client";

// Tab 2 form: one counterparty + amount + note -> factory.createBill via the
// allowlisted singleton. S-29B-2 (t_24d85b74) made the tx leg REAL end-to-end:
//   - @handles resolve through lib/worldUsernames (live usernames.worldcoin.org
//     client, TTL cache, typed errors) — the old /api/v2/user proxy never
//     existed, so every handle ended in a red error (rank 8);
//   - createBillData encodes token=USDC, seats=[payee] per the factory ABI
//     (rank 5) — payee-as-token minted un-fundable EOA-token bills;
//   - sendOps returns the MiniKit 2.0.3 userOpHash (rank 6), which is then
//     polled through the W2.5-5 golden lifecycle (useUserOpStatus -> relayer
//     proxy -> bill-status chain rung) until the REAL BillCreated address
//     lands (rank 7) — the dead /api/v2/create-bill POST fallback is gone;
//   - the invite is the canonical universal link built by buildBillInviteUrl
//     for the DEPLOYED bill with route:"bills", so the recipient's
//     /bills/[id] deep link survives a signed-out open (rank 14) — never the
//     old hand-rolled /bill/<payee>?intent=seat shell.
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MiniKit } from '@worldcoin/minikit-js';
import { CHAIN } from "@/config/chainProfile";
import { useSession } from 'next-auth/react';
import { getAddress, isAddress, type Address } from 'viem';
import { sendOps } from '@/components/TxLane';
import { probeCapability, type AuthCapability } from '@/lib/capability';
import { shortAddress } from '@/lib/wallet';
// PHASE 2A §3.5: USDC/WLD picker on /create + the single-switch write-lane
// facade (factory lane today = byte-identical createBillData; router lane =
// TandaRouter.createBill on the static Portal entrypoint).
import { laneCreateBill } from '@/lib/routerWrite';
import { tokensForChain, type TokenSymbol } from '@/config/router2a';
import { amountPattern, fixedAmount } from '@/lib/tokenFormat';
import { normalizeHandle, resolveHandle, lookupUsernamesForWallets } from '@/lib/worldUsernames';
import { useUserOpStatus } from '@/lib/useUserOpStatus';
import { billCreatedFromReceipt, fetchTransactionReceipt } from "@/lib/chainBillCreated";
import { writeRecentBill } from "@/lib/recentBills";
import { DEPLOY_STATE } from "@/config/deployState";
import { TxFlightStrip } from '@/components/TxFlightStrip';
import { WalletRailStatus } from '@/components/WalletRailStatus';
import { fireHaptic } from '@/lib/haptics';
import { billInvitePath, buildBillInviteUrl } from '@/lib/inviteLink';
import { splitEvenly, splitPreviewLine } from '@/lib/splitMath';
import { allocateDeterministicMicroShares, parseUsdcToMicroBigInt } from '@/lib/trustCircleEvaluator';
import { parseCreateUrlPrefill } from '@/lib/createUrlPrefill';
import { resolveBenchmarkHandle } from '@/lib/benchmarkHandles';
import { parseWeb3AddressInput } from '@/lib/web3Address';
export { parseCreateUrlPrefill };
// P2A-DEVICE-4: hold/window copy derives from the contract-mirror constants
// (config/holdConstants), never from a hand-written duration literal.
import { refundAfterCopyFor, safetyWindowCopyFor } from '@/config/holdConstants';
import { PORTAL_APP_ID } from '@/lib/portalAnchors';
import { deadEndLine } from '@/lib/deadEnds';
import { InviteCirclePicker } from '@/components/InviteCirclePicker';
import { InAppAuthDialog } from '@/components/UnifiedAuthDock';
import { signInAtIntent } from '@/lib/signInIntent';
import type { InvitedContact } from '@/lib/worldInvite';
import { parseIntent } from '@/lib/intentParser';
import { LiveReceipt } from '@/components/LiveReceipt';
import { assessBillComfort, deriveHbsProfile } from '@/lib/hbsBand';
import {
  deriveContactProfiles,
  readLocalContacts,
  saveBillContext,
  type ContactPrefillProfile,
} from '@/lib/billContextMemory';
import {
  assessPositiveFrictionCeremony,
  parseNonNegativeUnits,
} from '@/lib/scientificSplitEngine';
import {
  PositiveFrictionCard,
  ScientificSplitDrawer,
} from '@/components/ScientificSplitDrawer';
import { qrSvg } from '@/lib/qrSvg';
import {
  OPEN_TABLE_SEAT_CHOICES,
  buildOpenTableClaimUrl,
  buildOpenTableDraftUrl,
  type OpenTableSeatCount,
} from '@/lib/openTableLink';
import { GuestTableInviteCard } from '@/components/split/GuestTableInviteCard';

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
type Resolved = { kind: 'address' | 'username'; address: string; username?: string } | null;
type ResolveErr = 'invalid' | 'checksum' | 'wrong_chain' | 'notfound' | 'network' | null;

// rank-8 UX law: a dead service must never masquerade as a bad handle.
const RESOLVE_ERR_COPY: Record<Exclude<ResolveErr, null>, string> = {
  invalid: 'Enter a World @username or a valid 0x address.',
  checksum: 'That 0x address has a checksum typo — double-check capitalization or re-copy it.',
  wrong_chain: `That address prefix targets another network — paste a ${CHAIN.displayName} address so smart-wallet funds are never stranded.`,
  notfound: 'No World username matches that handle — ask for their 0x address.',
  network: 'Could not reach the World username service — try again, or paste a 0x address.',
};

export function CreateBillForm() {
  // M4 CONTRACT TRUTH: initialize(token, creator, initialSeats[]) — the creator joins
  // the on-chain roster ONLY if we wire their wallet as seat 0 (FastTandaBillV2 L148;
  // factory passes seats verbatim). Session wallet is the signer's address.
  const session = useSession();
  const myWallet = (session.data?.user as { walletAddress?: string } | undefined)?.walletAddress;
  const [payee, setPayee] = useState('');
  const [resolved, setResolved] = useState<Resolved>(null);
  const [resolveErr, setResolveErr] = useState<ResolveErr>(null);
  const [resolving, setResolving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userEditedAmount = useRef(false);
  const prefilledContactRef = useRef<{ payee: string; resolved: NonNullable<Resolved> } | null>(null);
  const [prefillSource, setPrefillSource] = useState<string | null>(null);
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
  const [handles, setHandles] = useState<Map<string, string>>(() => new Map());
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  // PHASE 2A §3.5 token selector: USDC default, WLD opt-in. The available
  // pair is chain-frozen (config/router2a): the rehearsal chain carries NO
  // WLD pin, so the
  // option renders disabled with honest copy — never a dead button.
  const [tokenSym, setTokenSym] = useState<TokenSymbol>('USDC');
  const availableTokens = tokensForChain(CHAIN.chainId);
  const tokenInfo = availableTokens.find((t) => t.symbol === tokenSym) ?? availableTokens[0];
  const tDec = tokenInfo.decimals;
  const wldAvailable = availableTokens.some((t) => t.symbol === 'WLD');
  // #241 CHAIN-AWARE STAMP (Flux tightening 12-03): the hold/refund wording
  // resolves by the NUMERIC connected chainId carried in state — 480 renders
  // the TandaBillV2 truth ("1-hour safety window", "after 72 hours"), the
  // rehearsal twin keeps 60 s / 120 s. Never a hand-written duration literal.
  const safetyWindow = safetyWindowCopyFor(CHAIN.chainId);
  const refundAfter = refundAfterCopyFor(CHAIN.chainId);
  const [walletUnreachable, setWalletUnreachable] = useState(false);
  // UX-TRUST §5: one sign-in truth for the CTA — an established session OR a
  // landed session wallet. Signed-out taps run the intent prompt, never a dead
  // submit, and the muted label says exactly what the tap will do.
  const signedIn = session.status === "authenticated" || !!myWallet;
  const [railCap, setRailCap] = useState<AuthCapability | null>(null);
  const [addrFormat, setAddrFormat] = useState<'hex' | 'erc3770' | 'caip10' | 'eip681' | null>(null);
  const [checksumSuggestion, setChecksumSuggestion] = useState<Address | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  useEffect(() => {
    let cap = probeCapability();
    if (cap !== 'worldapp') {
      try {
        if (typeof MiniKit?.isInstalled === 'function' && MiniKit.isInstalled()) {
          cap = 'worldapp';
        }
      } catch {
        /* ignore hostile SDK probe */
      }
    }
    setRailCap(cap);
  }, []);
  // M6-REPEAT-GROUP-SPLIT-AGAIN (t_d803f4b6) G4: a `?draft=` hand-off from a
  // settled receipt pre-fills THIS form only — amount + circle state, never a
  // submit, never a signature. Draft is untrusted URL input: every field is
  // validated fail-closed (same gates as the manual lane).
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [practiceLoaded, setPracticeLoaded] = useState(false);
  // S29B-4 (t_64696f38): the failure line is per-reason (cancel / chain /
  // limit / unreachable), never the old single generic collapse.
  const [deadEnd, setDeadEnd] = useState<string | null>(null);
  // U7A P0 (owner 12-14): browser-wallet create lane state. sendBrowserOps
  // returns a REAL EVM txHash — the MiniKit relayer lifecycle never knows it,
  // so the browser path decodes the chain receipt itself and promotes the
  // bill address into the same created channel the result UI reads.
  const [browserCreated, setBrowserCreated] = useState<Address | null>(null);
  const [browserPolling, setBrowserPolling] = useState(false);

  // ONE golden lifecycle for the create op: pending -> mined -> indexed, and
  // the indexed snapshot CARRIES the bill address (by-userop / chain rung).
  const lifecycle = useUserOpStatus();
  const { snapshot, retry, reset } = lifecycle;
  const inflight = !snapshot.terminal && (snapshot.stage === 'pending' || snapshot.stage === 'mined');
  const created =
    browserCreated ??
    (snapshot.stage === 'indexed' && snapshot.billAddress && isAddress(snapshot.billAddress)
      ? (snapshot.billAddress as Address)
      : null);
  const stuck = snapshot.stage === 'failed' && snapshot.terminal;

  // t_fb046b3a (Wave-2): a resolved handle is a LIVE CHIP — tap-to-select.
  // Pure selection UI: clicking the chip arms/disarms it; submit() reads the
  // active state, never the other way around. Multi-seat add (up to 5) is
  // 5 friends is a PRODUCT cap (contract MAX_SEATS=256) — V2 already
  // ships equal-split settlement. This lane lands the true multi-seat wire.
  const [chipActive, setChipActive] = useState(false);
  useEffect(() => { setChipActive(false); }, [payee]);
  const [resolvedChips, setResolvedChips] = useState<Record<string, boolean>>({});

  // M4 TRUE MULTI-SEAT CIRCLES (t_fb046b3a Part 2, owner directive 2026-12-02):
  // the resolved chip is now ADDABLE to a roster of up to 5 seats. Contract
  // truth (FastTandaBillV2 initialize(token, creator, initialSeats[])): the
  // signer is the creator, seats[] is the circle — so this array IS the wire.
  const [circle, setCircle] = useState<NonNullable<Resolved>[]>([]);
  // S3-F1 §2(4) (owner decree gm_20261216_flux_0347): Group Check's
  // "Include me in split (+1 seat)" toggle rides the deep link as
  // &includeMe=0 when OFF; ON is the default and emits no param.
  const [groupIncludeMe, setGroupIncludeMe] = useState(true);
  const [milestoneInfo, setMilestoneInfo] = useState<{ label: string; total: string } | null>(null);
  const [openTableMode, setOpenTableMode] = useState(false);
  const [openTableSeats, setOpenTableSeats] = useState<OpenTableSeatCount>(3);
  const [openTableCopied, setOpenTableCopied] = useState(false);
  const [clientOrigin, setClientOrigin] = useState('https://app.tandabill.world');
  const configuredOpenTableRef = useRef<string | null>(null);
  const MAX_SEATS = 5;
// Sprint (owner 12-14, CROWN JEWEL): unified USD-equivalent comfort caps for
// WLD — parity with worldCommunityPulse.ts WLD_REFERENCE_USD so a 250 WLD
// bill can no longer sail past the band ceiling with zero warning.
const WLD_USD_REFERENCE = 0.4;
  const alreadyIn = (r: NonNullable<Resolved>) => circle.some((c) => c.address.toLowerCase() === r.address.toLowerCase());
  function addToCircle() {
    if (!resolved?.address || circle.length >= MAX_SEATS) return;
    if (alreadyIn(resolved)) { setPayee(''); setChipActive(false); return; }
    // Circle mode: creator = seat 0 in seatAddrs, so adding your own wallet
    // twice would revert (FastTandaBillV2 DuplicateSeat L155) — no-op + clear.
    // Single-payee bills seat the PAYEE ONLY; the creator is not on-chain there.
    if (myWallet && resolved.address.toLowerCase() === myWallet.toLowerCase()) { setPayee(''); setChipActive(false); return; }
    setCircle((cs) => [...cs, resolved]);
    setPayee(''); // cleared for the next friend; input never lies about state
  }
  function removeFromCircle(i: number) {
    setCircle((cs) => cs.filter((_, k) => k !== i));
  }
  // M6B (t_9d4e6a12): the World App friend picker writes the SAME circle the
  // on-chain wire reads. Same gates as the manual lane: MAX_SEATS cap, no
  // duplicate seat (FastTandaBillV2 DuplicateSeat), never the creator's own
  // wallet as a friend seat. Returns the count actually added for the toast.
  function addPickerContacts(cs: InvitedContact[]): number {
    const next = [...circle];
    for (const c of cs) {
      if (next.length >= MAX_SEATS) break;
      const a = c.walletAddress.toLowerCase();
      if (myWallet && a === myWallet.toLowerCase()) continue;
      if (next.some((x) => x.address.toLowerCase() === a)) continue;
      next.push({ kind: 'username', address: c.walletAddress as Address, username: c.username || undefined });
    }
    if (next.length !== circle.length) setCircle(next);
    return next.length - circle.length;
  }
  // On-chain roster = EXACTLY this array: circle bills seat the creator + every friend;
  // a single-payee bill seats the payee alone. No phantom seats, ever (spec §3).
  // P2A-DEVICE-4 (owner phone catch 12-15): a resolved payee that IS the
  // signer's own wallet never reaches the wire — self-split is a no-op seat
  // list (and FastTandaBillV2 would DuplicateSeat-revert anyway).
  const isSelfPayee =
    !!myWallet && !!resolved?.address && resolved.address.toLowerCase() === myWallet.toLowerCase();
  const seatAddrs: Address[] = useMemo(
    () =>
      circle.length
        ? myWallet ? [myWallet as Address, ...circle.map((c) => c.address as Address)] : []
        : resolved?.address && !isSelfPayee
          ? [resolved.address as Address]
          : openTableMode && myWallet
            ? [myWallet as Address]
            : [],
    [circle, myWallet, resolved?.address, isSelfPayee, openTableMode],
  );
  // DISPLAY count: the circle always conceptually includes the creator, even before a
  // session wallet lands (dev/preview states). Wire math stays seatAddrs, never this.
  const seatsView = circle.length ? 1 + circle.length : resolved?.address ? 1 : openTableMode ? openTableSeats : 0;

  const resolveGen = useRef(0);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    // Generation guard (live prod repro 2026-11-29): every exit below must be
    // terminal, and any in-flight fetch from an EARLIER keystroke must not be
    // able to apply state after a newer input arrived — a stale 'Resolving…'
    // with no terminal branch was pinned forever on invalid strings typed
    // after a valid 1-char prefix started a lookup.
    const gen = ++resolveGen.current;
    if (!payee) { setResolved(null); setResolveErr(null); setAddrFormat(null); setChecksumSuggestion(null); setResolving(false); return; }
    if (prefilledContactRef.current && prefilledContactRef.current.payee === payee) {
      setResolved(prefilledContactRef.current.resolved);
      setResolveErr(null);
      setAddrFormat(null);
      setChecksumSuggestion(null);
      setResolving(false);
      return;
    }
    const parsedAddr = parseWeb3AddressInput(payee, CHAIN.chainId);
    if (parsedAddr.ok) {
      setResolved({ kind: 'address', address: parsedAddr.address });
      setResolveErr(null);
      setAddrFormat(parsedAddr.format);
      setChecksumSuggestion(null);
      setResolving(false);
      return;
    }
    if (parsedAddr.reason === 'bad_checksum') {
      setResolved(null);
      setResolveErr('checksum');
      setAddrFormat(null);
      setChecksumSuggestion(parsedAddr.suggestedChecksum);
      setResolving(false);
      return;
    }
    if (parsedAddr.reason === 'wrong_chain') {
      setResolved(null);
      setResolveErr('wrong_chain');
      setAddrFormat(null);
      setChecksumSuggestion(null);
      setResolving(false);
      return;
    }
    setAddrFormat(null);
    setChecksumSuggestion(null);
    // U5-P0d (owner directive 2026-12-14): .eth names resolve through the
    // benchmark-handle map BEFORE normalizeHandle — its [a-z0-9-] guard
    // rejects the dot, so "@vitalik.eth" used to die as a red 'invalid'.
    const bench = resolveBenchmarkHandle(payee);
    if (bench) {
      setResolved({ kind: 'username', address: getAddress(bench.lower), username: bench.handle });
      setResolveErr(null);
      setResolving(false);
      return;
    }
    const handle = normalizeHandle(payee); // hyphen-tolerant, canonical lowercase (matches lib goldens)
    if (handle === null) { setResolved(null); setResolveErr('invalid'); setResolving(false); return; }
    setResolving(true);
    setResolveErr(null);
    timer.current = setTimeout(async () => {
      try {
        const rec = await resolveHandle(handle);
        if (gen !== resolveGen.current) return; // input moved on; discard stale result
        if (rec === null) { setResolved(null); setResolveErr('notfound'); }
        else { setResolved({ kind: 'username', address: rec.address, username: rec.username }); setResolveErr(null); }
      } catch {
        if (gen !== resolveGen.current) return;
        setResolved(null);
        setResolveErr('network');
      } finally { if (gen === resolveGen.current) setResolving(false); }
    }, 350);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [payee]);

  // M4-8 note (M6): the creator is seat 0 in seatAddrs, so a wallet that
  // landed AFTER a draft seeded their own address must not leave a duplicate
  // seat (FastTandaBillV2 DuplicateSeat L155) — prune when the truth arrives.
  useEffect(() => {
    if (!myWallet) return;
    setCircle((cs) => {
      const kept = cs.filter((c) => c.address.toLowerCase() !== myWallet.toLowerCase());
      return kept.length === cs.length ? cs : kept;
    });
  }, [myWallet]);

  // G4 draft, Trust->Create (?to=&?amount=), & practice micro-bill prefill lane (reads
  // window.location directly — NO useSearchParams, so /create stays static-prerender-safe).
  const draftApplied = useRef(false);
  useEffect(() => {
    if (draftApplied.current) return;
    draftApplied.current = true;
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(window.location.search);
    } catch {
      return; // no URL surface: plain empty form
    }
    const raw = params.get('draft');
    if (!raw) {
      const prefill = parseCreateUrlPrefill(window.location.search);
      // S3-F1 §2(4): a Group Check "Split with Vetted Group" link may carry
      // &includeMe=0 (organizer excluded from seats). Land it so the /create
      // headcount matches the Group Check copy exactly.
      if (prefill.includeMe === false) setGroupIncludeMe(false);
      // Phase 1.5-F group handoff (decree gm_20261216_flux_0012): a Group
      // Check /create?to=w1,w2&amount=25 link carries EVERY seat. Land the
      // full roster in the circle with Seat Mode armed — never silently
      // collapse a group handoff into a single payee chip.
      if (prefill.toAll && prefill.toAll.length >= 2) {
        setSeatMode(true);
        setPayee(''); // cleared for the next friend
        const seen = new Set<string>();
        const roster: NonNullable<Resolved>[] = [];
        const takeSeat = (address: string, username?: string) => {
          const key = address.toLowerCase();
          if (seen.has(key) || roster.length >= MAX_SEATS - 1) return;
          seen.add(key);
          roster.push(username ? { kind: 'username', address, username } : { kind: 'address', address });
        };
        for (const entry of prefill.toAll) {
          if (ADDR_RE.test(entry)) {
            takeSeat(getAddress(entry));
            continue;
          }
          const bench = resolveBenchmarkHandle(entry);
          if (bench) {
            takeSeat(bench.lower, bench.handle);
            continue;
          }
          const handle = normalizeHandle(entry);
          if (!handle) continue;
          // Async @handle lane: resolve off the render path, append on arrival.
          void resolveHandle(handle).then((rec) => {
            if (!rec?.address) return;
            setCircle((prev) => {
              if (prev.length >= MAX_SEATS - 1) return prev;
              const a = rec.address.toLowerCase();
              if (prev.some((c) => c.address.toLowerCase() === a)) return prev;
              return [...prev, { kind: 'username' as const, address: rec.address, username: rec.username }];
            });
          });
        }
        if (roster.length > 0) setCircle(roster);
      } else if (prefill.to) {
        setPayee(prefill.to);
      }
      if (prefill.amount) {
        userEditedAmount.current = true;
        setAmount(prefill.amount);
      }
      if (prefill.milestone && prefill.milestoneTotal) {
        const [stepIdx, stepTotal] = prefill.milestone.split("of");
        setMilestoneInfo({
          label: `Milestone ${stepIdx} of ${stepTotal}`,
          total: prefill.milestoneTotal,
        });
      } else {
        setMilestoneInfo(null);
      }
      if (prefill.openTable) {
        setOpenTableMode(true);
        setSeatMode(true);
        if (prefill.openTableSeats) {
          setOpenTableSeats(prefill.openTableSeats);
        }
      }
      if (prefill.presetMicroPersona !== undefined) {
        const persona = prefill.presetMicroPersona;
        if (!prefill.amount) setAmount('0.02');
        setNote(
          persona === 'agent'
            ? 'Agent rail micro-check'
            : persona === 'venture'
              ? 'Milestone escrow rehearsal'
              : 'First Handshake micro-split',
        );
        setPracticeLoaded(true);
      }
      return;
    }
    try {
      const j = JSON.parse(raw) as { amount?: unknown; seats?: unknown; token?: unknown };
      let applied = false;
      // PHASE 2A §3.5: a draft names its token; WLD only arms the picker when
      // the chain actually carries the frozen WLD pin (rehearsal has none). The
      // pin check re-derives from the module constant (mount-once effect —
      // adding render-scoped arrays to deps would churn the exhaustive-deps law).
      const draftWld = j.token === 'WLD' && tokensForChain(CHAIN.chainId).some((t) => t.symbol === 'WLD');
      const draftDec = draftWld ? 18 : 6;
      if (draftWld) setTokenSym('WLD');
      if (
        typeof j.amount === 'string' &&
        amountPattern(draftDec).test(j.amount) &&
        Number(j.amount) > 0
      ) {
        setAmount(j.amount);
        applied = true;
      }
      if (Array.isArray(j.seats)) {
        const seen = new Set<string>();
        const pre: NonNullable<Resolved>[] = [];
        for (const s of j.seats) {
          if (pre.length >= MAX_SEATS - 1) break; // creator seat keeps us <= cap
          if (typeof s !== 'string') continue;
          const parsedSeat = parseWeb3AddressInput(s, CHAIN.chainId);
          if (!parsedSeat.ok) continue;
          const a = parsedSeat.address;
          if (seen.has(a.toLowerCase())) continue;
          seen.add(a.toLowerCase());
          pre.push({ kind: 'address', address: a });
        }
        if (pre.length > 0) {
          setCircle(pre);
          applied = true;
        }
      }
      setDraftLoaded(applied);
    } catch {
      /* malformed draft -> ignored whole, never half-applied */
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setClientOrigin(window.location.origin);
    }
  }, []);

  const createErrLine =
    deadEnd ??
    (walletUnreachable
      ? "We could not reach your wallet. Open TandaBill inside the World App, or connect a wallet, then tap again. Your bill link still works."
      : null);
  const amountOk = amountPattern(tDec).test(amount) && Number(amount) > 0;
  const baseRosterOk = circle.length > 0 || !!resolved?.address;
  const rosterOk = baseRosterOk || openTableMode;
  const hasValidCounterparty = circle.length > 0 || (!!resolved?.address && !isSelfPayee) || openTableMode;
  const ready = rosterOk && seatAddrs.length > 0 && amountOk && !inflight;

  useEffect(() => {
    if (!myWallet || !ADDR_RE.test(myWallet) || typeof fetch !== 'function') {
      setHistoryBills([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/bills-for?address=${encodeURIComponent(myWallet)}&live=1`, {
      cache: 'no-store',
    })
      .then((r) => (r && r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && Array.isArray(d?.bills)) {
          setHistoryBills(d.bills);
        }
      })
      .catch(() => {
        /* fail-soft: recent contacts remain optional */
      });
    return () => {
      cancelled = true;
    };
  }, [myWallet]);

  const lookupWallets = useMemo(() => {
    const seen = new Set<string>();
    const out: Address[] = [];
    for (const b of historyBills) {
      if (!b.counterparty || !isAddress(b.counterparty)) continue;
      const lower = b.counterparty.toLowerCase();
      if (myWallet && lower === myWallet.toLowerCase()) continue;
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(b.counterparty as Address);
    }
    for (const lc of readLocalContacts(myWallet)) {
      if (!isAddress(lc.address)) continue;
      const lower = lc.address.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(lc.address as Address);
    }
    for (const c of circle) {
      if (!c.address || !isAddress(c.address)) continue;
      const lower = c.address.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(c.address as Address);
    }
    return out;
  }, [historyBills, myWallet, circle]);

  useEffect(() => {
    if (lookupWallets.length === 0) return;
    let cancelled = false;
    lookupUsernamesForWallets(lookupWallets)
      .then((byWallet) => {
        if (cancelled) return;
        setHandles(
          new Map([...byWallet].map(([w, rec]) => [w.toLowerCase(), rec.username])),
        );
      })
      .catch(() => {
        /* fail-soft: keep short addresses */
      });
    return () => {
      cancelled = true;
    };
  }, [lookupWallets]);

  const contactProfiles = useMemo(() => {
    if (!myWallet) return [] as ContactPrefillProfile[];
    return deriveContactProfiles({
      bills: historyBills,
      localContacts: readLocalContacts(myWallet),
      handles,
      excludeWallet: myWallet,
    });
  }, [historyBills, handles, myWallet]);

  const activeContactAddr = (resolved?.address ?? circle[0]?.address)?.toLowerCase();
  const activeContact = activeContactAddr
    ? contactProfiles.find((cp) => cp.address.toLowerCase() === activeContactAddr) ?? null
    : null;

  useEffect(() => {
    if (
      activeContact?.lastAmount &&
      !amount &&
      !userEditedAmount.current &&
      !draftLoaded &&
      !practiceLoaded
    ) {
      setAmount(activeContact.lastAmount);
      setPrefillSource(`Suggested from your last split with ${activeContact.displayLabel}`);
    }
  }, [activeContact, amount, draftLoaded, practiceLoaded]);

  const savedBillRef = useRef<string | null>(null);
  useEffect(() => {
    if (!created) {
      savedBillRef.current = null;
      return;
    }
    if (savedBillRef.current === created.toLowerCase()) return;
    const planned = amountOk ? amount : (activeContact?.lastAmount ?? '');
    if (!planned) return;
    savedBillRef.current = created.toLowerCase();
    const handlesRecord: Record<string, string> = {};
    for (const [k, v] of handles.entries()) {
      handlesRecord[k.toLowerCase()] = v;
    }
    for (const c of circle) {
      if (c.username) handlesRecord[c.address.toLowerCase()] = c.username;
    }
    if (resolved?.address && resolved.username) {
      handlesRecord[resolved.address.toLowerCase()] = resolved.username;
    }
    saveBillContext({
      billId: created,
      plannedAmount: planned,
      tokenSym,
      note,
      seats: seatAddrs,
      handles: handlesRecord,
    });
  }, [created, amountOk, amount, activeContact?.lastAmount, tokenSym, note, seatAddrs, handles, circle, resolved]);

  useEffect(() => {
    if (!created || !openTableMode || !isAddress(created) || typeof fetch !== 'function') return;
    if (configuredOpenTableRef.current === created.toLowerCase()) return;
    configuredOpenTableRef.current = created.toLowerCase();
    void fetch('/api/open-table', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'configure',
        bill: created,
        targetSeats: openTableSeats,
        amount: amountOk ? amount : undefined,
        token: tokenSym,
      }),
    }).catch(() => {
      /* fail-soft: URL query params keep Open Table active if API store misses */
    });
  }, [created, openTableMode, openTableSeats, amountOk, amount, tokenSym]);

  const intentDraft = useMemo(() => {
    if (!note.trim()) return null;
    const parsed = parseIntent(note, { defaultAsset: tokenInfo.label });
    const filteredAmbiguities = parsed.ambiguities.filter((chip) => {
      if (resolvedChips[chip]) return false;
      if (amountOk && (chip === 'amount not stated' || chip.startsWith('currency not named'))) {
        return false;
      }
      if (hasValidCounterparty && chip.startsWith('who is splitting')) {
        return false;
      }
      return true;
    });
    const nextSaidWhat =
      amountOk && parsed.perShareMinor === null
        ? `${amount} ${tokenInfo.label} split${seatsView >= 2 ? ` (${seatsView} seats)` : ''}`
        : parsed.saidWhat;
    const nextConfidence: 'high' | 'medium' | 'low' =
      filteredAmbiguities.length === 0
        ? 'high'
        : filteredAmbiguities.length === 1
          ? 'medium'
          : 'low';
    return {
      ...parsed,
      saidWhat: nextSaidWhat,
      ambiguities: filteredAmbiguities,
      confidence: nextConfidence,
    };
  }, [note, tokenInfo.label, resolvedChips, amountOk, amount, hasValidCounterparty, seatsView]);

  // VIRAL SPRINT-1 (owner ruling 2026-12-01): live Split Evenly calculator —
  // Total ÷ People = Per-seat USDC. Pure display math on the raw string input,
  // never mutates state, only shows when both sides are valid (>0).
  // Legacy name: perSeatUsdc holds the bill TOTAL (what you front). Per-seat share is
  // derived — payouts are total ÷ seats (L299-306), never a multiplied total.
  const perSeatUsdc = amountOk ? Number(amount) : null;
  const formattedTotalAmount =
    perSeatUsdc !== null
      ? tokenInfo.symbol === 'USDC'
        ? `$${perSeatUsdc.toFixed(2)} ${tokenInfo.label}`
        : `${amount} ${tokenInfo.label}`
      : '';
  // Circle-only state: the payee input was cleared on add — the label must read the
  // LAST added member's truth from `resolved` while it survives, never lie when null.
  const payeeLabel = resolved?.username ? `@${resolved.username}` : resolved?.address ? `${resolved.address.slice(0, 6)}…` : 'a friend';
  // M6-CREATE-QUICK-CHIPS-SPLIT-MATH (t_c7f2e3a5) G3: the split-math
  // denominator is the ON-CHAIN participant count at confirm time — the exact
  // seat array the wire sends (seatAddrs), never the local chip display
  // count. A chip toggled OFF or a not-yet-landed creator seat cannot move
  // this number. splitEvenly mirrors the frozen TandaBillV2 initiateSettlement
  // integer law, so the preview agrees with the settled vector cent-exact
  // (micro-USDC exact), replacing the old float `about` figure.
  const chainDenom = seatAddrs.length;
  const preview = splitEvenly(amountOk ? amount : null, chainDenom, tDec);
  // PHASE 2A §3.5: the USDC lane keeps the frozen micro-USDC sentence bytes;
  // WLD names its own unit so the preview can never lie about the scale.
  const shareLine = preview === null
    ? null
    : tDec === 6
      ? splitPreviewLine(preview)
      : splitPreviewLine(preview, { decimals: tDec, label: tokenInfo.label });

  const liveUsdcTotal =
    perSeatUsdc !== null && Number.isFinite(perSeatUsdc) && perSeatUsdc > 0
      ? tokenSym === 'USDC'
        ? perSeatUsdc
        : perSeatUsdc * WLD_USD_REFERENCE
      : null;
  const wldUsdEqNote =
    tokenSym === 'WLD' && perSeatUsdc !== null && Number.isFinite(perSeatUsdc) && perSeatUsdc > 0
      ? ` · ≈ $${(perSeatUsdc * WLD_USD_REFERENCE).toFixed(2)} USD-eq`
      : '';
  const [seatMode, setSeatMode] = useState(false);
  // Phase 1.5-F: the honest group figure for the pill + seat rows. Wire math
  // (chainDenom/preview above) stays untouched, display only, and it always
  // rides splitEvenly so it can never disagree with the on-chain vector.
  const effectiveGroupCount =
    circle.length > 0
      ? (groupIncludeMe ? 1 + circle.length : circle.length)
      : openTableMode
        ? openTableSeats
        : seatMode ? 2 : 1;
  const groupShare = effectiveGroupCount >= 2 ? splitEvenly(amountOk ? amount : null, effectiveGroupCount, tDec) : null;
  const groupExactUsdcShares = useMemo(() => {
    if (tokenSym !== 'USDC' || tDec !== 6 || !amountOk || effectiveGroupCount < 2) return null;
    try {
      const micro = parseUsdcToMicroBigInt(amount);
      return allocateDeterministicMicroShares(micro, effectiveGroupCount).sharesFormatted;
    } catch {
      return null;
    }
  }, [amount, amountOk, effectiveGroupCount, tDec, tokenSym]);
  const groupShareLabel =
    groupExactUsdcShares !== null && groupExactUsdcShares.length > 0
      ? new Set(groupExactUsdcShares).size === 1
        ? `$${groupExactUsdcShares[0]} ${tokenInfo.label}/seat`
        : `${groupExactUsdcShares.map((s) => `$${s}`).join(' / ')} ${tokenInfo.label} (0¢ drift)`
      : groupShare === null
        ? ''
        : `${fixedAmount(groupShare.payouts[0], tDec, 2, '0.00')} ${tokenInfo.label}/seat`;

  const [liveStanding, setLiveStanding] = useState<{
    settledBills: number;
    distinctCounterparties: number;
    verified: boolean;
  } | null>(null);

  useEffect(() => {
    if (!myWallet || !ADDR_RE.test(myWallet) || typeof fetch !== 'function') {
      setLiveStanding(null);
      return;
    }
    let cancelled = false;
    const vQ = session.status === 'authenticated' ? '1' : '0';
    fetch(`/api/hbs-standing?address=${encodeURIComponent(myWallet)}&verified=${vQ}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d || d.schema !== 'tanda-hbs-standing/v1' || !d.metrics) return;
        const sb = Number(d.metrics.settledBills ?? 0);
        const dc = Number(d.metrics.distinctCounterparties ?? 0);
        if (Number.isFinite(sb) && Number.isFinite(dc)) {
          setLiveStanding({
            settledBills: sb,
            distinctCounterparties: dc,
            verified: Boolean(d.verified ?? session.status === 'authenticated'),
          });
        }
      })
      .catch(() => {
        /* keep B1 baseline if standing endpoint is unavailable */
      });
    return () => {
      cancelled = true;
    };
  }, [myWallet, session.status]);

  const [peerTrust, setPeerTrust] = useState<{
    bandId: string;
    bandLabel: string;
    humanCapUsdc: number;
    guestCapUsdc: number;
    settledBills: number;
    trustBureauUrl: string;
    trustScore100: number | null;
    classification: string | null;
    classificationLabel: string | null;
    isContract: boolean | null;
    cautionLabel: string | null;
  } | null>(null);

  useEffect(() => {
    const targetAddr = resolved?.address;
    if (!targetAddr || isSelfPayee || typeof fetch !== 'function') {
      setPeerTrust(null);
      return;
    }
    let cancelled = false;
    setPeerTrust(null);
    const reqParam =
      myWallet && ADDR_RE.test(myWallet) ? `&requester=${encodeURIComponent(myWallet)}` : '';
    fetch(`/api/hbs-standing?address=${encodeURIComponent(targetAddr)}${reqParam}`, {
      cache: 'no-store',
    })
      .then((r) => (r && r.ok ? r.json() : null))
      .then((d) => {
        if (
          cancelled ||
          !d ||
          !d.band?.id ||
          typeof d.band?.effectiveCapUsdc !== 'number'
        ) {
          return;
        }
        const queryHandle = resolved?.username
          ? `@${resolved.username}`
          : String(d.worldHandle ?? targetAddr);
        const firstCaution =
          Array.isArray(d.cautionIndicators) && d.cautionIndicators[0]?.label
            ? String(d.cautionIndicators[0].label)
            : null;
        setPeerTrust({
          bandId: String(d.band.id),
          bandLabel: String(d.band.label ?? 'first trust'),
          humanCapUsdc: Number(d.band.humanCapUsdc ?? d.band.effectiveCapUsdc ?? 50),
          guestCapUsdc: Number(d.band.guestCapUsdc ?? 25),
          settledBills: Number(d.metrics?.settledBills ?? 0),
          trustBureauUrl:
            typeof d.trustBureauUrl === 'string' && d.trustBureauUrl
              ? d.trustBureauUrl
              : `/trust/${encodeURIComponent(queryHandle)}`,
          trustScore100:
            typeof d.trustScore?.score100 === 'number' ? d.trustScore.score100 : null,
          classification:
            typeof d.trustScore?.classification === 'string' ? d.trustScore.classification : null,
          classificationLabel:
            typeof d.trustScore?.classificationLabel === 'string'
              ? d.trustScore.classificationLabel
              : null,
          isContract: typeof d.isContract === 'boolean' ? d.isContract : null,
          cautionLabel: firstCaution,
        });
      })
      .catch(() => {
        /* non-blocking counterparty trust preview */
      });
    return () => {
      cancelled = true;
    };
  }, [resolved?.address, resolved?.username, isSelfPayee, myWallet]);

  const hbsComfort = useMemo(() => {
    if (liveUsdcTotal === null) return null;
    const profile = deriveHbsProfile(
      signedIn
        ? (() => {
            const sb = liveStanding?.settledBills ?? 0;
            const dc = liveStanding?.distinctCounterparties ?? 0;
            const cleanEpochs = sb >= 3 ? Math.min(16, Math.max(2, sb)) : sb;
            const earnedStandingUsdc = Math.max(120, sb * 180 + dc * 60);
            return {
              actorClass: (liveStanding?.verified ?? session.status === 'authenticated')
                ? 'verified_human'
                : 'guest_bistander',
              settledBills: sb,
              cleanEpochs,
              distinctCounterparties: dc,
              earnedStandingUsdc,
            } as const;
          })()
        : {
            actorClass: 'guest_bistander',
            settledBills: 0,
            cleanEpochs: 0,
            distinctCounterparties: 0,
            earnedStandingUsdc: 0,
          },
    );
    return assessBillComfort(profile, liveUsdcTotal);
  }, [liveUsdcTotal, signedIn, liveStanding, session.status]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('tanda:hbs-create-preview', {
        detail: { verified: signedIn, billTotalUsdc: liveUsdcTotal },
      }),
    );
  }, [signedIn, liveUsdcTotal]);

  // rank-14/D6: the invite exists ONLY for a deployed bill — the universal
  // World App link, real bill address baked in, /bills/[id] landing route,
  // deal context riding the path query (KAIZEN-1 wire contract).
  const invite = useMemo(() => {
    if (!created) return null;
    try {
      const url = buildBillInviteUrl(created, PORTAL_APP_ID, {
        route: 'bills',
        amount: amountOk ? amount : undefined,
        redirect: billInvitePath(created, {
          route: 'bills',
          amount: amountOk ? amount : undefined,
        }),
      });
      if (amountOk && !url.includes('amount')) {
        return `${url}${url.includes('?') ? '&' : '?'}amount=${encodeURIComponent(amount)}`;
      }
      return url;
    } catch {
      return null;
    }
  }, [created, amount, amountOk]);


  // U7A P0 (owner 12-14): the browser wallet lane returns a real EVM
  // txHash — feeding it to lifecycle.track() made useUserOpStatus poll the
  // MiniKit relayer for a hash it never saw, pinning "2. On World" forever
  // (the 5 WLD / 1 WLD test bills). Poll the chain receipt instead: decode
  // BillCreated, promote the address into the created channel, and drop the
  // bill into the recent-bills lane so My Splits sees it immediately.
  async function trackBrowserCreate(hash: string, seats: Address[], amt: string) {
    setBrowserPolling(true);
    try {
      for (let i = 0; i < 30; i++) {
        const receipt = await fetchTransactionReceipt(CHAIN.rpcUrl, hash, 6000).catch(() => null);
        const decoded = billCreatedFromReceipt(receipt, DEPLOY_STATE.factory);
        if (decoded.status === "success") {
          setBrowserCreated(decoded.bill_address as Address);
          writeRecentBill({
            bill_id: decoded.bill_address,
            creator: myWallet ?? "",
            seats: [...seats],
            token: tokenInfo.symbol,
            amount: amt,
            decimals: tokenInfo.decimals,
            created_at: new Date().toISOString(),
          });
          void fetch("/api/index-bill", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              billAddress: decoded.bill_address,
              creator: myWallet,
              seats,
              token: tokenInfo.symbol,
              totalAmount: amt,
            }),
          }).catch(() => {});
          return;
        }
        if (decoded.status === "no_event") {
          setDeadEnd("The wallet confirmed, but no bill was minted on-chain. Nothing was charged — try again.");
          return;
        }
        await new Promise((res) => setTimeout(res, 2000));
      }
      setDeadEnd("Still confirming on-chain. Your bill will appear here in a moment.");
    } finally {
      setBrowserPolling(false);
    }
  }

  const [armedMacroKey, setArmedMacroKey] = useState<string | null>(null);
  const macroKey = `${tokenInfo.symbol}:${amount.trim()}:${seatAddrs.join(',')}`;
  const frictionAssessment = assessPositiveFrictionCeremony({
    fn: 'createBill',
    amount,
    token: tokenInfo.symbol,
  });
  const requiresMacroHold = signedIn && frictionAssessment.requiresHold;
  const macroArmed = !requiresMacroHold || armedMacroKey === macroKey;
  const resolvedProfile = resolved?.address
    ? contactProfiles.find((c) => c.address.toLowerCase() === resolved.address.toLowerCase())
    : undefined;

  async function submit() {
    if (!ready || !macroArmed || browserPolling) return; // circle-only submits ride seatAddrs, never the cleared payee input
    setWalletUnreachable(false);
    reset();
    const seats = seatAddrs;
    // PHASE 2A §3.5: create rides the lane facade — factory lane encodes the
    // byte-identical USDC createBillData(seats[0], seats); router lane targets
    // the static TandaRouter with the PICKED token (USDC/WLD).
    const built = laneCreateBill(tokenInfo.address, seats);
    if (!built.ops) {
      setDeadEnd(built.error);
      return;
    }
    const r = await sendOps(built.ops);
    if (r.ok && r.hash) {
      if (r.lane === "eip1193") {
        // U7A P0: real EVM txHash — never feed it to the MiniKit relayer poll.
        void trackBrowserCreate(r.hash, seatAddrs, amount);
        return;
      }
      lifecycle.track(r.hash); // S29B-3 census: create sign rides the golden lifecycle
      return;
    }
    // S29B-4 rank 11: a user cancel, a wrong chain, a daily cap or a dry
    // wallet are DECISIONS/FACTS, not a generic collapse — show the honest
    // per-reason line and keep the form. Only a wallet we truly can't reach
    // (or an ok-with-no-hash payload) additionally raises the World App note;
    // recovery rides the useUserOpStatus lifecycle (track/retry), so the old
    // POST /api/v2/create-bill fallback leg is retired by main #119's design.
    const reason = r.ok ? 'not_ready' : r.reason;
    setDeadEnd(deadEndLine(reason));
    setWalletUnreachable(reason === 'not_ready');
  }

  return (
    <div
      className="tb-v3-card flex flex-col gap-4"
      data-testid="create-form"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p data-testid="create-explainer" className="text-sm text-neutral-400">
          Funds stay locked in a neutral contract until everyone confirms, or
          refund in full {refundAfter}.
        </p>
        {(session.status === 'loading' || resolving || inflight) && (
          <span
            role="status"
            data-testid="create-syncing-pill"
            className="obsidian-tonal-well inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-0.5 font-mono text-[10px] text-sky-300"
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" aria-hidden="true" />
            Syncing live chain...
          </span>
        )}
      </div>
      {milestoneInfo && (
        <div
          data-testid="create-milestone-banner"
          className="obsidian-tonal-well flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs text-slate-200"
        >
          <span>
            <strong className="text-amber-300">{milestoneInfo.label}</strong> (
            ${(Number(amount) || 0).toFixed(2)} of ${Number(milestoneInfo.total).toFixed(2)} total)
          </span>
          <button
            type="button"
            data-testid="create-milestone-use-full"
            onClick={() => {
              userEditedAmount.current = true;
              setAmount(milestoneInfo.total);
              setMilestoneInfo(null);
            }}
            className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-lg border border-slate-700/80 bg-slate-900/80 px-3 text-[11px] font-semibold text-sky-300 transition hover:border-sky-500/50"
          >
            Use full ${Number(milestoneInfo.total).toFixed(2)}
          </button>
        </div>
      )}
      <div
        data-testid="create-step-strip"
        role="list"
        aria-label="Split creation steps"
        className="obsidian-tonal-well grid grid-cols-3 gap-1.5 rounded-xl p-2 text-xs"
      >
        {[
          { label: '1. Circle', accent: '#38BDF8', done: seatsView > 0 },
          { label: '2. Amount', accent: '#F7931A', done: seatsView > 0 && amountOk },
          { label: '3. Share link', accent: '#10B981', done: created !== null },
        ].map((step) => (
          <div
            key={step.label}
            role="listitem"
            data-done={step.done ? 'yes' : 'no'}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-center font-semibold ${
              step.done
                ? 'bg-sky-500/15 text-sky-200'
                : 'bg-[#070B14]/60 text-neutral-300'
            }`}
          >
            <span
              aria-hidden="true"
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: step.accent }}
            />
            <span>{step.done ? `✓ ${step.label}` : step.label}</span>
          </div>
        ))}
      </div>
      {/* G4/G8 (t_d803f4b6): the draft banner is DRAFT-only truth + the circle
          privacy line, in plain English, on every prefilled open. */}
      {draftLoaded && (
        <p
          data-testid="create-draft-note"
          className="rounded-xl border border-sky-700/40 bg-sky-950/30 px-3 py-2 text-xs font-semibold text-sky-200"
        >
          Draft from your last receipt. The amount and circle are pre-filled;
          nothing is charged until you tap create and fund it yourself. Only
          people in this circle can see your splits.
        </p>
      )}
      {practiceLoaded && (
        <p
          data-testid="create-practice-banner"
          className="rounded-xl border border-emerald-600/40 bg-emerald-950/30 px-3 py-2 text-xs leading-relaxed text-emerald-200"
        >
          Practice Micro-Bill pre-filled. Add a
          trusted friend by @username or 0x address. Every seat pulls 100% of
          its confirmed share directly, or refunds in full {refundAfter} with
          zero TandaHBS penalty.{" "}
          <Link
            href="/learn"
            data-testid="create-practice-back-try"
            className="inline-block font-semibold text-sky-300 underline underline-offset-2 hover:text-sky-200"
          >
            ← Replay 60s Try TandaBill guide
          </Link>
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm text-neutral-300">
        Who are you splitting with?
        <div className="relative flex items-center">
          <input
            data-testid="create-payee"
            inputMode="text"
            value={payee}
            onChange={(e) => {
              prefilledContactRef.current = null;
              setPayee(e.target.value.trim());
            }}
            placeholder="@username, 0x…, wld:0x…, or wallet QR"
            className="tb-input w-full px-3 py-3 pr-16 font-mono text-sm"
          />
          {payee.length > 0 && (
            <button
              type="button"
              data-testid="create-payee-clear"
              aria-label="Clear recipient"
              onClick={() => {
                prefilledContactRef.current = null;
                setPayee('');
                setResolved(null);
                setResolveErr(null);
                setAddrFormat(null);
                setChecksumSuggestion(null);
              }}
              className="absolute right-2 rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 py-1 text-xs font-medium text-neutral-300 hover:border-neutral-500"
            >
              Clear
            </button>
          )}
        </div>
        {payee && resolving && <span data-testid="create-payee-resolving" className="text-xs text-neutral-500">Resolving {payee.replace(/^@/, '')}…</span>}
        {payee && resolved?.address && !resolving && (
          <>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="create-payee-chip"
              aria-pressed={chipActive}
              title="Tap to select this seat"
              onClick={() => setChipActive((a) => !a)}
              className={`min-h-[44px] self-start rounded-lg border px-3 py-2 text-xs ${
                chipActive
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                  : 'border-neutral-700 bg-neutral-900 text-emerald-400 hover:border-emerald-500'
              }`}
            >
              {resolved.kind === 'username'
                ? `@${resolved.username} → ${resolved.address.slice(0, 8)}…${resolved.address.slice(-4)}`
                : `Wallet address ✓ · ${shortAddress(resolved.address)}`}
            </button>
            {resolvedProfile && resolvedProfile.settledCount > 0 && (
              <span
                data-testid="create-shared-history-chip"
                className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300"
              >
                {resolvedProfile.settledCount === 1
                  ? 'Settled 1 split together ✓'
                  : `Settled ${resolvedProfile.settledCount} splits together ✓`}
              </span>
            )}
            {resolved.kind === 'address' && addrFormat && addrFormat !== 'hex' && (
              <span
                data-testid="create-address-format"
                className="self-start rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300"
              >
                {addrFormat === 'erc3770'
                  ? 'Safe chain prefix verified'
                  : addrFormat === 'eip681'
                    ? 'Wallet QR URI extracted'
                    : 'CAIP-10 chain ID verified'}
              </span>
            )}
          </div>
          {/* P2A-DEVICE-4: naming yourself is a fact, not a seat — say so and
              keep the button honestly asleep (seatAddrs drops a self payee). */}
          {isSelfPayee && (
            <span data-testid="create-self-blocked" className="text-xs text-red-400">
              That is your own wallet. Add a friend to split with.
            </span>
          )}
          {resolved?.address && !isSelfPayee && circle.length < MAX_SEATS && !alreadyIn(resolved) && (
            <button type="button" data-testid="create-circle-add" onClick={addToCircle}
              className="min-h-[44px] rounded-full border border-sky-500/60 px-4 text-sm font-semibold text-sky-300">
              + Add {resolved.username ? `@${resolved.username}` : 'wallet'} to the circle
            </button>
          )}
          {peerTrust && !isSelfPayee && (
            <div
              data-testid="create-counterparty-trust"
              className={`flex flex-col gap-1.5 rounded-xl border px-3 py-2 text-xs text-neutral-200 ${
                peerTrust.classification === 'risky_caution' || peerTrust.cautionLabel
                  ? 'border-rose-500/50 bg-rose-950/25'
                  : 'border-[#1E6FD9]/35 bg-[#1E6FD9]/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  TandaHBS Check: <strong>{peerTrust.bandId}</strong> ({peerTrust.bandLabel})
                  {peerTrust.trustScore100 !== null && (
                    <> · <strong>Trust {peerTrust.trustScore100}/100</strong>{peerTrust.classificationLabel ? ` (${peerTrust.classificationLabel})` : ''}</>
                  )}
                  {peerTrust.isContract === true && ' · Smart Contract / AA'}
                  {' '}· comfort up to ${peerTrust.humanCapUsdc} USDC (${peerTrust.guestCapUsdc} Guest) · {peerTrust.settledBills} settled
                </span>
                <a
                  href={peerTrust.trustBureauUrl}
                  className="inline-flex min-h-[44px] items-center font-semibold text-sky-300 underline-offset-4 hover:underline"
                >
                  Trust Report ↗
                </a>
              </div>
              {(peerTrust.classification === 'risky_caution' || peerTrust.cautionLabel) && (
                <p data-testid="create-counterparty-caution" className="font-semibold text-rose-200">
                  Caution: {peerTrust.cautionLabel ?? 'Risk indicators detected'} — keep first split bounded inside non-custodial escrow.
                </p>
              )}
            </div>
          )}
          </>
        )}
        {/* GLASS-CAUGHT (prod :3118 run): the roster must survive the payee-input
            clear — it is the circle's own surface, not the chip's child. */}
        {circle.length > 0 && (
          <div data-testid="create-circle-roster" className="flex flex-wrap gap-2" role="list" aria-label="Split circle">
            {circle.map((c, i) => {
              const labelName = c.username ?? handles.get(c.address.toLowerCase());
              const seatProfile = contactProfiles.find(
                (p) => p.address.toLowerCase() === c.address.toLowerCase(),
              );
              return (
                <button key={c.address} type="button" role="listitem" data-testid={`create-seat-${i}`}
                  onClick={() => removeFromCircle(i)} aria-label={`Remove ${c.username ?? labelName ?? c.address}`}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-sky-500/15 px-4 text-sm font-semibold text-sky-200">
                  <span>
                    {labelName
                      ? `@${labelName.replace(/^@/, '')}`
                      : `${c.address.slice(0, 6)}…${c.address.slice(-4)}`}
                  </span>
                  {seatProfile && seatProfile.settledCount > 0 && (
                    <span
                      data-testid={`create-seat-history-${i}`}
                      className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300"
                    >
                      · {seatProfile.settledCount}✓
                    </span>
                  )}
                  <span aria-hidden className="text-neutral-400">×</span>
                </button>
              );
            })}
          </div>
        )}
        {payee && !resolved?.address && !resolving && resolveErr && (
          <div className="flex flex-col gap-1.5">
            <span data-testid="create-payee-error" className="text-xs text-red-400">{RESOLVE_ERR_COPY[resolveErr]}</span>
            {resolveErr === 'checksum' && checksumSuggestion && (
              <button
                type="button"
                data-tap-tight
                data-testid="create-apply-checksum"
                onClick={() => setPayee(checksumSuggestion)}
                className="min-h-[44px] self-start rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-2 font-mono text-xs font-semibold text-amber-200 hover:border-amber-400"
              >
                {`Use verified EIP-55 checksum (${shortAddress(checksumSuggestion)})`}
              </button>
            )}
          </div>
        )}
      </label>

      {contactProfiles.length > 0 && !created && (
        <div data-testid="create-recent-contacts" className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Recent contacts
          </span>
          <div className="flex flex-wrap gap-1.5">
            {contactProfiles.slice(0, 6).map((c) => {
              const isSelected =
                resolved?.address.toLowerCase() === c.address.toLowerCase() ||
                circle.some((x) => x.address.toLowerCase() === c.address.toLowerCase());
              return (
                <button
                  key={c.address}
                  type="button"
                  data-tap-tight
                  aria-pressed={isSelected}
                  className="min-h-[44px] min-w-[44px] rounded-full px-3.5 text-xs font-semibold"
                  onClick={() => {
                    if (!payee && circle.length === 0) {
                      const checksummed = getAddress(c.address);
                      const nextPayee = c.username ? `@${c.username}` : checksummed;
                      const nextResolved: NonNullable<Resolved> = {
                        kind: c.username ? 'username' : 'address',
                        address: checksummed,
                        username: c.username,
                      };
                      prefilledContactRef.current = {
                        payee: nextPayee,
                        resolved: nextResolved,
                      };
                      setPayee(nextPayee);
                      setResolved(nextResolved);
                      setResolveErr(null);
                      setResolving(false);
                      if (c.tokenSym === 'WLD' && wldAvailable) {
                        setTokenSym('WLD');
                      }
                      if (!amount && c.lastAmount) {
                        setAmount(c.lastAmount);
                        setPrefillSource(`Auto-filled from last split with ${c.displayLabel}`);
                      }
                      if (!note && c.lastNote) {
                        setNote(c.lastNote);
                      }
                    } else if (
                      !circle.some((x) => x.address.toLowerCase() === c.address.toLowerCase()) &&
                      circle.length < MAX_SEATS &&
                      (!myWallet || c.address.toLowerCase() !== myWallet.toLowerCase())
                    ) {
                      setCircle((cs) => [
                        ...cs,
                        {
                          kind: c.username ? 'username' : 'address',
                          address: getAddress(c.address),
                          username: c.username,
                        },
                      ]);
                      if (!amount && c.lastAmount) {
                        setAmount(c.lastAmount);
                        setPrefillSource(`Auto-filled from last split with ${c.displayLabel}`);
                      }
                    }
                  }}
                >
                  {c.displayLabel}
                  {c.lastAmount ? ` · ${c.lastAmount} ${c.tokenSym}` : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* M6B: 1-tap shareContacts circle + chat() invite — renders ONLY in
          World App (zero-dead-button law), invisible everywhere else. */}
      <InviteCirclePicker onAdd={addPickerContacts} />
      {/* Consolidated 2-way toggle (Slot 2 Section 6.4): Standard Seats | Open Table (Claim by Link) */}
      <div
        role="group"
        aria-label="Participant seating mode"
        className="grid grid-cols-2 gap-1 rounded-xl border border-neutral-800 bg-neutral-900/60 p-1"
      >
        <button
          type="button"
          data-tap-tight
          data-testid="create-seat-mode"
          aria-pressed={!openTableMode}
          onClick={() => {
            setOpenTableMode(false);
            setSeatMode(false);
          }}
          className={`min-h-[44px] rounded-lg px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
            !openTableMode
              ? "border border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8]"
              : "border border-transparent text-neutral-300 hover:text-neutral-100"
          }`}
        >
          Standard Seats
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={openTableMode}
          data-tap-tight
          data-testid="create-open-table-toggle"
          onClick={() => {
            setOpenTableMode((prev) => {
              const next = !prev;
              setSeatMode(next);
              return next;
            });
          }}
          className={`min-h-[44px] rounded-lg px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
            openTableMode
              ? "border border-rose-400/70 bg-rose-500/15 text-rose-200"
              : "border border-transparent text-neutral-300 hover:text-neutral-100"
          }`}
        >
          Open Table (Claim by Link)
        </button>
      </div>
      <p
        data-testid="create-open-table-hint"
        className="text-[11px] text-slate-400"
      >
        Includes Itemized + 20% Pool split calculator in Open Table mode.
      </p>
      {openTableMode && (() => {
        const openTableUrl = created && isAddress(created)
          ? buildOpenTableClaimUrl({
              host: clientOrigin,
              bill: created as Address,
              seats: openTableSeats,
              amount: amountOk ? amount : undefined,
              token: tokenSym,
            })
          : buildOpenTableDraftUrl({
              host: clientOrigin,
              seats: openTableSeats,
              amount: amountOk ? amount : undefined,
              token: tokenSym,
            });
        const qr = qrSvg(openTableUrl);
        return (
          <>
          <section
            data-testid="create-open-table-panel"
            aria-label="Open Table claim link setup"
            className="obsidian-tonal-well flex flex-col gap-3 rounded-xl border border-sky-400/30 p-3.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-sky-300">
                  Open Table · Claim Later
                </p>
                <p className="text-xs leading-relaxed text-slate-300">
                  Pick 2 to 5 seats and share one protected domain link. Participants sign in to claim a chair before you confirm them on-chain.
                </p>
              </div>
              <div className="shrink-0 rounded-xl bg-[#F8FAFC] p-2">
                <svg
                  viewBox={`0 0 ${qr.size} ${qr.size}`}
                  width={96}
                  height={96}
                  role="img"
                  aria-label="Open Table claim link QR code"
                  data-testid="create-open-table-qr"
                >
                  <path d={qr.d} fill="#06090F" />
                </svg>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Target Open Table seats">
              {OPEN_TABLE_SEAT_CHOICES.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={openTableSeats === n}
                  data-testid={`create-open-table-seats-${n}`}
                  onClick={() => {
                    setOpenTableSeats(n);
                    setSeatMode(true);
                  }}
                  className={`min-h-[44px] min-w-[52px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                    openTableSeats === n
                      ? "border-sky-400 bg-sky-400/15 text-sky-200"
                      : "border-neutral-700 bg-neutral-900 text-neutral-300"
                  }`}
                >
                  {n} seats
                </button>
              ))}
            </div>
            {groupShareLabel && (
              <p data-testid="create-open-table-share-note" className="font-mono text-xs tabular-nums text-slate-200">
                Equal share across {openTableSeats} seats: {groupShareLabel.replace(/\/seat/g, ' each seat')}
              </p>
            )}
            <p
              data-testid="create-open-table-url"
              className="break-all rounded-lg border border-slate-800 bg-[#06090F] px-2.5 py-2 font-mono text-[11px] text-slate-300"
            >
              {openTableUrl}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="create-open-table-copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(openTableUrl).catch(() => {});
                  setOpenTableCopied(true);
                  setTimeout(() => setOpenTableCopied(false), 1800);
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-sky-400/45 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-200 transition hover:border-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                Copy Open Table Link
              </button>
              <span
                role="status"
                aria-live="polite"
                data-testid="create-open-table-copy-status"
                className="text-xs font-medium text-emerald-300"
              >
                {openTableCopied ? "Copied Open Table link" : ""}
              </span>
            </div>
          </section>
          {amountOk && (
            <GuestTableInviteCard
              seatCount={openTableSeats}
              amountStr={amount}
              tokenSymbol={tokenInfo.symbol as "USDC" | "WLD"}
              tokenDecimals={tDec}
              inviteUrl={openTableUrl}
            />
          )}
          </>
        );
      })()}
      {seatMode && (
        <ul data-testid="create-seat-mode-list" className="flex flex-col gap-1.5">
          {(circle.length > 0
            ? groupIncludeMe
              ? [
                  'Seat 1 · you',
                  ...circle.map((c, i) => `Seat ${i + 2} · ${c.username ? `@${c.username}` : `${String(c.address).slice(0, 6)}…`}`),
                ]
              : circle.map((c, i) => `Seat ${i + 1} · ${c.username ? `@${c.username}` : `${String(c.address).slice(0, 6)}…`}`)
            : openTableMode
              ? Array.from({ length: openTableSeats }, (_, idx) =>
                  idx === 0 ? 'Seat 1 · you' : `Seat ${idx + 1} · open claim`,
                )
              : seatAddrs.length > 0
                ? ['Seat 1 · you', ...seatAddrs.slice(1).map((addr, i) => `Seat ${i + 2} · ${String(addr).slice(0, 6)}…`)]
                : ['Seat 1 · you', 'Seat 2 · claim link']
          ).map((label, i) => {
            const exactRowShare =
              groupExactUsdcShares && groupExactUsdcShares[i]
                ? `$${groupExactUsdcShares[i]} ${tokenInfo.label}`
                : groupShare && groupShare.payouts[i] !== undefined
                  ? `${fixedAmount(groupShare.payouts[i], tDec, 2, '0.00')} ${tokenInfo.label}`
                  : null;
            return (
              <li
                key={`${label}-${i}`}
                data-testid={`create-seat-row-${i}`}
                className="flex items-center justify-between rounded-lg border border-neutral-800 bg-neutral-900/60 px-3 py-1.5 text-xs text-neutral-300"
              >
                <span>{label}</span>
                <span className="font-mono tabular-nums text-neutral-400">
                  {exactRowShare ?? (shareLine ?? 'equal split')}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <label className="flex flex-col gap-1 text-sm text-neutral-300">
        {/* PHASE 2A §3.5 token selector: USDC default, WLD opt-in with a calm
            one-line volatility note. Zero fiat-oracle UI in V1 (directive). */}
        <span className="flex flex-wrap items-center gap-2">
          <span>Pay with</span>
          <button
            type="button"
            data-testid="create-token-usdc"
            aria-pressed={tokenSym === 'USDC'}
            onClick={() => setTokenSym('USDC')}
            className={`min-h-[44px] min-w-[64px] rounded-full border px-4 text-xs font-semibold ${
              tokenSym === 'USDC'
                ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                : 'border-neutral-700 bg-neutral-900 text-neutral-300'
            }`}
          >
            USDC
          </button>
          <button
            type="button"
            data-testid="create-token-wld"
            aria-pressed={tokenSym === 'WLD'}
            disabled={!wldAvailable}
            onClick={() => wldAvailable && setTokenSym('WLD')}
            className={`min-h-[44px] min-w-[64px] rounded-full border px-4 text-xs font-semibold disabled:opacity-50 ${
              tokenSym === 'WLD'
                ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                : 'border-neutral-700 bg-neutral-900 text-neutral-300'
            }`}
          >
            WLD
          </button>
        </span>
        {tokenSym === 'WLD' && wldAvailable && (
          <p data-testid="create-wld-note" className="text-xs text-amber-300/90">
            WLD price can change while held in escrow.
          </p>
        )}
        {!wldAvailable && (
          <p data-testid="create-wld-off" className="text-xs text-neutral-500">
            WLD settles on World Chain mainnet. USDC is the pairing here.
          </p>
        )}
        Amount ({tokenInfo.label})
        {activeContact?.lastAmount && (
          <div data-testid="create-context-chips" className="flex flex-wrap gap-1.5">
            <button
              type="button"
              data-tap-tight
              aria-pressed={amount === activeContact.lastAmount}
              className="min-h-[44px] min-w-[44px] rounded-full px-3.5 text-xs font-semibold"
              onClick={() => {
                userEditedAmount.current = true;
                setAmount(activeContact.lastAmount!);
                setPrefillSource(`Auto-filled from last split with ${activeContact.displayLabel}`);
              }}
            >
              {`Last w/ ${activeContact.displayLabel}: ${activeContact.lastAmount}`}
            </button>
            {activeContact.halfAmount && (
              <button
                type="button"
                data-tap-tight
                aria-pressed={amount === activeContact.halfAmount}
                className="min-h-[44px] min-w-[44px] rounded-full px-3.5 text-xs font-semibold"
                onClick={() => {
                  userEditedAmount.current = true;
                  setAmount(activeContact.halfAmount!);
                  setPrefillSource(`Half of last split with ${activeContact.displayLabel}`);
                }}
              >
                {`Half: ${activeContact.halfAmount}`}
              </button>
            )}
          </div>
        )}
        {/* Owner V1-C 12-14: 6 symmetric chips $5/$25/$50/$100/$200/$500
            spanning $5-$500 in a deterministic 3x2 grid — zero orphan wraps.
            ($85 scenario chip deleted per decree; 34px data-tap-tight.) */}
        <div data-testid="create-quick-chips" className="grid grid-cols-3 gap-1.5 pb-1">
          {[5, 25, 50, 100, 200, 500].map((q) => (
            <button
              key={q}
              type="button"
              data-tap-tight
              data-testid={`create-quick-${q}`}
              aria-pressed={Number(amount) === q}
              className="h-[34px] min-h-[34px] min-w-[34px] shrink-0 rounded-full px-3 text-xs font-semibold"
              onClick={() => {
                userEditedAmount.current = true;
                setPrefillSource(null);
                setAmount(String(q));
              }}
            >
              {tokenInfo.symbol === 'USDC' ? `$${q}` : `${q} WLD`}
            </button>
          ))}
        </div>
        <input
          data-testid="create-amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => {
            userEditedAmount.current = true;
            setPrefillSource(null);
            setAmount(e.target.value.trim());
          }}
          placeholder={
            activeContact?.lastAmount ??
            'e.g. 50'
          }
          className="tb-input resize-none px-4 py-3 text-[36px] font-bold leading-none tabular-nums"
        />
        {prefillSource && (
          <p data-testid="create-contact-prefill-note" className="text-xs text-sky-300/90">
            {prefillSource}
          </p>
        )}
        {perSeatUsdc !== null && seatsView >= 1 && (
          <p
            data-testid="create-per-person-pill"
            className="inline-flex w-fit flex-wrap items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300 tabular-nums"
          >
            {(circle.length > 0 || seatMode) && groupShare !== null
              ? `Group escrow (${effectiveGroupCount} people) · ${groupShareLabel} · $0.00 fee`
              : !seatMode && circle.length === 0
                ? `1-to-1 escrow · ${formattedTotalAmount}${wldUsdEqNote} · $0.00 fee`
                : `Group escrow (${effectiveGroupCount} people) · equal split · $0.00 fee`}
          </p>
        )}
        <span data-testid="create-amount-note" className="text-xs text-neutral-500">
          {/* §5 copy table: two-step truth, no decimals lecture; the error line
              already carries the numeric rule when a value is actually wrong. */}
          {tokenSym === "WLD" && wldAvailable
            ? "Step 1 creates the bill (no money moves yet). Step 2 locks your WLD in escrow. WLD price can change while held in escrow."
            : `Step 1 creates the bill (no money moves yet). Step 2 locks your ${tokenInfo.label} in escrow.`}
        </span>
        {amount && !amountOk && <span data-testid="create-amount-error" className="text-xs text-red-400">Numbers only, up to {tDec} decimals, greater than zero.</span>}
        {perSeatUsdc !== null && (
            <div data-testid="create-escrow-preview" className="rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-300">
              <span data-testid="create-total-line">
                {tokenInfo.symbol === 'USDC' ? (
                  <>Total: ${perSeatUsdc.toFixed(2)} {tokenInfo.label}</>
                ) : (
                  <>Total: {formattedTotalAmount}</>
                )}
              </span>
              {circle.length > 0 && shareLine !== null ? ` · you fund it next · across ${preview!.seats} on-chain seats, ${shareLine}, paid out once everyone confirms plus a ${safetyWindow}.` : ' · held by the contract until everyone confirms.'}
              {hbsComfort && (
                <span
                  data-testid="create-hbs-comfort"
                  className={`mt-1 block text-[11px] ${
                    hbsComfort.withinCap ? "text-sky-300" : "font-semibold text-rose-300"
                  }`}
                >
                  {hbsComfort.summary}
                </span>
              )}
              {hbsComfort && !hbsComfort.withinCap && (
                <span
                  data-testid="create-hbs-autofit"
                  className="mt-1 block text-[11px] font-semibold text-sky-300"
                >
                  {`Auto-Fit suggestion: keep this bill at or under $${hbsComfort.capUsdc.toLocaleString("en-US")}, or verify as Verified Human · World ID (PoH) to raise your band ($50 Verified B1 / $25 to $500 Guest).`}{' '}
                  <button
                    type="button"
                    data-tap-tight
                    data-testid="create-hbs-autofit-btn"
                    onClick={() => {
                      userEditedAmount.current = true;
                      setAmount(
                        tokenInfo.symbol === 'USDC'
                          ? String(hbsComfort.capUsdc)
                          : String(Math.max(1, Math.floor(hbsComfort.capUsdc / WLD_USD_REFERENCE))),
                      );
                    }}
                    className="ml-1 inline-flex min-h-[32px] items-center rounded-full border border-sky-400/60 bg-sky-400/15 px-2.5 text-[11px] font-bold text-sky-200"
                  >
                    {`Auto-Fit to $${hbsComfort.capUsdc.toLocaleString("en-US")}`}
                  </button>
                </span>
              )}
              {/* Owner directive 12-14 (World ID V4, 1c-ii): when an
                  unverified or signed-out user crosses $25, pair the
                  Auto-Fit Seats suggestion with the 1-tap verify CTA. */}
              {hbsComfort && liveUsdcTotal !== null && liveUsdcTotal > 25 && (!signedIn || !hbsComfort.withinCap) && (
                <a
                  href="/profile#worldid-verify"
                  data-testid="create-verify-cta"
                  className="mt-1 block text-[11px] font-semibold text-sky-300 underline decoration-sky-400/60"
                >
                  Verified Human · World ID (PoH) → enables $50 Verified B1 to $15,000 split caps ($25 to $500 Guest)
                </a>
              )}
            </div>
          )}
      </label>

      <ScientificSplitDrawer
        participantLabels={
          circle.length > 0
            ? [
                'You',
                ...circle.map((c) =>
                  c.username
                    ? `@${c.username.replace(/^@/, '')}`
                    : `${c.address.slice(0, 6)}…${c.address.slice(-4)}`,
                ),
              ]
            : ['You', resolved?.username ? `@${resolved.username}` : 'Friend']
        }
        tokenSymbol={tokenInfo.symbol}
        onApplyAmount={(val) => setAmount(val)}
      />

      <label className="flex flex-col gap-1 text-sm text-neutral-300">
        What is this for?
        <textarea
          data-testid="create-note"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setResolvedChips({});
          }}
          rows={3}
          maxLength={280}
          placeholder="e.g. Dinner $24 USDC 4 ways, invoice #4021…"
          className="rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-3 text-sm text-neutral-100"
        />
      </label>

      <LiveReceipt
        draft={intentDraft}
        onResolveAmbiguity={(chip) =>
          setResolvedChips((prev) => ({ ...prev, [chip]: true }))
        }
        onApplyDraft={({ amountStr, tokenSym: nextTok }) => {
          userEditedAmount.current = true;
          setPrefillSource(null);
          setTokenSym(nextTok);
          setAmount(amountStr);
        }}
      />

      {!created && resolved?.address && (
        <p data-testid="create-invite-pending" className="text-xs text-neutral-500">
          The share invite appears the moment the bill lands on-chain, with
          its real address baked in, so the person you invited opens straight to it.
        </p>
      )}
      {invite && (
        <div data-testid="create-invite" className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
          <p className="text-[0.78rem] font-bold uppercase tracking-wider text-neutral-500">Seat invite link</p>
          <p className="mt-1 break-all font-mono text-xs text-neutral-300">{invite}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="create-invite-copy"
              className="min-h-[44px] rounded-lg border border-neutral-600 px-3.5 py-2 text-xs font-medium text-neutral-200 hover:border-neutral-400"
              onClick={() => {
                void navigator.clipboard?.writeText(invite).catch(() => {});
                void fireHaptic('impact');
                setInviteCopied(true);
                setTimeout(() => setInviteCopied(false), 2200);
              }}
            >
              {inviteCopied ? 'Copied invite ✓' : 'Copy invite'}
            </button>
            <button
              type="button"
              data-testid="create-invite-share"
              className="min-h-[44px] rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:border-sky-400"
              onClick={() => {
                void (async () => {
                  try {
                    if (railCap === 'worldapp' && typeof MiniKit.share === 'function') {
                      await MiniKit.share({
                        title: 'TandaBill split invite',
                        text: 'Review and confirm your share on World Chain.',
                        url: invite,
                      });
                      return;
                    }
                    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                      await navigator.share({ title: 'TandaBill split invite', url: invite });
                      return;
                    }
                  } catch {
                    /* fall back to clipboard copy on cancelled share sheet */
                  }
                  void navigator.clipboard?.writeText(invite).catch(() => {});
                  void fireHaptic('impact');
                  setInviteCopied(true);
                  setTimeout(() => setInviteCopied(false), 2200);
                })();
              }}
            >
              Share link
            </button>
          </div>
          {/* Wave U2 anti phishing share hygiene: Copy link + native Share sheet primary
              so split links never trigger third-party messaging anti-phishing locks. */}
          <div className="mt-2 flex flex-wrap gap-1.5" data-testid="create-share-chips">
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(invite)}&text=${encodeURIComponent('Split your bill with me on TandaBill: settled by contract, zero custody.')}`}
              target="_blank"
              rel="noopener noreferrer"
              data-tap-tight
              data-testid="create-share-telegram"
              className="inline-flex h-8 items-center rounded-lg bg-[#3B82F6] px-2.5 text-[11px] font-semibold text-slate-100"
            >
              Telegram
            </a>
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent('Split your bill with me on TandaBill: settled by contract, zero custody.')}&url=${encodeURIComponent(invite)}`}
              target="_blank"
              rel="noopener noreferrer"
              data-tap-tight
              data-testid="create-share-x"
              className="inline-flex h-8 items-center rounded-lg bg-[#93C5FD] px-2.5 text-[11px] font-semibold text-[#0B0D12]"
            >
              X
            </a>
          </div>
        </div>
      )}

      {perSeatUsdc !== null && (circle.length > 0 || (resolved?.address && !isSelfPayee)) && (
        <div
          data-testid="create-escrow-receipt"
          className="rounded-2xl border border-neutral-800 bg-neutral-900/70 p-3 text-xs leading-relaxed text-neutral-300"
        >
          <p data-testid="create-receipt-title" className="font-bold text-neutral-100">
            {circle.length > 0
              ? tokenInfo.symbol === 'USDC'
                ? `Splitting $${perSeatUsdc.toFixed(2)} ${tokenInfo.label} between ${seatsView} people`
                : `Splitting ${amount} ${tokenInfo.label} between ${seatsView} people`
              : tokenInfo.symbol === 'USDC'
                ? `$${perSeatUsdc.toFixed(2)} ${tokenInfo.label} to ${payeeLabel}`
                : `${amount} ${tokenInfo.label} to ${payeeLabel}`}
          </p>
          <p>
            The contract holds the escrow. Payouts unlock only after
            every seat confirms and a {safetyWindow} passes; a settlement that
            never completes refunds back to you {refundAfter}.
            The contract enforces this, not a person.
          </p>
          <p data-testid="create-receipt-share">
            {preview !== null
              ? (tDec === 6
                  ? `The contract settles in whole micro-USDC: ${splitPreviewLine(preview)}.`
                  : `The contract settles in whole ${tokenInfo.label} base units: ${shareLine}.`)
              : 'Connect your wallet: your creator seat locks in when it lands.'}
          </p>
          {preview !== null && chainDenom >= 2 && (() => {
            let remUnits = BigInt(0);
            try {
              remUnits = parseNonNegativeUnits(amount, tDec) % BigInt(chainDenom);
            } catch {
              remUnits = BigInt(0);
            }
            if (remUnits <= BigInt(0)) return null;
            return (
              <p data-testid="create-remainder-note" className="mt-1 text-[11px] text-amber-200">
                Deterministic remainder: {remUnits.toString()} indivisible {tokenInfo.symbol} base unit{remUnits === BigInt(1) ? '' : 's'} assigned transparently to seat 1 so total payout stays exact.
              </p>
            );
          })()}
          <p data-testid="create-receipt-roster" className="mt-1 text-neutral-500">
            {circle.length > 0
              ? `Circle: you, ${circle.map((c) => { const h = c.username ?? handles.get(c.address.toLowerCase()); return h ? `@${h.replace(/^@/, '')}` : `${c.address.slice(0, 6)}…${c.address.slice(-4)}`; }).join(', ')} · ${chainDenom} seats on-chain · you fund the escrow next`
              : `Pays out to ${payeeLabel} · ${chainDenom} seat${chainDenom === 1 ? '' : 's'} on-chain · you fund the escrow next`}
          </p>
        </div>
      )}
      {!ready && !inflight && !created && signedIn && (
        <p data-testid="create-ready-hint" className="text-xs text-neutral-500">
          Add at least one person and an amount to continue.
        </p>
      )}
      {signedIn && myWallet && !created && (
        <WalletRailStatus sessionWallet={myWallet} testId="create-wallet-rail" />
      )}
      {!created && ready && requiresMacroHold && (
        <PositiveFrictionCard
          assessment={frictionAssessment}
          armed={macroArmed}
          onArmChange={(nextArmed) => setArmedMacroKey(nextArmed ? macroKey : null)}
          idempotencyKey={macroKey}
        />
      )}
      {!signedIn && !created && (() => {
        const previewSeats = openTableMode ? openTableSeats : Math.max(2, circle.length + 1);
        const parsedTotal = Number(amount);
        const totalCents =
          amountOk && Number.isFinite(parsedTotal) && parsedTotal > 0
            ? Math.round(parsedTotal * 100)
            : 3000;
        const perSeatCents = Math.floor(totalCents / previewSeats);
        const remCents = totalCents - perSeatCents * previewSeats;
        const fmtCents = (c: number) => `$${(c / 100).toFixed(2)}`;
        const totalLabel =
          tokenInfo.symbol === "USDC"
            ? `${fmtCents(totalCents)} USDC`
            : `${(totalCents / 100).toFixed(2)} ${tokenInfo.symbol}`;
        const perSeatLabel =
          tokenInfo.symbol === "USDC"
            ? fmtCents(perSeatCents)
            : `${(perSeatCents / 100).toFixed(2)} ${tokenInfo.symbol}`;
        return (
          <section
            data-testid="create-preauth-split-preview"
            aria-label="Pre-sign-in participant claim preview"
            className="obsidian-tonal-well space-y-1.5 rounded-xl p-3 text-xs text-slate-200 tabular-nums"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#38BDF8]">
                Participant Claim Preview
              </span>
              <span className="font-mono text-[10px] text-emerald-300">
                $0.00 fee · 72h self-rescue
              </span>
            </div>
            <p className="text-xs leading-snug text-slate-100">
              {totalLabel} across {previewSeats} seats: <strong className="font-semibold text-slate-50">{perSeatLabel}</strong> each
              {remCents > 0 ? ` (+${tokenInfo.symbol === "USDC" ? fmtCents(remCents) : `${(remCents / 100).toFixed(2)} ${tokenInfo.symbol}`} exact remainder on seat 1)` : ""}.
            </p>
            <p className="text-[11px] text-slate-400">
              Draft amount and seats stay intact when you sign in. {amountOk ? "" : "Showing $30.00 example split until you enter an amount."}
            </p>
          </section>
        );
      })()}
      <button
        type="button"
        data-testid="create-submit"
        data-cta={ready && macroArmed && signedIn ? true : undefined}
        disabled={signedIn ? !ready || !macroArmed : inflight}
        onClick={() => {
          if (signedIn) {
            void submit();
          } else if (probeCapability() === 'worldapp') {
            void signInAtIntent("/create");
          } else {
            setAuthModalOpen(true);
          }
        }}
        // #247 DEFECT-5 (owner phone walkthrough 12-03): a disabled CTA must
        // READ disabled: the old disabled:opacity-100 kept the hot pink
        // button visually live. opacity-40 + native disabled attribute now.
        className={`rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-40 ${
          !signedIn
            ? "border border-sky-400/35 bg-surface-2 text-slate-100 hover:border-sky-400/60"
            : ready
              ? "bg-rose-500 hover:bg-rose-600 text-[#0a0b10]"
              : "bg-surface-2 text-slate-500"
        }`}
      >
        {inflight
          ? "Creating…"
          : created
            ? "Bill created ✓ open it"
            : !signedIn
              ? "Sign in to create bill"
              : "Create bill"}
      </button>

      {authModalOpen && (
        <InAppAuthDialog
          open={authModalOpen}
          redirectPath="/create"
          onClose={() => setAuthModalOpen(false)}
          title="Sign in to create your split"
        />
      )}

      {(inflight || stuck) && (
        <TxFlightStrip snapshot={snapshot} captionTestId="create-lifecycle" onRetry={() => retry()} />
      )}
      {stuck && (
        <button
          type="button"
          data-testid="create-retry"
          onClick={() => retry()}
          className="mx-auto min-h-[44px] rounded-lg border border-amber-500/60 px-3.5 py-2 text-xs text-amber-300"
        >
          Retry tracking this bill
        </button>
      )}

      {created && (() => {
        const billParams = new URLSearchParams();
        if (amountOk) billParams.set('amount', amount);
        if (openTableMode) {
          billParams.set('openTable', '1');
          billParams.set('seats', String(openTableSeats));
        }
        const qs = billParams.toString();
        return (
          <a
            href={`/bills/${encodeURIComponent(created)}${qs ? `?${qs}` : ''}`}
            data-testid="create-open-bill"
            className="inline-flex min-h-[44px] items-center justify-center text-center text-sm text-cyan-400"
          >
            Open your bill →
          </a>
        );
      })()}
      {createErrLine !== null && (
        <p role="status" data-testid="create-engine-note" className="text-center text-xs text-amber-400">
          {createErrLine}
        </p>
      )}
    </div>
  );
}

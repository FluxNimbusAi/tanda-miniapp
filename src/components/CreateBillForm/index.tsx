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
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { getAddress, isAddress, type Address } from 'viem';
import { createBillData, sendOps } from '@/components/TxLane';
import { normalizeHandle, resolveHandle } from '@/lib/worldUsernames';
import { useUserOpStatus } from '@/lib/useUserOpStatus';
import { stageCaption } from '@/lib/userOpStatus';
import { billInvitePath, buildBillInviteUrl } from '@/lib/inviteLink';
import { PORTAL_APP_ID } from '@/lib/portalAnchors';
import { deadEndLine } from '@/lib/deadEnds';

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
type Resolved = { kind: 'address' | 'username'; address: string; username?: string } | null;
type ResolveErr = 'invalid' | 'notfound' | 'network' | null;

// rank-8 UX law: a dead service must never masquerade as a bad handle.
const RESOLVE_ERR_COPY: Record<Exclude<ResolveErr, null>, string> = {
  invalid: 'Enter a World @username or a valid 0x address.',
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
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [walletUnreachable, setWalletUnreachable] = useState(false);
  // S29B-4 (t_64696f38): the failure line is per-reason (cancel / chain /
  // limit / unreachable), never the old single generic collapse.
  const [deadEnd, setDeadEnd] = useState<string | null>(null);

  // ONE golden lifecycle for the create op: pending -> mined -> indexed, and
  // the indexed snapshot CARRIES the bill address (by-userop / chain rung).
  const lifecycle = useUserOpStatus();
  const { snapshot, track, retry, reset } = lifecycle;
  const inflight = !snapshot.terminal && (snapshot.stage === 'pending' || snapshot.stage === 'mined');
  const created =
    snapshot.stage === 'indexed' && snapshot.billAddress && isAddress(snapshot.billAddress)
      ? (snapshot.billAddress as Address)
      : null;
  const stuck = snapshot.stage === 'failed' && snapshot.terminal;

  // t_fb046b3a (Wave-2): a resolved handle is a LIVE CHIP — tap-to-select.
  // Pure selection UI: clicking the chip arms/disarms it; submit() reads the
  // active state, never the other way around. Multi-seat add (up to 5) is
  // blocked until per-seat settlement ships on-chain (t_fb046b3a comment);
  // this patch lands the falsifiable chip half of the contract.
  const [chipActive, setChipActive] = useState(false);
  useEffect(() => { setChipActive(false); }, [payee]);

  // M4 TRUE MULTI-SEAT CIRCLES (t_fb046b3a Part 2, owner directive 2026-12-02):
  // the resolved chip is now ADDABLE to a roster of up to 5 seats. Contract
  // truth (FastTandaBillV2 initialize(token, creator, initialSeats[])): the
  // signer is the creator, seats[] is the circle — so this array IS the wire.
  const [circle, setCircle] = useState<NonNullable<Resolved>[]>([]);
  const MAX_SEATS = 5;
  const alreadyIn = (r: NonNullable<Resolved>) => circle.some((c) => c.address.toLowerCase() === r.address.toLowerCase());
  function addToCircle() {
    if (!resolved?.address || circle.length >= MAX_SEATS) return;
    if (alreadyIn(resolved)) { setPayee(''); setChipActive(false); return; }
    // You are already seated as the creator — adding your own wallet twice would
    // revert on-chain (FastTandaBillV2 DuplicateSeat L155). Same no-op + clear law.
    if (myWallet && resolved.address.toLowerCase() === myWallet.toLowerCase()) { setPayee(''); setChipActive(false); return; }
    setCircle((cs) => [...cs, resolved]);
    setPayee(''); // cleared for the next friend; input never lies about state
  }
  function removeFromCircle(i: number) {
    setCircle((cs) => cs.filter((_, k) => k !== i));
  }
  // On-chain roster = EXACTLY this array: circle bills seat the creator + every friend;
  // a single-payee bill seats the payee alone. No phantom seats, ever (spec §3).
  const seatAddrs: Address[] = circle.length
    ? myWallet ? [myWallet as Address, ...circle.map((c) => c.address as Address)] : []
    : resolved?.address ? [resolved.address as Address] : [];
  // DISPLAY count: the circle always conceptually includes the creator, even before a
  // session wallet lands (dev/preview states). Wire math stays seatAddrs — never this.
  const seatsView = circle.length ? 1 + circle.length : resolved?.address ? 1 : 0;

  const resolveGen = useRef(0);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    // Generation guard (live prod repro 2026-11-29): every exit below must be
    // terminal, and any in-flight fetch from an EARLIER keystroke must not be
    // able to apply state after a newer input arrived — a stale 'Resolving…'
    // with no terminal branch was pinned forever on invalid strings typed
    // after a valid 1-char prefix started a lookup.
    const gen = ++resolveGen.current;
    if (!payee) { setResolved(null); setResolveErr(null); setResolving(false); return; }
    if (ADDR_RE.test(payee)) { setResolved({ kind: 'address', address: getAddress(payee) }); setResolveErr(null); setResolving(false); return; }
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

  const amountOk = /^\d+(\.\d{1,6})?$/.test(amount) && Number(amount) > 0;
  const rosterOk = circle.length > 0 || !!resolved?.address;
  const ready = rosterOk && seatAddrs.length > 0 && amountOk && !inflight;

  // VIRAL SPRINT-1 (owner ruling 2026-12-01): live Split Evenly calculator —
  // Total ÷ People = Per-seat USDC. Pure display math on the raw string input,
  // never mutates state, only shows when both sides are valid (>0).
  // Legacy name: perSeatUsdc holds the bill TOTAL (what you front). Per-seat share is
  // derived — payouts are total ÷ seats (L299-306), never a multiplied total.
  const perSeatUsdc = amountOk ? Number(amount) : null;
  // Circle-only state: the payee input was cleared on add — the label must read the
  // LAST added member's truth from `resolved` while it survives, never lie when null.
  const payeeLabel = resolved?.username ? `@${resolved.username}` : resolved?.address ? `${resolved.address.slice(0, 6)}…` : 'your payee';
  const viewShare = perSeatUsdc !== null && seatsView > 0 ? perSeatUsdc / seatsView : null;

  // rank-14/D6: the invite exists ONLY for a deployed bill — the universal
  // World App link, real bill address baked in, /bills/[id] landing route,
  // deal context riding the path query (KAIZEN-1 wire contract).
  const invite = useMemo(() => {
    if (!created) return null;
    try {
      return buildBillInviteUrl(created, PORTAL_APP_ID, {
        route: 'bills',
        amount: amountOk ? amount : undefined,
        redirect: billInvitePath(created, { route: 'bills' }),
      });
    } catch {
      return null;
    }
  }, [created, amount, amountOk]);


  async function submit() {
    if (!ready) return; // circle-only submits ride seatAddrs, never the cleared payee input
    setWalletUnreachable(false);
    reset();
    const seats = seatAddrs;
    const tx = createBillData(seats[0], seats);
    const r = await sendOps([tx]);
    if (r.ok && r.hash) lifecycle.track(r.hash); // S29B-3 census: create sign rides the golden lifecycle
    if (r.ok && r.hash) { track(r.hash); return; }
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
    <div className="flex flex-col gap-4" data-testid="create-form">
      <p data-testid="create-explainer" className="text-sm text-neutral-400">
        A bill holds money safely in the contract — not in a person — until
        everyone confirms the deal was kept. You can cancel early for a full
        refund.
      </p>
      <label className="flex flex-col gap-1 text-sm text-neutral-300">
        Counterparty — World username or wallet
        <input
          data-testid="create-payee"
          inputMode="text"
          value={payee}
          onChange={(e) => setPayee(e.target.value.trim())}
          placeholder="@username or 0x…"
          className="rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-3 font-mono text-sm text-neutral-100"
        />
        {payee && resolving && <span data-testid="create-payee-resolving" className="text-xs text-neutral-500">Resolving {payee.replace(/^@/, '')}…</span>}
        {payee && resolved?.address && !resolving && (
          <>
          <button
            type="button"
            data-testid="create-payee-chip"
            aria-pressed={chipActive}
            title="Tap to select this seat"
            onClick={() => setChipActive((a) => !a)}
            className={`self-start rounded-lg border px-2 py-1 text-xs ${
              chipActive
                ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                : 'border-neutral-700 bg-neutral-900 text-emerald-400 hover:border-emerald-500'
            }`}
          >
            {resolved.kind === 'username' ? `@${resolved.username} → ${resolved.address.slice(0, 8)}…${resolved.address.slice(-4)}` : 'Wallet address ✓'}
          </button>
          {resolved?.address && circle.length < MAX_SEATS && !alreadyIn(resolved) && (
            <button type="button" data-testid="create-circle-add" onClick={addToCircle}
              className="min-h-[44px] rounded-full border border-sky-500/60 px-4 text-sm font-semibold text-sky-300">
              + Add {resolved.username ? `@${resolved.username}` : 'wallet'} to the circle
            </button>
          )}
          {circle.length > 0 && (
            <div data-testid="create-circle-roster" className="flex flex-wrap gap-2" role="list" aria-label="Split circle">
              {circle.map((c, i) => (
                <button key={c.address} type="button" role="listitem" data-testid={`create-seat-${i}`}
                  onClick={() => removeFromCircle(i)} aria-label={`Remove ${c.username ?? c.address}`}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-sky-500/15 px-4 text-sm font-semibold text-sky-200">
                  @{c.username ?? `${c.address.slice(0, 6)}…`}<span aria-hidden className="text-neutral-400">×</span>
                </button>
              ))}
            </div>
          )}
          </>
        )}
        {payee && !resolved?.address && !resolving && resolveErr && (
          <span data-testid="create-payee-error" className="text-xs text-red-400">{RESOLVE_ERR_COPY[resolveErr]}</span>
        )}
      </label>

      <label className="flex flex-col gap-1 text-sm text-neutral-300">
        Amount (USDC)
        <div data-testid="create-quick-chips" className="flex flex-wrap gap-2">
          {[10, 25, 50, 100].map((q) => (
            <button
              key={q}
              type="button"
              data-testid={`create-quick-${q}`}
              className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:border-rose-500"
              onClick={() => setAmount(String(q))}
            >
              ${q}
            </button>
          ))}
        </div>
        <input
          data-testid="create-amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.trim())}
          placeholder="25.00"
          className="resize-none rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-3 text-sm text-neutral-100"
        />
        <span data-testid="create-amount-note" className="text-xs text-neutral-500">
          USDC on World Chain Sepolia — up to 6 decimals. The bill is created
          empty; you fund this amount in the next step.
        </span>
        {amount && !amountOk && <span data-testid="create-amount-error" className="text-xs text-red-400">Numbers only, up to 6 decimals, greater than zero.</span>}
        {perSeatUsdc !== null && (
            <p data-testid="create-escrow-preview" className="rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-300">
              <span data-testid="create-total-line">Total: ${perSeatUsdc.toFixed(2)} USDC</span>
              {circle.length > 0 && viewShare !== null ? ` — you front it; each of ${seatsView} seats is paid ${viewShare.toFixed(2)} USDC when everyone confirms.` : ' — held by the contract until everyone confirms.'}
            </p>
          )}
      </label>

      <label className="flex flex-col gap-1 text-sm text-neutral-300">
        What is this for?
        <textarea
          data-testid="create-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={280}
          placeholder="Trip split, invoice #4021, shared lease…"
          className="rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-3 text-sm text-neutral-100"
        />
      </label>

      {!created && resolved?.address && (
        <p data-testid="create-invite-pending" className="text-xs text-neutral-500">
          The share invite appears the moment the bill lands on-chain — with
          its real address baked in, so your counterparty opens straight to it.
        </p>
      )}
      {invite && (
        <div data-testid="create-invite" className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
          <p className="text-[0.78rem] font-bold uppercase tracking-wider text-neutral-500">Seat invite link</p>
          <p className="mt-1 break-all font-mono text-xs text-neutral-300">{invite}</p>
          <button
            type="button"
            data-testid="create-invite-copy"
            className="mt-2 rounded-lg border border-neutral-600 px-3 py-1.5 text-xs text-neutral-200"
            onClick={() => void navigator.clipboard?.writeText(invite)}
          >
            Copy invite
          </button>
        </div>
      )}

      {perSeatUsdc !== null && (resolved?.address || circle.length > 0) && (
        <div
          data-testid="create-escrow-receipt"
          className="rounded-2xl border border-neutral-800 bg-neutral-900/70 p-3 text-xs leading-relaxed text-neutral-300"
        >
          <p data-testid="create-receipt-title" className="font-bold text-neutral-100">
            {circle.length > 0
              ? `Splitting $${perSeatUsdc.toFixed(2)} USDC between ${seatsView} people`
              : `$${perSeatUsdc.toFixed(2)} USDC to ${payeeLabel}`}
          </p>
          <p>
            The TandaBill contract holds the escrow — payouts unlock only after
            every seat confirms the settlement. If confirmation never completes,
            the escrow stays refundable. The contract enforces this, not a person.
          </p>
          <p data-testid="create-receipt-share">
            Each seat receives: ${viewShare!.toFixed(2)}{' '}
            USDC from the escrow you front — on-chain rounding leaves at most a millionth of a
            dollar between seats, favoring the earliest joined.
          </p>
          <p data-testid="create-receipt-roster" className="mt-1 text-neutral-500">
            {circle.length > 0
              ? `Circle: you, ${circle.map((c) => `@${c.username ?? `${c.address.slice(0, 6)}…`}`).join(', ')} · ${seatsView} seats on-chain · you front the escrow`
              : `Pays out to ${payeeLabel} · 1 seat on-chain · you front the escrow`}
          </p>
        </div>
      )}
      {!ready && !inflight && !created && (
        <p data-testid="create-ready-hint" className="text-xs text-neutral-500">
          Add a valid counterparty and an amount above — the button wakes up when the bill is ready.
        </p>
      )}
      <button
        type="button"
        data-testid="create-submit"
        data-cta
        disabled={!ready}
        onClick={() => void submit()}
        className="rounded-xl bg-rose-500 hover:bg-rose-600 px-4 py-3 text-sm font-bold text-[#0a0b10] disabled:bg-surface-2 disabled:text-slate-500 disabled:opacity-100"
      >
        {inflight ? 'Escrowing…' : created ? 'Bill created — open it' : 'Create bill & escrow'}
      </button>
      {!inflight && !created && !stuck && !walletUnreachable && (
        <p data-testid="create-connect-hint" className="text-center text-xs text-neutral-500">
          Connect your World App wallet, then add a payee and amount to
          enable escrowing.
        </p>
      )}

      {(inflight || stuck) && (
        <p role="status" data-testid="create-lifecycle" className="text-center text-xs text-neutral-400">
          {stageCaption(snapshot)}
        </p>
      )}
      {stuck && (
        <button
          type="button"
          data-testid="create-retry"
          onClick={() => retry()}
          className="mx-auto rounded-lg border border-amber-500/60 px-3 py-1.5 text-xs text-amber-300"
        >
          Retry tracking this bill
        </button>
      )}

      {created && (
        <a href={`/bills/${encodeURIComponent(created)}`} data-testid="create-open-bill" className="text-center text-sm text-cyan-400">
          Open bill {created.slice(0, 8)}… →
        </a>
      )}
      {(deadEnd !== null || walletUnreachable) && (
        <p role="status" data-testid="create-engine-note" className="text-center text-xs text-amber-400">
          {deadEnd ??
            'We could not reach your wallet — open TandaBill inside the World App, or connect a wallet, then tap again. Your invite link still works.'}
        </p>
      )}
    </div>
  );
}

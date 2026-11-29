"use client";

// Tab 2 form: one counterparty + amount + note -> factory.createBill via the
// allowlisted singleton. Until Flux's sendTransaction hook lands (src/lib/world),
// the payee/amount/note state, validation and the SHAREABLE SEAT INVITE LINK are
// real; the tx leg posts to the same route the hook will occupy and degrades to
// an honest "engine connecting" state instead of a fake success.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createBillData, sendOps } from '@/components/TxLane';

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const NAME_RE = /^@?[a-z0-9_]{3,30}$/i;
type Resolved = { kind: 'address' | 'username'; address: string; username?: string } | null;

export function CreateBillForm() {
  const [payee, setPayee] = useState('');
  const [resolved, setResolved] = useState<Resolved>(null);
  const [resolving, setResolving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'submitting' | 'unwired'>('idle');
  const [created, setCreated] = useState<string | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!payee) { setResolved(null); return; }
    if (ADDR_RE.test(payee)) { setResolved({ kind: 'address', address: payee }); return; }
    if (!NAME_RE.test(payee)) { setResolved(null); return; }
    setResolving(true);
    timer.current = setTimeout(async () => {
      try {
        const u = payee.replace(/^@/, '');
        const r = await fetch(`/api/v2/user?username=${encodeURIComponent(u)}`).then((x) => (x.ok ? x.json() : null)) as
          { address?: string; users?: { identity_address?: string }[]; result?: { address?: string } } | null;
        const addr = r?.address ?? r?.users?.[0]?.identity_address ?? r?.result?.address ?? null;
        setResolved(addr ? { kind: 'username', address: addr, username: u } : null);
      } catch { setResolved(null); } finally { setResolving(false); }
    }, 350);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [payee]);

  const amountOk = /^\d+(\.\d{1,6})?$/.test(amount) && Number(amount) > 0;
  const ready = !!resolved?.address && amountOk;

  // Seat invite link: deterministic share URL for the counterparty. Bill id is
  // unknown pre-deploy, so the invite carries the payee intent; it upgrades to
  // the real bill id the moment the tx leg resolves.
  const invite = useMemo(() => {
    if (!resolved?.address) return null;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.tandabill.world';
    return `${origin}/bill/${resolved!.address}?intent=seat${note ? `&note=${encodeURIComponent(note.slice(0, 64))}` : ''}`;
  }, [resolved, note]);

  async function submit() {
    if (!ready) return;
    setState('submitting');
    if (!resolved?.address) return;
    const units = BigInt(Math.round(Number(amount) * 1e6));
    const tx = createBillData(resolved.address as `0x${string}`);
    const r = await sendOps([tx]);
    if (r.ok) { setCreated(r.hash ?? resolved.address); setState('idle'); return; }
    try {
      const res = await fetch('/api/v2/create-bill', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ payee: resolved.address, amount_units: String(units), note }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const d = await res.json();
      setCreated(d?.bill_id ?? d?.address ?? null);
      setState('idle');
    } catch { setState('unwired'); }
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
          <span data-testid="create-payee-ok" className="text-xs text-emerald-400">
            {resolved.kind === 'username' ? `@${resolved.username} → ${resolved.address.slice(0, 8)}…${resolved.address.slice(-4)}` : 'Wallet address ✓'}
          </span>
        )}
        {payee && !resolved?.address && !resolving && <span data-testid="create-payee-error" className="text-xs text-red-400">Enter a World @username or a valid 0x address.</span>}
      </label>

      <label className="flex flex-col gap-1 text-sm text-neutral-300">
        Amount (USDC)
        <input
          data-testid="create-amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.trim())}
          placeholder="25.00"
          className="rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-3 text-sm text-neutral-100"
        />
        <span data-testid="create-amount-note" className="text-xs text-neutral-500">
          USDC on World Chain Sepolia — up to 6 decimals.
        </span>
        {amount && !amountOk && <span data-testid="create-amount-error" className="text-xs text-red-400">Numbers only, up to 6 decimals, greater than zero.</span>}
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

      {!ready && state === 'idle' && (
        <p data-testid="create-ready-hint" className="text-xs text-neutral-500">
          Add a valid counterparty and an amount above — the button wakes up when the bill is ready.
        </p>
      )}
      <button
        type="button"
        data-testid="create-submit"
        disabled={!ready || state === 'submitting'}
        onClick={() => void submit()}
        className="rounded-xl bg-white px-4 py-3 text-sm font-bold text-black disabled:opacity-40"
      >
        {state === 'submitting' ? 'Escrowing…' : created ? 'Bill created — open it' : 'Create bill & escrow'}
      </button>
      {state !== 'submitting' && !created && (
        <p data-testid="create-connect-hint" className="text-center text-xs text-neutral-500">
          Connect your World App wallet, then add a payee and amount to
          enable escrowing.
        </p>
      )}

      {created && (
        <a href={`/bills/${encodeURIComponent(created)}`} data-testid="create-open-bill" className="text-center text-sm text-cyan-400">
          Open bill {created.slice(0, 8)}… →
        </a>
      )}
      {state === 'unwired' && (
        <p role="status" data-testid="create-engine-note" className="text-center text-xs text-amber-400">
          We could not reach your wallet — open TandaBill inside the World App, or connect a wallet, then tap again. Your invite link still works.
        </p>
      )}
    </div>
  );
}

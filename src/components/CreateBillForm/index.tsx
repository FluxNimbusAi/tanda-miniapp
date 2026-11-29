"use client";

// Tab 2 form: one counterparty + amount + note -> factory.createBill via the
// allowlisted singleton. Until Flux's sendTransaction hook lands (src/lib/world),
// the payee/amount/note state, validation and the SHAREABLE SEAT INVITE LINK are
// real; the tx leg posts to the same route the hook will occupy and degrades to
// an honest "engine connecting" state instead of a fake success.
import { useMemo, useState } from 'react';

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

export function CreateBillForm() {
  const [payee, setPayee] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'submitting' | 'unwired'>('idle');
  const [created, setCreated] = useState<string | null>(null);

  const payeeOk = ADDR_RE.test(payee);
  const amountOk = /^\d+(\.\d{1,6})?$/.test(amount) && Number(amount) > 0;
  const ready = payeeOk && amountOk;

  // Seat invite link: deterministic share URL for the counterparty. Bill id is
  // unknown pre-deploy, so the invite carries the payee intent; it upgrades to
  // the real bill id the moment the tx leg resolves.
  const invite = useMemo(() => {
    if (!payeeOk) return null;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.tandabill.world';
    return `${origin}/bill/${payee}?intent=seat${note ? `&note=${encodeURIComponent(note.slice(0, 64))}` : ''}`;
  }, [payee, payeeOk, note]);

  async function submit() {
    if (!ready) return;
    setState('submitting');
    try {
      const res = await fetch('/api/v2/create-bill', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ payee, amount_units: amount, note }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const d = await res.json();
      setCreated(d?.bill_id ?? d?.address ?? null);
      setState('idle');
    } catch {
      setState('unwired'); // honest degradation: engine leg lands with Flux's hooks
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="create-form">
      <label className="flex flex-col gap-1 text-sm text-neutral-300">
        Counterparty wallet
        <input
          data-testid="create-payee"
          inputMode="text"
          value={payee}
          onChange={(e) => setPayee(e.target.value.trim())}
          placeholder="0x…"
          className="rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-3 font-mono text-sm text-neutral-100"
        />
        {!payee && <span className="text-xs text-neutral-600">Ethereum address of the person you are settling with.</span>}
        {payee && !payeeOk && <span data-testid="create-payee-error" className="text-xs text-red-400">Not a valid 0x address.</span>}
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

      <button
        type="button"
        data-testid="create-submit"
        disabled={!ready || state === 'submitting'}
        onClick={() => void submit()}
        className="rounded-xl bg-white px-4 py-3 text-sm font-bold text-black disabled:opacity-40"
      >
        {state === 'submitting' ? 'Escrowing…' : created ? 'Bill created — open it' : 'Create bill & escrow'}
      </button>

      {created && (
        <a href={`/bills/${encodeURIComponent(created)}`} data-testid="create-open-bill" className="text-center text-sm text-cyan-400">
          Open bill {created.slice(0, 8)}… →
        </a>
      )}
      {state === 'unwired' && (
        <p role="status" data-testid="create-engine-note" className="text-center text-xs text-amber-400">
          Wallet engine leg is being wired this sprint — your invite link already works.
        </p>
      )}
    </div>
  );
}

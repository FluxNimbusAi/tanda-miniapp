"use client";

// Tab 3 body: one bill, every settlement action. Status comes from
// /api/bill-status (chain/indexer read). Actions are pinned testids that the
// Flux-owned callBill hooks mount onto — every leg targets the SINGLE factory
// address (source verdict: per-bill clones are called via factory.callBill,
// never directly, so World App never sees an un-allowlisted address).
import Link from "next/link";
import { useEffect, useState } from 'react';
import { callBillData, inner, uintArg, fundEscrowBatch, sendOps } from '@/components/TxLane';
type Address = `0x${string}`;
import { SettlementTimeline } from '@/components/SettlementTimeline';

type Status = { state?: string; steps?: unknown; amount_units?: string | null; missing?: boolean } | null;

const ACTIONS: Array<{ id: string; label: string; hint: string }> = [
  { id: 'verify', label: 'Verify with World ID', hint: 'Prove you\'re one real human for your seat.' },
  { id: 'expense', label: 'Log expense', hint: 'Attach the receipt to the bill.' },
  { id: 'fund', label: 'Fund escrow', hint: 'Money is held by the contract — not the other person — before work starts.' },
  { id: 'confirm', label: 'Confirm settlement', hint: 'Say the deal was kept, from your side.' },
  { id: 'execute', label: 'Execute', hint: 'Once everyone confirms, the money is released.' },
  { id: 'claim', label: 'Claim payout', hint: 'Your money comes to you; we track it until it lands.' },
];

export function BillScreen({ billId }: { billId: string }) {
  const [status, setStatus] = useState<Status>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [txState, setTxState] = useState<string | null>(null);

  async function run(action: string) {
    setPending(action);
    setTxState(null);
    if (action === 'verify') { setTxState('IDKit verify leg lands next increment'); setPending(null); return; }
    const sig: Record<string, string> = { expense: 'addExpense(string)', fund: 'fundEscrow(uint256)', confirm: 'confirmSettlement()', execute: 'executeSettlement()', claim: 'claimPayout()' };
    if (action === 'fund') {
      const r = await sendOps(fundEscrowBatch(billId as Address, BigInt(0)));
      setTxState(r.ok ? `fund sent ${String(r.hash ?? '').slice(0, 10)}…` : 'fund batch pending');
    } else if (sig[action]) {
      const tx = callBillData(billId as Address, inner(sig[action], action === 'expense' ? uintArg(0) : ''));
      const r = await sendOps([tx]);
      setTxState(r.ok ? `${action} sent ${String(r.hash ?? '').slice(0, 10)}…` : `${action} leg pending`);
    }
    setPending(null);
  }

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/bill-status?bill=${encodeURIComponent(billId)}`)
      .then((r) => (r.ok ? r.json() : { missing: true }))
      .then((d) => { if (!cancelled) setStatus(d?.state || d?.steps ? d : { missing: true }); })
      .catch(() => { if (!cancelled) setStatus({ missing: true }); });
    return () => { cancelled = true; };
  }, [billId]);

  return (
    <div className="flex flex-col gap-4" data-testid="bill-screen">
      <section className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4" data-testid="bill-header">
        <p className="break-all font-mono text-xs text-neutral-500">{billId}</p>
        <p data-testid="bill-state" className="mt-1 text-sm font-semibold text-neutral-100">
          {status?.state ?? (status ? 'Not on-chain yet' : 'Checking the chain…')}
        </p>
        {status?.missing && (
          <div data-testid="bill-missing-note" className="mt-2 flex flex-col gap-2 rounded-xl border border-amber-700/50 bg-amber-950/30 p-3">
            <p className="text-xs text-amber-300">
              We couldn&apos;t find this bill on-chain. The link may point to a
              different network, or the bill was never created.
            </p>
            <Link href="/bills" className="text-xs text-cyan-400">← Back to your bills</Link>
          </div>
        )}
        {status?.amount_units != null && (
          <p className="mt-0.5 text-xs text-neutral-400">{(Number(status.amount_units) / 1e6).toFixed(2)} USDC escrowed</p>
        )}
      </section>

      <SettlementTimeline bill={billId} />

      <section className={`flex flex-col gap-2 ${status?.missing ? 'pointer-events-none opacity-40' : ''}`} data-testid="bill-actions" aria-label="Settlement actions" aria-hidden={!!status?.missing}>
        {ACTIONS.map((a) => (
          <button
            key={a.id}
            type="button"
            data-testid={`action-${a.id}`}
            disabled={pending !== null || !!status?.missing}
            onClick={() => void run(a.id)}
            className="flex items-center justify-between rounded-2xl border border-neutral-800 bg-neutral-900 px-4 py-3 text-left active:opacity-70 disabled:opacity-50"
          >
            <span className="text-sm font-medium text-neutral-100">{a.label}</span>
            <span className="text-xs text-neutral-500">{pending === a.id ? 'wired this sprint →' : a.hint}</span>
          </button>
        ))}
      </section>

      {txState && (
        <p role="status" data-testid="bill-tx-state" className="rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-center text-xs text-neutral-300">
          {txState}
        </p>
      )}
      <p data-testid="bill-safety-line" className="text-center text-[0.7rem] text-neutral-600">
        Every action sends to the allowlisted TandaBill factory — never to a raw contract address.
      </p>
    </div>
  );
}

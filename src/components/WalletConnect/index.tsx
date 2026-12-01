"use client";

// ENGINE-81a (t_7399f9ce): wallet-connect panel — connect, wrong-network
// guard, read-only address/balance. NO signing legs (Flux ruling: write path
// first proves on testnet; golden pins the no-sign posture). viem publicClient
// reads come straight from World Chain Test 4801 — the Direct-Truth posture
// of chainBill.ts applied to the connected account.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPublicClient, http } from "viem";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import {
  collectProviders,
  ensureTargetChain,
  formatEth,
  isWrongNetwork,
  shortAddress,
  TARGET_CHAIN,
  type AnnouncedProvider,
} from "@/lib/wallet";

type Phase = "idle" | "connecting" | "connected" | "error";

const client = createPublicClient({ transport: http(TARGET_CHAIN.rpcUrl) });

export function WalletConnect() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [providers, setProviders] = useState<AnnouncedProvider[]>([]);
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [balance, setBalance] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bills, setBills] = useState<{ bill_id: string; status: string }[] | null>(null);
  const active = useRef<Eip1193ProviderShim | null>(null);

  // ENGINE-81a bill-state leg: wallet-keyed read via the EXISTING
  // /api/bills-for path (indexer + house degradation: empty list, never an
  // error state). The panel itself stays read-only — zero chain writes.
  const loadBills = useCallback(async (addr: string) => {
    try {
      const res = await fetch(`/api/bills-for?address=${encodeURIComponent(addr)}`);
      const body = (await res.json()) as { bills?: { bill_id: string; status: string }[] };
      setBills(Array.isArray(body.bills) ? body.bills : []);
    } catch {
      setBills([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void collectProviders(window).then((list) => {
      if (!cancelled) setProviders(list);
    });
    return () => { cancelled = true; };
  }, []);

  const onProvider = useCallback(async (chosen: AnnouncedProvider) => {
    setPhase("connecting");
    setError(null);
    try {
      active.current = chosen.provider as Eip1193ProviderShim;
      const accounts = (await chosen.provider.request({ method: "eth_requestAccounts" })) as string[];
      if (!accounts.length) throw new Error("no accounts returned");
      setAddress(accounts[0]);
      const chain = await ensureTargetChain(chosen.provider);
      setChainId(chain);
      const wei = await client.getBalance({ address: accounts[0] as `0x${string}` });
      setBalance(formatEth(wei));
      setPhase("connected");
      void loadBills(accounts[0]);
      const shim = active.current;
      shim?.on?.("accountsChanged", (a: unknown) => {
        const next = (a as string[])[0] ?? null;
        setAddress(next);
        if (next) void loadBills(next);
        else setBills(null);
      });
      shim?.on?.("chainChanged", (c: unknown) => setChainId(parseInt(c as string, 16)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("error");
    }
    // loadBills is stable ([]-deps); listed for exhaustive-deps honesty.
  }, [loadBills]);

  const switchBack = useCallback(async () => {
    const p = active.current;
    if (!p) return;
    try {
      setChainId(await ensureTargetChain(p));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const disconnect = useCallback(() => {
    active.current = null;
    setAddress(null);
    setChainId(null);
    setBalance(null);
    setBills(null);
    setPhase("idle");
  }, []);

  const wrong = isWrongNetwork(chainId);

  if (phase === "idle" || phase === "error") {
    return (
      <section data-testid="wallet-connect" className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-neutral-200">Connect wallet</span>
          <span data-testid="wallet-chain-chip" className="rounded-full border border-neutral-700 px-2 py-0.5 text-xs text-neutral-400">
            {TARGET_CHAIN.shortName}
          </span>
        </div>
        <p className="mt-1 text-xs text-neutral-500">
          Preview only — signing happens inside World App.
        </p>
        {error && <p data-testid="wallet-error" role="alert" className="mt-2 text-xs text-red-400">{error}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {providers.length === 0 && (
            <button type="button" disabled data-testid="wallet-connect-none" className="rounded-xl border border-neutral-700 px-3 py-2 text-sm text-neutral-500">
              No wallet detected
            </button>
          )}
          {providers.map((p) => (
            <button
              key={`${p.rdns}|${p.uuid}`}
              type="button"
              data-testid={`wallet-provider-${p.rdns.replace(/[^a-z0-9]/gi, "-")}`}
              onClick={() => void onProvider(p)}
              className="rounded-xl border border-neutral-600 bg-neutral-800 px-3 py-2 text-sm text-neutral-100 active:opacity-70"
            >
              {p.name}
            </button>
          ))}
        </div>
        {/* C-13 (t_5bad92b7): the "Preview only" copy above was dead text —
            outside WA this launch link is the real fallback (universal form;
            app-store degradation when WA is not installed). */}
        <OpenInWorldApp
          path="/home"
          testId="wallet-open-in-wa"
          className="mt-3 inline-flex min-h-[44px] items-center rounded-xl border border-neutral-600 bg-neutral-800 px-3 py-2 text-sm text-neutral-100 active:opacity-70"
        />
      </section>
    );
  }

  if (phase === "connecting") {
    return (
      <section data-testid="wallet-connect" role="status" aria-live="polite" className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4 text-sm text-neutral-300">
        Connecting… approve the request in your wallet.
      </section>
    );
  }

  return (
    <section data-testid="wallet-connect" className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
      <div className="flex items-center justify-between">
        <span data-testid="wallet-address" className="font-mono text-sm text-neutral-100">{address ? shortAddress(address) : "—"}</span>
        <button type="button" data-testid="wallet-disconnect" onClick={disconnect} className="text-xs text-neutral-500 underline underline-offset-2">
          Disconnect
        </button>
      </div>
      <p data-testid="wallet-balance" className="mt-1 text-sm text-neutral-300">{balance ?? "reading balance…"}</p>
      {wrong && (
        <div data-testid="wallet-network-guard" role="alert" className="mt-3 rounded-xl border border-amber-600/60 bg-amber-950/40 p-3">
          <p className="text-xs text-amber-300">
            Wallet is on chain {chainId} — TandaBill runs on {TARGET_CHAIN.name} ({TARGET_CHAIN.id}).
          </p>
          <button type="button" data-testid="wallet-switch" onClick={() => void switchBack()} className="mt-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black">
            Switch to {TARGET_CHAIN.shortName}
          </button>
        </div>
      )}
      {!wrong && (
        <div className="mt-2">
          <p data-testid="wallet-chain-ok" className="text-xs text-emerald-400">On {TARGET_CHAIN.name} ✓</p>
          <div data-testid="wallet-bills" className="mt-2 flex flex-col gap-1">
            {bills === null ? (
              <p className="text-xs text-neutral-500">Reading bill trail…</p>
            ) : bills.length === 0 ? (
              <p data-testid="wallet-bills-empty" className="text-xs text-neutral-500">No indexed trail from this wallet yet.</p>
            ) : (
              bills.map((b) => (
                <p key={b.bill_id} data-testid={`wallet-bill-${b.bill_id}`} className="text-xs text-neutral-300">
                  <span className="font-mono">{shortAddress(b.bill_id as `0x${string}`)}</span>
                  <span data-testid={`wallet-bill-status-${b.bill_id}`} className="ml-2 rounded-full border border-neutral-700 px-2 py-0.5 text-[10px] text-neutral-400">{b.status}</span>
                </p>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** event-subset of EIP-1193 wallets (MetaMask/EIP-6963 both implement on()). */
interface Eip1193ProviderShim {
  request: (args: { method: string; params?: readonly unknown[] | object }) => Promise<unknown>;
  on?: (event: string, handler: (payload: unknown) => void) => void;
}

export default WalletConnect;

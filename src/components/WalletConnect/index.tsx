"use client";

// ENGINE-81a (t_7399f9ce): wallet-connect panel — connect, wrong-network
// guard, read-only address/balance. NO signing legs (Flux ruling: write path
// first proves on the pre-launch chain; golden pins the no-sign posture). viem
// publicClient reads come straight from the profile RPC (CHAIN.rpcUrl) — Direct-Truth posture
// of chainBill.ts applied to the connected account.
import { MiniKit } from "@worldcoin/minikit-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPublicClient, http } from "viem";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import { walletAuth } from "@/auth/wallet";
import {
  collectProviders,
  ensureTargetChain,
  formatEth,
  isWrongNetwork,
  shortAddress,
  TARGET_CHAIN, walletErrorCopy,
  type AnnouncedProvider,
} from "@/lib/wallet";

type Phase = "idle" | "connecting" | "connected" | "error";

// WAVE V1-B (slice 3-1): browser reads shielded behind the same-origin
// read-only proxy; server keeps the direct lane RPC.
const client = createPublicClient({
  transport:
    typeof window !== "undefined"
      ? http("/api/chain-read")
      : http(TARGET_CHAIN.rpcUrl),
});

export function WalletConnect(props: { connected?: boolean }) {
  const [phase, setPhase] = useState<Phase>("idle");
  // BATON-D: session-connected users never see the Connect affordance (phone sight).
  const effectivePhase: Phase = phase === "idle" && props.connected ? "connected" : phase;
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
      try { // M5: balance is decorative — a failed read must never lose a good connect
        const wei = await client.getBalance({ address: accounts[0] as `0x${string}` });
        setBalance(formatEth(wei));
      } catch (err) { console.warn("[wallet] balance read failed", err); setBalance(null); }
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
      setError(walletErrorCopy(err));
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
      setError(walletErrorCopy(err));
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

  // BATON-4 gap 4 (Flux): environment gate. Inside World App the panel is
  // World Wallet ONLY — MiniKit.walletAuth() is the single action leg (no
  // EIP-6963 provider hunting inside the app shell). Outside World App the
  // primary CTA is neon-pink "Open in World App" via the proven worldapp://
  // deeplink, and EIP-6963 browser wallets render underneath as a secondary
  // preview. Gate evaluated once per mount; SSR-safe (typeof check).
  if (effectivePhase === "idle" || effectivePhase === "error") {
    const inWorldApp = typeof window !== "undefined" && ((window as { WorldApp?: unknown }).WorldApp != null || (() => { try { return MiniKit.isInstalled(); } catch { return false; } })());
    return (
      <section data-testid="wallet-connect" className="overflow-hidden rounded-2xl border border-card-edge bg-neutral-900 p-4">
        {/* P2A-DEVICE-2 (owner phone catch 12-15): at 360-390px the header row
            mashed the "Connect wallet" label into the chain chip — allow the
            row to wrap and truncate the label instead of overlapping. */}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 overflow-hidden">
          <span className="min-w-0 truncate text-sm font-medium text-neutral-200">Connect wallet</span>
          <span data-testid="wallet-chain-chip" className="shrink-0 whitespace-nowrap rounded-full border border-neutral-700 px-2 py-0.5 text-xs text-neutral-400">
            {TARGET_CHAIN.shortName}
          </span>
          {error ? <span data-testid="wallet-error" className="max-w-full break-words text-xs text-amber-400">{error}</span> : null}
        </div>
        {inWorldApp ? (
          <button
            type="button"
            data-cta
            data-testid="wallet-minikit-cta"
            className="mt-3 w-full rounded-xl border border-neutral-700 bg-neutral-800 px-4 py-2 text-sm font-medium text-neutral-100"
            onClick={() => {
              void (async () => {
                try {
                  await walletAuth();
                  setPhase("connected");
                } catch {
                  setPhase("error");
                }
              })();
            }}
          >
            Connect World Wallet
          </button>
        ) : (
          <>
            <OpenInWorldApp path="/home" testId="wallet-open-in-wa" className="mt-3 w-full rounded-xl px-4 py-2 text-sm font-semibold min-h-[44px]" />
            <div className="mt-3 border-t border-neutral-800 pt-3" data-testid="eip6963-preview">
              <span className="text-xs text-neutral-400">Browser wallets (secondary)</span>
              {providers.length > 0 ? (
                <ul className="mt-2 grid gap-1">
                  {providers.map((prov) => (
                    <li key={prov.rdns}>
                      <button type="button" data-testid={`wallet-provider-${prov.rdns.replace(/\./g, "-")}`} className="text-sm text-[#56CCF2]" onClick={() => void onProvider(prov)}>
                        {prov.name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-neutral-500" data-testid="wallet-connect-none">This browser has not connected a wallet yet. Open TandaBill inside World App, or use a desktop browser with a wallet extension.</p>
              )}
            </div>
          </>
        )}
      </section>
    );
  }


  if (phase === "connecting") {
    return (
      <section data-testid="wallet-connect" role="status" aria-live="polite" className="rounded-2xl border border-card-edge bg-neutral-900 p-4 text-sm text-neutral-300">
        Connecting… approve the request in your wallet.
      </section>
    );
  }

  // P2A-DEVICE-2 (owner phone catch 12-15): a session-connected user with no
  // live wallet read must NOT get the ghost card — the old render painted an
  // empty dark bar with a "—" address and a "reading balance…" line that
  // never fills (no local connect happened; the session lives server-side).
  // BATON-D law extended: session users see no placeholder bar at all; the
  // panel reappears only once it has REAL wallet truth to show.
  if (effectivePhase === "connected" && !address) return null;

  return (
    <section data-testid="wallet-connect" className="overflow-hidden rounded-2xl border border-card-edge bg-neutral-900 p-4">
      <div className="flex min-w-0 items-center justify-between overflow-hidden">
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

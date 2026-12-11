"use client";

import { useEffect, useState } from "react";
import { MiniKit } from "@worldcoin/minikit-js";
import { CHAIN } from "@/config/chainProfile";
import { probeCapability, type AuthCapability } from "@/lib/capability";
import {
  listBrowserWallets,
  readPreferredRdns,
  readPreferredWalletName,
  rememberPreferredRdns,
  resolveBrowserProvider,
} from "@/lib/preferredWallet";
import {
  ensureTargetChain,
  shortAddress,
  type AnnouncedProvider,
  type Eip1193Provider,
} from "@/lib/wallet";

type SubscribableProvider = Eip1193Provider & {
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
  off?: (event: string, listener: (...args: unknown[]) => void) => void;
};

function parseChainIdHex(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = trimmed.startsWith("0x") || trimmed.startsWith("0X")
      ? parseInt(trimmed, 16)
      : parseInt(trimmed, 10);
    return Number.isFinite(parsed) && !Number.isNaN(parsed) ? parsed : null;
  }
  return null;
}

function normalizeAccountList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (a): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a),
  );
}

export function WalletRailStatus({
  sessionWallet,
  testId = "wallet-rail-status",
}: {
  sessionWallet?: string | null;
  testId?: string;
}) {
  const [railCap, setRailCap] = useState<AuthCapability | null>(null);
  const [wallets, setWallets] = useState<AnnouncedProvider[]>([]);
  const [activeWallet, setActiveWallet] = useState<AnnouncedProvider | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [liveChainId, setLiveChainId] = useState<number | null>(null);
  const [liveAccounts, setLiveAccounts] = useState<string[]>([]);
  const [switchingChain, setSwitchingChain] = useState(false);

  useEffect(() => {
    let cap = probeCapability();
    if (cap !== "worldapp") {
      try {
        if (typeof MiniKit?.isInstalled === "function" && MiniKit.isInstalled()) {
          cap = "worldapp";
        }
      } catch {
        /* ignore hostile SDK probe */
      }
    }
    if (cap !== "worldapp" && readPreferredRdns() !== null) {
      cap = "eip1193";
    }
    setRailCap(cap);
    setWalletName(readPreferredWalletName());
  }, []);

  useEffect(() => {
    if (railCap === null || railCap === "worldapp" || !sessionWallet) return;
    let cancelled = false;
    void (async () => {
      const [list, chosen] = await Promise.all([
        listBrowserWallets(),
        resolveBrowserProvider(undefined, sessionWallet),
      ]);
      if (cancelled) return;
      if (list.length > 0) {
        setRailCap("eip1193");
      }
      setWallets(list);
      setActiveWallet(chosen);
      if (chosen?.name) {
        setWalletName(
          chosen.name === "Browser Wallet"
            ? readPreferredWalletName() ?? chosen.name
            : chosen.name,
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [railCap, sessionWallet]);

  useEffect(() => {
    if (railCap !== "eip1193" || !activeWallet?.provider) return;
    let cancelled = false;
    const prov = activeWallet.provider as SubscribableProvider;

    const readState = async () => {
      try {
        const [chainRes, acctRes] = await Promise.allSettled([
          prov.request({ method: "eth_chainId" }),
          prov.request({ method: "eth_accounts" }),
        ]);
        if (cancelled) return;
        if (chainRes.status === "fulfilled") {
          setLiveChainId(parseChainIdHex(chainRes.value));
        }
        if (acctRes.status === "fulfilled") {
          setLiveAccounts(normalizeAccountList(acctRes.value));
        }
      } catch {
        /* fail-soft: passive rail probe never disrupts form */
      }
    };

    void readState();

    const onChainChanged = (hex: unknown) => {
      if (cancelled) return;
      const next = parseChainIdHex(hex);
      if (next !== null) setLiveChainId(next);
    };
    const onAccountsChanged = (accts: unknown) => {
      if (cancelled) return;
      setLiveAccounts(normalizeAccountList(accts));
    };

    if (typeof prov.on === "function") {
      prov.on("chainChanged", onChainChanged);
      prov.on("accountsChanged", onAccountsChanged);
    }

    return () => {
      cancelled = true;
      if (typeof prov.removeListener === "function") {
        prov.removeListener("chainChanged", onChainChanged);
        prov.removeListener("accountsChanged", onAccountsChanged);
      } else if (typeof prov.off === "function") {
        prov.off("chainChanged", onChainChanged);
        prov.off("accountsChanged", onAccountsChanged);
      }
    };
  }, [railCap, activeWallet]);

  if (!sessionWallet) return null;

  if (railCap === "worldapp") {
    return (
      <div data-testid={testId} className="flex flex-col items-center gap-1.5 text-xs">
        <p className="text-center font-mono text-[0.7rem] text-neutral-400">
          {`World App wallet · ${shortAddress(sessionWallet)} · ${CHAIN.chipName}`}
        </p>
      </div>
    );
  }

  if (railCap !== "eip1193") {
    return (
      <div data-testid={testId} className="flex flex-col items-center gap-1.5 text-xs">
        <p className="text-center font-mono text-[0.7rem] text-neutral-400">
          {`Connected · ${shortAddress(sessionWallet)} · ${CHAIN.chipName}`}
        </p>
      </div>
    );
  }

  const walletLabel = walletName ?? activeWallet?.name ?? "Browser wallet";
  const showWrongChain =
    liveChainId !== null && !Number.isNaN(liveChainId) && liveChainId !== CHAIN.chainId;
  const hasDrift =
    liveAccounts.length > 0 &&
    !liveAccounts.some((a) => a.toLowerCase() === sessionWallet.toLowerCase());

  const handlePickerChange = (rdns: string) => {
    const picked = wallets.find((w) => w.rdns === rdns);
    if (!picked) return;
    rememberPreferredRdns(picked.rdns, picked.name);
    setActiveWallet(picked);
    setWalletName(picked.name);
  };

  const handleSwitchChain = async () => {
    if (!activeWallet?.provider || switchingChain) return;
    setSwitchingChain(true);
    try {
      const switched = await ensureTargetChain(activeWallet.provider);
      setLiveChainId(switched);
    } catch {
      /* user cancelled or wallet rejected network switch */
    } finally {
      setSwitchingChain(false);
    }
  };

  return (
    <div data-testid={testId} className="flex flex-col items-center gap-1.5 text-xs">
      <p className="text-center font-mono text-[0.7rem] text-neutral-400">
        {`${walletLabel} · ${shortAddress(sessionWallet)} · ${CHAIN.chipName}${liveChainId === CHAIN.chainId ? " ✓" : ""}`}
      </p>
      {(wallets.length > 1 || showWrongChain) && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {wallets.length > 1 && (
            <select
              data-testid="wallet-rail-picker"
              aria-label="Select browser wallet"
              value={activeWallet?.rdns ?? ""}
              onChange={(e) => handlePickerChange(e.target.value)}
              className="rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-1 text-[0.7rem] text-neutral-200"
            >
              {wallets.map((w) => (
                <option key={`${w.rdns}:${w.uuid}`} value={w.rdns}>
                  {w.name}
                </option>
              ))}
            </select>
          )}
          {showWrongChain && (
            <button
              type="button"
              data-tap-tight
              data-testid="wallet-rail-switch-chain"
              disabled={switchingChain}
              onClick={() => void handleSwitchChain()}
              className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[0.7rem] font-semibold text-amber-200 hover:border-amber-400 disabled:opacity-50"
            >
              {switchingChain ? "Switching…" : `Switch to ${CHAIN.chipName}`}
            </button>
          )}
        </div>
      )}
      {hasDrift && (
        <p
          role="status"
          data-testid="wallet-rail-account-drift"
          className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-2.5 py-1 text-center text-[0.7rem] text-amber-200"
        >
          {`Active wallet ${shortAddress(liveAccounts[0])} differs from signed-in ${shortAddress(sessionWallet)} — switch account in ${walletLabel} before signing.`}
        </p>
      )}
    </div>
  );
}

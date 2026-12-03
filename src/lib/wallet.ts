// ENGINE-81a (t_7399f9ce): minimal Web3 connect layer, zero new deps.
// Raw viem + EIP-6963 provider registry — the same primitives wagmi wraps —
// chosen so package-lock stays byte-identical (CI npm ci gate). Read-only
// posture: this module NEVER signs or sends transactions (pinned by golden).
import { type Address, formatUnits } from "viem";

/** Minimal EIP-1193 surface we touch; keeps jsdom tests dependency-free. */
export interface Eip1193Provider {
  request: (args: { method: string; params?: readonly unknown[] | object }) => Promise<unknown>;
}

export interface AnnouncedProvider {
  rdns: string;
  uuid: string;
  name: string;
  provider: Eip1193Provider;
}

/**
 * W3 LAUNCH-PREP (owner directive 12-03, supersedes the 12-02 hard-pin literal):
 * the wallet UX target derives from the SINGLE-SOURCE chain profile
 * (src/config/chainProfile.ts). Flipping NEXT_PUBLIC_TANDA_CHAIN_ID=480 makes
 * chip, switch wire (0x1e0), add-chain payload, explorer, and every calm
 * classifier sentence mainnet-clean with zero source edits. The 12-02 law
 * stands against public-Ethereum Sepolia: that URL and that chain id may
 * appear nowhere in src (walletConnect.golden BAN test unchanged).
 */
import { CHAIN } from "@/config/chainProfile";

// #247 BUNDLE-CLEAN: the profile IS the env lane — `CHAIN.isMainnet ? 480 :
// 4801` referenced the rehearsal id literal directly and shipped "4801" in
// every env=480 chunk. CHAIN.chainId is byte-equal on both lanes and carries
// no dead-lane literal (garbage lanes already throw at the old isMainnet read).
const UX_CHAIN_ID = CHAIN.chainId;

export const TARGET_CHAIN = {
  id: UX_CHAIN_ID,
  hex: "0x" + UX_CHAIN_ID.toString(16),
  name: CHAIN.displayName,
  shortName: CHAIN.chipName,
  rpcUrl: CHAIN.rpcUrl,
  explorer: CHAIN.explorerBase,
  currency: { name: "Ether", symbol: "ETH", decimals: 18 },
} as const;

/** Portal-leg chain tracks the profile: single-chain app. */
export const PORTAL_CHAIN_ID = UX_CHAIN_ID;

/** EIP-6963 wire shapes (kept local — no external types package needed). */
interface Eip6963ProviderDetail { info: { rdns: string; uuid: string; name: string, icon?: string }; provider: Eip1193Provider }
interface Eip6963AnnounceEvent extends Event { type: "eip6963:announceProvider"; detail: Eip6963ProviderDetail }

/**
 * Collect announced providers + re-request announcements, and merge the
 * legacy window.ethereum injected path (World App's in-app browser injects
 * EIP-1193 without 6963 support). Deduped by rdns|uuid so MetaMask dual
 * announce (extension + EIP-1193 shim) can't render twice.
 */
export function collectProviders(win: Window & { ethereum?: Eip1193Provider }): Promise<AnnouncedProvider[]> {
  return new Promise((resolve) => {
    const found = new Map<string, AnnouncedProvider>();
    const add = (d: Eip6963ProviderDetail) => {
      const key = `${d.info.rdns}|${d.info.uuid}`;
      if (!found.has(key)) {
        found.set(key, { rdns: d.info.rdns, uuid: d.info.uuid, name: d.info.name, provider: d.provider });
      }
    };
    const settle = () => {
      // Legacy fallback only if nothing announced itself as that wallet kind.
      const legacy = win.ethereum;
      if (legacy && ![...found.keys()].some((k) => k.startsWith("io.metamask"))) {
        const key = "legacy.window.ethereum";
        if (!found.has(key)) found.set(key, { rdns: "legacy.window.ethereum", uuid: key, name: "Browser Wallet", provider: legacy });
      } else if (legacy && !found.size) {
        found.set("legacy.window.ethereum", { rdns: "legacy.window.ethereum", uuid: "legacy.window.ethereum", name: "Browser Wallet", provider: legacy });
      }
      resolve([...found.values()]);
    };
    win.addEventListener("eip6963:announceProvider", ((e: Eip6963AnnounceEvent) => { add(e.detail); }) as EventListener);
    win.dispatchEvent(new Event("eip6963:requestProvider"));
    // Extensions announce synchronously; one macrotask is the spec's grace window.
    setTimeout(settle, 0);
  });
}

export function isWrongNetwork(chainId: number | null): boolean {
  return chainId !== null && chainId !== TARGET_CHAIN.id;
}

/** 0x… hex for wallet_* RPC params (number → lowercase hex). */
export function toHexChainId(chainId: number): string {
  return "0x" + chainId.toString(16);
}

/**
 * Switch to TARGET_CHAIN, adding it first when the wallet answers 4902
 * (chain unknown). Returns the chainId the wallet reports afterwards.
 */
export async function ensureTargetChain(provider: Eip1193Provider): Promise<number> {
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: TARGET_CHAIN.hex }] });
  } catch (err) {
    const code = (err as { code?: number; data?: { code?: number } })?.code ?? (err as { data?: { code?: number } })?.data?.code;
    if (code === 4902) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: TARGET_CHAIN.hex,
          chainName: TARGET_CHAIN.name,
          nativeCurrency: TARGET_CHAIN.currency,
          rpcUrls: [TARGET_CHAIN.rpcUrl],
          blockExplorerUrls: [TARGET_CHAIN.explorer],
        }],
      });
    } else if (code !== 4001) {
      // 4001 = user rejected the SWITCH: not fatal — stay connected, the
      // wrong-network guard surfaces and offers a retry. Anything else throws.
      throw err;
    }
  }
  const reported = (await provider.request({ method: "eth_chainId" })) as string;
  return parseInt(reported, 16);
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** Wei (hex or bigint) → human ETH string, floored at 6 decimals.
 *  String math (no BigInt ** literals — tsconfig target ES2017). A naive
 *  slice(N) on the formatted string chops significant digits of sub-1
 *  values ("0.0000000112" -> "0.00000011"); split at the dot first. */
export function formatEth(wei: bigint | string): string {
  const v = typeof wei === "string" ? BigInt(wei) : wei;
  const [whole, frac = ""] = formatUnits(v, 18).split(".");
  return `${whole}.${frac.slice(0, 6).padEnd(6, "0")} ETH`;
}

export type { Address };

/**
 * M5 containment law (owner directive 2026-12-02): raw viem/HTTP payloads must
 * NEVER reach the glass. One calm, stranger-safe line per failure family; the
 * raw message stays in the console for engineers only.
 */
export function walletErrorCopy(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (/4001|user rejected|rejected|denied|cancel/i.test(msg))
    return "You dismissed the wallet prompt — nothing happened. Tap the wallet again when ready.";
  if (/4902|unknown chain|unsupported chain/i.test(msg))
    return `Your wallet is missing ${TARGET_CHAIN.name} — approve the prompt to add it.`;
  if (/fetch|network|timeout|HttpError|could not resolve/i.test(msg))
    return "We couldn\u2019t reach the chain just now — your funds are untouched. Try again in a moment.";
  return "Something went wrong talking to your wallet — nothing was signed or sent. Try again.";
}

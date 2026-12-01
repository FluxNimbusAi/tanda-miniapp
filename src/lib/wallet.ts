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

/** Target chain is ENV-DRIVEN per Flux ruling 2026-11-28 (lane-1 canon):
 *  user-facing wallet UX targets Ethereum Sepolia; World Chain Test 4801
 *  remains the portal-leg chain only. Vercel exposes plain TARGET_CHAIN at
 *  build time (bridged via next.config env); NEXT_PUBLIC_TARGET_CHAIN works
 *  without config. Shorthand normalization: literal "1115" resolves to the
 *  canonical Sepolia id 11155111 (no chain 1115 exists). */
const SEPOLIA_ID = 11155111;
const rawChain = Number(process.env.NEXT_PUBLIC_TARGET_CHAIN ?? process.env.TARGET_CHAIN ?? SEPOLIA_ID);
const targetId = rawChain === 1115 ? SEPOLIA_ID : Number.isInteger(rawChain) && rawChain > 0 ? rawChain : SEPOLIA_ID;

interface ChainMeta { name: string; shortName: string; rpcUrl: string; explorer: string }
const CHAIN_META: Record<number, ChainMeta> = {
  [SEPOLIA_ID]: { name: "Sepolia", shortName: "Sepolia", rpcUrl: "https://rpc.sepolia.org", explorer: "https://sepolia.etherscan.io" },
  4801: { name: "World Chain Test", shortName: "World Test", rpcUrl: "https://worldchain-sepolia.g.alchemy.com/public", explorer: "https://worldchain-sepolia.explorer.alchemy.com" },
};
const meta: ChainMeta = CHAIN_META[targetId] ?? { name: `Chain ${targetId}`, shortName: `${targetId}`, rpcUrl: "https://rpc.sepolia.org", explorer: "https://sepolia.etherscan.io" };

/** Portal-leg chain constant (documentation only; never the UX target). */
export const PORTAL_CHAIN_ID = 4801;

export const TARGET_CHAIN = {
  id: targetId,
  hex: "0x" + targetId.toString(16),
  ...meta,
  currency: { name: "Ether", symbol: "ETH", decimals: 18 },
} as const;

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

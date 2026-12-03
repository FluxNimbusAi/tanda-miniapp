// PHASE 2A (GURU_MASTER_DIRECTIVE_20261203 §3.3/§3.5) — TandaRouter static
// entrypoint config + the frozen USDC/$WLD pair. The router lands on World
// Chain Mainnet (480) via the post-merge deploy (PR #263 follow-up); the
// deploy flips NEXT_PUBLIC_TANDA_ROUTER_480 and this lane wakes up. Until an
// address is stamped the lane reads DARK and every write keeps riding the
// merged factory lane — zero behavior change on 4801 (zero-dead-button law).
//
// Guru catch #2 (§3.2): a 0x0000… stub is NEVER a router address. Only a
// real non-zero checksummed address arms the lane; anything else stays null.
import { getAddress, isAddress, type Address } from 'viem';

import { DEPLOY_STATE } from './deployState';

/** Canonical Permit2 — same deployment on 480 and 4801, byte-verified
 *  9,152 B (docs.world.org × PR #263 pin). Read-only re-export: the SSOT
 *  stays config/deployState (issue #100 consolidation law). */
export const PERMIT2: Address = DEPLOY_STATE.permit2;

/** SC1: the router rejects any Permit2 slot armed further than 300 s out.
 *  Client-side mirror — a bundle we build NEVER exceeds this ttl. */
export const MAX_TTL = 300;

/** Default arm window for a deposit bundle (s). Comfortably inside SC1 while
 *  absorbing client-clock vs block.timestamp skew on 2 s blocks. */
export const DEFAULT_DEPOSIT_TTL = 120;

export type TokenSymbol = 'USDC' | 'WLD';

export type TokenInfo = {
  symbol: TokenSymbol;
  /** Display label — '$WLD' per §3.5 copy law, 'USDC' plain. */
  label: string;
  address: Address;
  /** bill.decimals is the formatting truth; this is the frozen pin. */
  decimals: number;
};

// Canonical World Chain MAINNET (480) pair (§3.3, immutable constants baked
// into factory + router — no registry). Cross-verified docs.world.org
// reference × Circle's address table, EIP-55 checksummed.
export const USDC_480: TokenInfo = {
  symbol: 'USDC',
  label: 'USDC',
  address: getAddress('0x79A02482A880bCE3F13e09Da970dC34db4CD24d1'),
  decimals: 6,
};
export const WLD_480: TokenInfo = {
  symbol: 'WLD',
  label: '$WLD',
  address: getAddress('0x2cFc85d8E48F8EAB294be644d9E25C3030863003'),
  decimals: 18,
};
// Sepolia 4801 rehearsal lane: the frozen DEPLOY_STATE USDC twin. NO WLD pin
// exists there (allowlist inventory = eth_getCode, never docs) — the picker
// must not offer a token that cannot move on the active chain.
export const USDC_4801: TokenInfo = {
  symbol: 'USDC',
  label: 'USDC',
  address: DEPLOY_STATE.usdc,
  decimals: 6,
};

export function tokensForChain(chainId: number): readonly TokenInfo[] {
  if (chainId === 4801) return [USDC_4801];
  return [USDC_480, WLD_480]; // 480 (and any future mainnet twin) = frozen pair
}

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

const rawRouter = (
  process.env.NEXT_PUBLIC_TANDA_ROUTER_480 ??
  process.env.NEXT_PUBLIC_TANDA_ROUTER ??
  ''
).trim();

/** TandaRouter deployment, or null while the deploy stamp is pending.
 *  Zero address is rejected outright (§3.2 anti-placeholder law). */
export const TANDA_ROUTER: Address | null =
  ADDR_RE.test(rawRouter) && !/^0x0+$/i.test(rawRouter)
    ? getAddress(rawRouter)
    : null;

/** True when the Phase 2A router write lane is live. */
export const isRouterLane = (): boolean => TANDA_ROUTER !== null;

const DECIMALS_BY_TOKEN: Record<string, number> = Object.fromEntries(
  [USDC_480, WLD_480, USDC_4801].map((t) => [t.address.toLowerCase(), t.decimals]),
);
const SYMBOL_BY_TOKEN: Record<string, TokenSymbol> = Object.fromEntries(
  [USDC_480, WLD_480, USDC_4801].map((t) => [t.address.toLowerCase(), t.symbol]),
);

/** Frozen-pin decimals for a known token address; null when unknown
 *  (caller fails closed to its own default — never guesses 18). */
export function tokenDecimals(token?: string | null): number | null {
  if (!token || !ADDR_RE.test(token)) return null;
  return DECIMALS_BY_TOKEN[token.toLowerCase()] ?? null;
}

/** Display symbol for a known token address; 'USDC' is the app's historical
 *  single-token default and stays the honest fallback for legacy rows. */
export function tokenLabel(token?: string | null): string {
  if (!token || !ADDR_RE.test(token)) return 'USDC';
  const sym = SYMBOL_BY_TOKEN[token.toLowerCase()];
  if (sym === 'WLD') return '$WLD';
  return 'USDC';
}

/** Address sanity used at every bundle-build boundary (isAddress + non-zero). */
export function usableAddress(v?: string | null): v is Address {
  return !!v && isAddress(v) && !/^0x0+$/i.test(v);
}

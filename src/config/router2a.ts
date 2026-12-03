// PHASE 2A (GURU_MASTER_DIRECTIVE_20261203 §3.3/§3.5) — TandaRouter static
// entrypoint config + the frozen USDC/$WLD pair. #241 DEPLOY STAMP
// (2026-12-03): the router is LIVE on World Chain Mainnet (480),
// eth_getCode-verified on the public RPC. Mainnet-profile builds arm the
// lane from DEPLOY_STATE_480.router with ZERO env; NEXT_PUBLIC_TANDA_ROUTER_480
// stays the Vercel-side override. Rehearsal builds read DARK and every write
// keeps riding the merged factory lane (zero-dead-button law).
//
// Guru catch #2 (§3.2): a 0x0000… stub is NEVER a router address. Only a
// real non-zero checksummed address arms the lane; anything else stays null.
import { getAddress, isAddress, type Address } from 'viem';

import { CHAIN, CHAIN_SUPPORTED } from './chainProfile';
import { DEPLOY_STATE, DEPLOY_STATE_480 } from './deployState';

/** Canonical Permit2 — the same singleton deployment on every supported
 *  chain, byte-verified 9,152 B (docs.world.org × PR #263 pin). Read-only
 *  re-export: the SSOT stays config/deployState (issue #100 law). */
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
  address: getAddress(DEPLOY_STATE_480.usdc),
  decimals: 6,
};
export const WLD_480: TokenInfo = {
  symbol: 'WLD',
  label: '$WLD',
  address: getAddress(DEPLOY_STATE_480.wld),
  decimals: 18,
};
// Rehearsal-chain lane (DEPLOY_STATE.chainId): the frozen rehearsal USDC
// twin. NO WLD pin exists there (allowlist inventory = eth_getCode, never
// docs) — the picker must not offer a token that cannot move on the chain.
export const USDC_REHEARSAL: TokenInfo = {
  symbol: 'USDC',
  label: 'USDC',
  address: DEPLOY_STATE.usdc,
  decimals: 6,
};

export function tokensForChain(chainId: number): readonly TokenInfo[] {
  // #247 DEFECT-3 (owner phone catch 12-03): $WLD is selectable IMMEDIATELY on
  // mainnet-480 builds — the mainnet check runs FIRST and never depends on
  // DEPLOY_STATE (which is env-resolved and equals the 480 stamp on mainnet
  // builds); the rehearsal branch below can only ever answer the rehearsal id.
  if (chainId === DEPLOY_STATE_480.chainId || CHAIN.isMainnet) return [USDC_480, WLD_480];
  if (chainId === DEPLOY_STATE.chainId) return [USDC_REHEARSAL];
  return [USDC_480, WLD_480]; // mainnet profile (480) = frozen pair
}

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

const MAINNET_LANE = CHAIN_SUPPORTED && CHAIN.isMainnet;

// #241: env override wins; a mainnet-profile build with NO env resolves the
// LIVE stamped router from the deployState SSOT; every other build (default
// rehearsal, garbage chain id) stays dark exactly as pre-stamp.
const rawRouter = (
  process.env.NEXT_PUBLIC_TANDA_ROUTER_480 ??
  process.env.NEXT_PUBLIC_TANDA_ROUTER ??
  (MAINNET_LANE ? DEPLOY_STATE_480.router : '')
).trim();

/** TandaRouter deployment: the live #241 stamp (or its env override) on
 *  mainnet builds, null while the rehearsal lane stays dark. Zero address is
 *  rejected outright (§3.2 anti-placeholder law). */
export const TANDA_ROUTER: Address | null =
  ADDR_RE.test(rawRouter) && !/^0x0+$/i.test(rawRouter)
    ? getAddress(rawRouter)
    : null;

/** True when the Phase 2A router write lane is live. */
export const isRouterLane = (): boolean => TANDA_ROUTER !== null;

const DECIMALS_BY_TOKEN: Record<string, number> = Object.fromEntries(
  [USDC_480, WLD_480, USDC_REHEARSAL].map((t) => [t.address.toLowerCase(), t.decimals]),
);
const SYMBOL_BY_TOKEN: Record<string, TokenSymbol> = Object.fromEntries(
  [USDC_480, WLD_480, USDC_REHEARSAL].map((t) => [t.address.toLowerCase(), t.symbol]),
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

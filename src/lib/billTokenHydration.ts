import {
  createPublicClient,
  fallback,
  getAddress,
  http,
  isAddress,
  type Address,
} from 'viem';

import { CHAIN } from '@/config/chainProfile';
import { DEPLOY_STATE, DEPLOY_STATE_480 } from '@/config/deployState';
import { tokensForChain } from '@/config/router2a';
import {
  DEFAULT_DECIMALS,
  billDecimals,
  billTokenLabel,
  type DecimalsSource,
} from '@/lib/tokenFormat';

const TOKEN_VIEW_ABI = [
  {
    type: 'function',
    name: 'token',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
] as const;

const WORLD_CHAIN_FALLBACK_RPCS = [
  'https://worldchain.drpc.org',
  'https://worldchain-mainnet.gateway.tenderly.co',
] as const;

export type TokenHint = 'USDC' | 'WLD' | null;

export type TokenPresentation = {
  sym: string;
  dec: number;
  tokenAddr: Address;
  isHydratingToken: boolean;
};

export function normalizeTokenHint(raw?: string | null): TokenHint {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'WLD') return 'WLD';
  if (upper === 'USDC') return 'USDC';
  return null;
}

function addressForHint(hint: TokenHint): Address {
  if (hint === 'WLD') return getAddress(DEPLOY_STATE_480.wld);
  return (
    tokensForChain(CHAIN.chainId).find((t) => t.symbol === 'USDC')?.address ??
    DEPLOY_STATE.usdc
  ) as Address;
}

/**
 * Resolve bill token label/decimals without falsely branding unhydrated
 * WLD clones as "USDC bill receipt" before /api/bill-status or on-chain
 * token() resolves. Preserves `{sym} bill receipt` contract (M3-9 golden)
 * and backwards-compatible "USDC" default once legacy status loads without token.
 */
export function resolveBillTokenPresentation(params: {
  status: DecimalsSource;
  hydratedToken?: Address | null;
  savedTokenSym?: string | null;
  urlTokenHint?: string | null;
}): TokenPresentation {
  const { status, hydratedToken, savedTokenSym, urlTokenHint } = params;

  const statusToken =
    status?.token && isAddress(status.token) ? getAddress(status.token) : null;
  const directToken =
    hydratedToken && isAddress(hydratedToken) ? getAddress(hydratedToken) : null;

  if (statusToken || directToken) {
    const resolvedAddr = (statusToken ?? directToken) as Address;
    const source: DecimalsSource = {
      token: resolvedAddr,
      decimals: status?.decimals ?? undefined,
    };
    return {
      sym: billTokenLabel(source),
      dec: billDecimals(source),
      tokenAddr: resolvedAddr,
      isHydratingToken: false,
    };
  }

  const hint =
    normalizeTokenHint(urlTokenHint) ?? normalizeTokenHint(savedTokenSym);
  if (hint) {
    const hintedAddr = addressForHint(hint);
    const source: DecimalsSource = {
      token: hintedAddr,
      decimals: status?.decimals ?? (hint === 'WLD' ? 18 : 6),
    };
    return {
      sym: hint,
      dec: billDecimals(source),
      tokenAddr: hintedAddr,
      isHydratingToken: status === null,
    };
  }

  const fallbackUsdcAddr = addressForHint('USDC');

  // Status already loaded (including legacy mocks/bills without token field):
  // keep historical USDC default cleanly (coalescing null decimals -> undefined
  // so Number(null) === 0 never overrides the 6-decimal USDC default).
  if (status != null) {
    const normalizedSource: DecimalsSource = {
      token: status.token ?? undefined,
      decimals: status.decimals ?? undefined,
    };
    return {
      sym: billTokenLabel(normalizedSource),
      dec: billDecimals(normalizedSource),
      tokenAddr: fallbackUsdcAddr,
      isHydratingToken: false,
    };
  }

  // Before either chain token() or /api/bill-status resolves: neutral "Escrow"
  // so WLD bills never flash "USDC bill receipt".
  return {
    sym: 'Escrow',
    dec: DEFAULT_DECIMALS,
    tokenAddr: fallbackUsdcAddr,
    isHydratingToken: true,
  };
}

export async function hydrateBillTokenAddress(
  billId: string,
  opts?: {
    client?: {
      readContract: (args: {
        address: Address;
        abi: typeof TOKEN_VIEW_ABI;
        functionName: 'token';
      }) => Promise<unknown>;
    };
    rpcUrls?: readonly string[];
  },
): Promise<Address | null> {
  if (!isAddress(billId) || /^0x0+$/i.test(billId)) return null;
  const billAddr = getAddress(billId);
  try {
    const client =
      opts?.client ??
      (() => {
        // WAVE V1-B (slice 3-1): browser reads shielded behind the same-origin
        // read-only proxy; server keeps the direct RPC set with fallbacks.
        if (typeof window !== "undefined") {
          return createPublicClient({
            transport: http("/api/chain-read", { timeout: 2500, retryCount: 0 }),
          });
        }
        const urls =
          opts?.rpcUrls ??
          (CHAIN.isMainnet
            ? [CHAIN.rpcUrl, ...WORLD_CHAIN_FALLBACK_RPCS]
            : [CHAIN.rpcUrl]);
        const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
        const transports = uniqueUrls.map((u) =>
          http(u, { timeout: 2500, retryCount: 0 }),
        );
        return createPublicClient({
          transport:
            transports.length > 1
              ? fallback(transports, { rank: false, retryCount: 0 })
              : transports[0],
        });
      })();

    const raw = await client.readContract({
      address: billAddr,
      abi: TOKEN_VIEW_ABI,
      functionName: 'token',
    });
    if (typeof raw === 'string' && isAddress(raw) && !/^0x0+$/i.test(raw)) {
      return getAddress(raw);
    }
    return null;
  } catch {
    return null;
  }
}

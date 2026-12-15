import {
  createPublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  fallback,
  getAddress,
  http,
  isAddress,
  type Abi,
  type Address,
  type Hex,
} from 'viem';

import { CHAIN } from '@/config/chainProfile';
import { DEPLOY_STATE_480 } from '@/config/deployState';
import { ensureTargetChain, type Eip1193Provider } from '@/lib/wallet';
import { resolveBrowserProvider } from '@/lib/preferredWallet';
import type { WriteOp } from '@/lib/world/hooks';

export const WORLD_CHAIN_ID = 480 as const;

export const MULTICALL3_ADDRESS_480: Address =
  '0xcA11bde05977b3631167028862bE2a173976CA11';

export const RE7_USDC_VAULT_480: Address =
  '0xb1E80387EbE53Ff75a89736097D34dC8D9E9045B';

export const RE7_WLD_VAULT_480: Address =
  '0x348831b46876d3dF2Db98BdEc5E3B4083329Ab9f';

export const MERKL_DISTRIBUTOR_480: Address =
  '0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae';

export const USDC_480: Address = getAddress(DEPLOY_STATE_480.usdc);
export const WLD_480: Address = getAddress(DEPLOY_STATE_480.wld);

export const MERKL_USER_REWARDS_API = 'https://api.merkl.xyz/v4/users';

const WORLD_CHAIN_480_FALLBACK_RPCS = [
  'https://worldchain.drpc.org',
  'https://worldchain-mainnet.gateway.tenderly.co',
] as const;

export type SaveAssetSymbol = 'USDC' | 'WLD';

export type PinnedSaveVault = {
  readonly id: Address;
  readonly name: string;
  readonly symbol: SaveAssetSymbol;
  readonly asset: Address;
  readonly decimals: number;
};

export const PINNED_SAVE_VAULTS_480: Record<SaveAssetSymbol, PinnedSaveVault> = {
  USDC: {
    id: getAddress(RE7_USDC_VAULT_480),
    name: 'Re7 USDC (Morpho World Chain)',
    symbol: 'USDC',
    asset: USDC_480,
    decimals: 6,
  },
  WLD: {
    id: getAddress(RE7_WLD_VAULT_480),
    name: 'Re7 WLD (Morpho World Chain)',
    symbol: 'WLD',
    asset: WLD_480,
    decimals: 18,
  },
};

const PINNED_VAULT_LIST: readonly PinnedSaveVault[] = [
  PINNED_SAVE_VAULTS_480.USDC,
  PINNED_SAVE_VAULTS_480.WLD,
];

export const MULTICALL3_ABI = [
  {
    type: 'function',
    name: 'aggregate3',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'calls',
        type: 'tuple[]',
        components: [
          { name: 'target', type: 'address' },
          { name: 'allowFailure', type: 'bool' },
          { name: 'callData', type: 'bytes' },
        ],
      },
    ],
    outputs: [
      {
        name: 'returnData',
        type: 'tuple[]',
        components: [
          { name: 'success', type: 'bool' },
          { name: 'returnData', type: 'bytes' },
        ],
      },
    ],
  },
] as const;

export const ERC20_VAULT_TOKEN_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
] as const;

export const ERC4626_VAULT_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'convertToAssets',
    stateMutability: 'view',
    inputs: [{ name: 'shares', type: 'uint256' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'convertToShares',
    stateMutability: 'view',
    inputs: [{ name: 'assets', type: 'uint256' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'maxRedeem',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'maxWithdraw',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'totalAssets',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'deposit',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'assets', type: 'uint256' },
      { name: 'receiver', type: 'address' },
    ],
    outputs: [{ name: 'shares', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'redeem',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'shares', type: 'uint256' },
      { name: 'receiver', type: 'address' },
      { name: 'owner', type: 'address' },
    ],
    outputs: [{ name: 'assets', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'withdraw',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'assets', type: 'uint256' },
      { name: 'receiver', type: 'address' },
      { name: 'owner', type: 'address' },
    ],
    outputs: [{ name: 'shares', type: 'uint256' }],
  },
] as const;

export const MERKL_DISTRIBUTOR_ABI = [
  {
    type: 'function',
    name: 'claim',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'users', type: 'address[]' },
      { name: 'tokens', type: 'address[]' },
      { name: 'amounts', type: 'uint256[]' },
      { name: 'proofs', type: 'bytes32[][]' },
    ],
    outputs: [],
  },
] as const;

export type Multicall3Call = {
  target: Address;
  allowFailure?: boolean;
  callData: Hex;
};

export type Multicall3Result = {
  success: boolean;
  returnData: Hex;
};

export type TypedMulticallRead = {
  target: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
  allowFailure?: boolean;
};

export type ReadClientLike = {
  readContract: (args: {
    address: Address;
    abi: Abi;
    functionName: string;
    args?: readonly unknown[];
  }) => Promise<unknown>;
  call?: (args: { to: Address; data: Hex }) => Promise<{ data?: Hex }>;
};

export function createWorldChain480Client(rpcUrl?: string): ReadClientLike {
  // WAVE V1-B (slice 3-1): browser reads shielded behind the same-origin
  // read-only proxy; server keeps the direct 480 RPC + fallbacks.
  if (typeof window !== "undefined") {
    return createPublicClient({
      transport: http("/api/chain-read", { timeout: 5000, retryCount: 0 }),
    }) as unknown as ReadClientLike;
  }
  const primary =
    rpcUrl ??
    (CHAIN.isMainnet
      ? CHAIN.rpcUrl
      : 'https://worldchain-mainnet.g.alchemy.com/public');
  const urls = Array.from(
    new Set([primary, ...WORLD_CHAIN_480_FALLBACK_RPCS].filter(Boolean)),
  );
  const transports = urls.map((u) => http(u, { timeout: 5000, retryCount: 0 }));
  return createPublicClient({
    transport:
      transports.length > 1
        ? fallback(transports, { rank: false, retryCount: 0 })
        : transports[0],
  }) as unknown as ReadClientLike;
}

export function isSaveWritesLive(override?: string): boolean {
  return (override ?? process.env.NEXT_PUBLIC_SAVE_WRITES_LIVE) === 'true';
}

export function isNonZeroAddress(v?: string | null): v is Address {
  return Boolean(v && isAddress(v) && !/^0x0+$/i.test(v));
}

export function assertNonZeroAddress(v: string, label: string): Address {
  if (!isNonZeroAddress(v)) {
    throw new RangeError(`${label} must be a valid non-zero address`);
  }
  return getAddress(v);
}

export function findPinnedSaveVault(
  vault?: string | null,
  expectedAsset?: SaveAssetSymbol,
): PinnedSaveVault | null {
  if (!isNonZeroAddress(vault)) return null;
  const norm = getAddress(vault).toLowerCase();
  const match = PINNED_VAULT_LIST.find((v) => v.id.toLowerCase() === norm);
  if (!match) return null;
  if (expectedAsset && match.symbol !== expectedAsset) return null;
  return match;
}

export function isPinnedSaveVault(
  vault?: string | null,
  expectedAsset?: SaveAssetSymbol,
): boolean {
  return findPinnedSaveVault(vault, expectedAsset) !== null;
}

export function assertPinnedSaveVault(
  vault: string,
  expectedAsset?: SaveAssetSymbol,
): PinnedSaveVault {
  const match = findPinnedSaveVault(vault, expectedAsset);
  if (!match) {
    throw new RangeError(
      expectedAsset
        ? `Unpinned vault address for ${expectedAsset}: rejected by Chain-480 vault allowlist`
        : 'Unpinned vault address: rejected by Chain-480 vault allowlist',
    );
  }
  return match;
}

export function encodeMulticall3Aggregate3(calls: readonly Multicall3Call[]): Hex {
  return encodeFunctionData({
    abi: MULTICALL3_ABI,
    functionName: 'aggregate3',
    args: [
      calls.map((c) => ({
        target: getAddress(c.target),
        allowFailure: c.allowFailure ?? true,
        callData: c.callData,
      })),
    ],
  });
}

export async function executeMulticall3RawRead(
  client: ReadClientLike,
  calls: readonly Multicall3Call[],
): Promise<{ usedMulticall3: boolean; results: Multicall3Result[] }> {
  if (calls.length === 0) return { usedMulticall3: false, results: [] };
  try {
    const raw = (await client.readContract({
      address: MULTICALL3_ADDRESS_480,
      abi: MULTICALL3_ABI,
      functionName: 'aggregate3',
      args: [
        calls.map((c) => ({
          target: getAddress(c.target),
          allowFailure: c.allowFailure ?? true,
          callData: c.callData,
        })),
      ],
    })) as ReadonlyArray<{ success: boolean; returnData: Hex }>;
    if (Array.isArray(raw) && raw.length === calls.length) {
      return {
        usedMulticall3: true,
        results: raw.map((r) => ({
          success: Boolean(r?.success),
          returnData: (r?.returnData ?? '0x') as Hex,
        })),
      };
    }
  } catch {
    /* fall through to sequential fallback */
  }

  const results: Multicall3Result[] = [];
  if (typeof client.call === 'function') {
    for (const c of calls) {
      try {
        const res = await client.call({
          to: getAddress(c.target),
          data: c.callData,
        });
        results.push({
          success: Boolean(res?.data && res.data !== '0x'),
          returnData: (res?.data ?? '0x') as Hex,
        });
      } catch {
        results.push({ success: false, returnData: '0x' });
      }
    }
  } else {
    for (const c of calls) {
      void c;
      results.push({ success: false, returnData: '0x' });
    }
  }
  return { usedMulticall3: false, results };
}

export type DecodedMulticallItem<T = unknown> =
  | { success: true; value: T }
  | { success: false; error: string };

export async function executeTypedMulticallReads(
  client: ReadClientLike,
  reads: readonly TypedMulticallRead[],
): Promise<{ usedMulticall3: boolean; items: DecodedMulticallItem[] }> {
  if (reads.length === 0) return { usedMulticall3: false, items: [] };

  const encoded: Multicall3Call[] = reads.map((r) => ({
    target: getAddress(r.target),
    allowFailure: r.allowFailure ?? true,
    callData: encodeFunctionData({
      abi: r.abi,
      functionName: r.functionName,
      args: r.args ? [...r.args] : undefined,
    }),
  }));

  try {
    const raw = (await client.readContract({
      address: MULTICALL3_ADDRESS_480,
      abi: MULTICALL3_ABI,
      functionName: 'aggregate3',
      args: [encoded],
    })) as ReadonlyArray<{ success: boolean; returnData: Hex }>;

    if (Array.isArray(raw) && raw.length === reads.length) {
      const items: DecodedMulticallItem[] = raw.map((res, idx) => {
        if (!res?.success || !res.returnData || res.returnData === '0x') {
          return { success: false, error: 'multicall subcall failed' };
        }
        try {
          const val = decodeFunctionResult({
            abi: reads[idx].abi,
            functionName: reads[idx].functionName,
            data: res.returnData,
          });
          return { success: true, value: val };
        } catch (err) {
          return {
            success: false,
            error: err instanceof Error ? err.message : 'decode failed',
          };
        }
      });
      return { usedMulticall3: true, items };
    }
  } catch {
    /* fall through to sequential direct readContract fallback */
  }

  const items: DecodedMulticallItem[] = [];
  for (let i = 0; i < reads.length; i++) {
    const r = reads[i];
    try {
      const val = await client.readContract({
        address: getAddress(r.target),
        abi: r.abi,
        functionName: r.functionName,
        args: r.args,
      });
      items.push({ success: true, value: val });
    } catch (err) {
      if (typeof client.call === 'function') {
        try {
          const c = await client.call({
            to: encoded[i].target,
            data: encoded[i].callData,
          });
          if (c?.data && c.data !== '0x') {
            const val = decodeFunctionResult({
              abi: r.abi,
              functionName: r.functionName,
              data: c.data,
            });
            items.push({ success: true, value: val });
            continue;
          }
        } catch {
          /* ignore */
        }
      }
      items.push({
        success: false,
        error: err instanceof Error ? err.message : 'rpc read failed',
      });
    }
  }
  return { usedMulticall3: false, items };
}

/** Build non-custodial exact-amount ERC-20 approve + ERC-4626 deposit ops.
 *  NEVER emits MAX_UINT256: MetaMorpho pulls via standard ERC-20 transferFrom. */
export function buildMorphoDepositOps(params: {
  asset: SaveAssetSymbol;
  vault?: string;
  exactAssets: bigint;
  receiver: string;
  currentAllowance?: bigint | null;
}): {
  vault: PinnedSaveVault;
  ops: WriteOp[];
  requiresApprove: boolean;
  exactAssets: bigint;
} {
  const pinned = assertPinnedSaveVault(
    params.vault ?? PINNED_SAVE_VAULTS_480[params.asset].id,
    params.asset,
  );
  if (params.exactAssets <= BigInt(0)) {
    throw new RangeError('Deposit amount must be greater than zero');
  }
  const receiver = assertNonZeroAddress(params.receiver, 'receiver');
  const requiresApprove =
    params.currentAllowance == null ||
    params.currentAllowance < params.exactAssets;

  const ops: WriteOp[] = [];
  if (requiresApprove) {
    ops.push({
      to: pinned.asset,
      data: encodeFunctionData({
        abi: ERC20_VAULT_TOKEN_ABI,
        functionName: 'approve',
        args: [pinned.id, params.exactAssets],
      }),
    });
  }
  ops.push({
    to: pinned.id,
    data: encodeFunctionData({
      abi: ERC4626_VAULT_ABI,
      functionName: 'deposit',
      args: [params.exactAssets, receiver],
    }),
  });
  return { vault: pinned, ops, requiresApprove, exactAssets: params.exactAssets };
}

/** Build ERC-4626 share redeem op (ideal for Use Max to avoid 1-wei dust). */
export function buildMorphoRedeemOps(params: {
  asset: SaveAssetSymbol;
  vault?: string;
  shares: bigint;
  owner: string;
  receiver?: string;
  maxRedeemShares?: bigint | null;
}): {
  vault: PinnedSaveVault;
  ops: WriteOp[];
  shares: bigint;
} {
  const pinned = assertPinnedSaveVault(
    params.vault ?? PINNED_SAVE_VAULTS_480[params.asset].id,
    params.asset,
  );
  if (params.shares <= BigInt(0)) {
    throw new RangeError('Redeem share amount must be greater than zero');
  }
  if (
    params.maxRedeemShares != null &&
    params.shares > params.maxRedeemShares
  ) {
    throw new RangeError(
      'Requested withdrawal exceeds immediately liquid vault liquidity',
    );
  }
  const owner = assertNonZeroAddress(params.owner, 'owner');
  const receiver = params.receiver
    ? assertNonZeroAddress(params.receiver, 'receiver')
    : owner;
  return {
    vault: pinned,
    shares: params.shares,
    ops: [
      {
        to: pinned.id,
        data: encodeFunctionData({
          abi: ERC4626_VAULT_ABI,
          functionName: 'redeem',
          args: [params.shares, receiver, owner],
        }),
      },
    ],
  };
}

/** Build ERC-4626 exact-asset withdraw op against a pinned World Chain vault. */
export function buildMorphoWithdrawOps(params: {
  asset: SaveAssetSymbol;
  vault?: string;
  assets: bigint;
  owner: string;
  receiver?: string;
  maxWithdrawAssets?: bigint | null;
}): {
  vault: PinnedSaveVault;
  ops: WriteOp[];
  assets: bigint;
} {
  const pinned = assertPinnedSaveVault(
    params.vault ?? PINNED_SAVE_VAULTS_480[params.asset].id,
    params.asset,
  );
  if (params.assets <= BigInt(0)) {
    throw new RangeError('Withdraw amount must be greater than zero');
  }
  if (
    params.maxWithdrawAssets != null &&
    params.assets > params.maxWithdrawAssets
  ) {
    throw new RangeError(
      'Requested withdrawal exceeds immediately liquid vault liquidity',
    );
  }
  const owner = assertNonZeroAddress(params.owner, 'owner');
  const receiver = params.receiver
    ? assertNonZeroAddress(params.receiver, 'receiver')
    : owner;
  return {
    vault: pinned,
    assets: params.assets,
    ops: [
      {
        to: pinned.id,
        data: encodeFunctionData({
          abi: ERC4626_VAULT_ABI,
          functionName: 'withdraw',
          args: [params.assets, receiver, owner],
        }),
      },
    ],
  };
}

export type MerklClaimItem = {
  chainId: number;
  token: Address;
  symbol: string;
  decimals: number;
  cumulativeAmount: bigint;
  claimedAmount: bigint;
  claimableAmount: bigint;
  proofs: Hex[];
};

export type MerklRewardsResult =
  | { ok: true; rewards: MerklClaimItem[] }
  | { ok: false; error: string };

type RawMerklReward = {
  amount?: string | number;
  claimed?: string | number;
  proofs?: unknown;
  token?: {
    address?: string;
    symbol?: string;
    decimals?: number;
    chainId?: number;
  };
  chainId?: number;
};

type RawMerklResponseEntry = RawMerklReward & {
  chain?: { id?: number };
  rewards?: RawMerklReward[];
};

function parseBigIntSafe(v: unknown, fallbackVal: bigint): bigint {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return BigInt(Math.trunc(v));
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) {
    return BigInt(v.trim());
  }
  return fallbackVal;
}

const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;

export function parseMerklRewardsPayload(payload: unknown): MerklClaimItem[] {
  if (!Array.isArray(payload)) return [];
  const items: MerklClaimItem[] = [];

  for (const rawEntry of payload as RawMerklResponseEntry[]) {
    const entryChainId =
      rawEntry?.chain?.id ?? rawEntry?.chainId ?? rawEntry?.token?.chainId;
    const rewardRows: RawMerklReward[] = Array.isArray(rawEntry?.rewards)
      ? rawEntry.rewards
      : rawEntry && typeof rawEntry === 'object' && 'amount' in rawEntry
        ? [rawEntry]
        : [];

    for (const row of rewardRows) {
      const chainId = Number(row?.token?.chainId ?? row?.chainId ?? entryChainId ?? WORLD_CHAIN_ID);
      if (chainId !== WORLD_CHAIN_ID) continue;
      const tokenAddr = row?.token?.address;
      if (!isNonZeroAddress(tokenAddr)) continue;
      const proofs = Array.isArray(row?.proofs)
        ? row.proofs.filter(
            (p): p is Hex => typeof p === 'string' && BYTES32_RE.test(p),
          )
        : [];
      if (proofs.length === 0) continue;

      const cumulativeAmount = parseBigIntSafe(row.amount, BigInt(0));
      const claimedAmount = parseBigIntSafe(row.claimed, BigInt(0));
      const claimableAmount =
        cumulativeAmount > claimedAmount
          ? cumulativeAmount - claimedAmount
          : BigInt(0);
      if (claimableAmount <= BigInt(0)) continue;

      items.push({
        chainId: WORLD_CHAIN_ID,
        token: getAddress(tokenAddr),
        symbol: row?.token?.symbol?.trim() || 'WLD',
        decimals:
          typeof row?.token?.decimals === 'number' &&
          Number.isInteger(row.token.decimals)
            ? row.token.decimals
            : 18,
        cumulativeAmount,
        claimedAmount,
        claimableAmount,
        proofs,
      });
    }
  }
  return items;
}

export async function fetchMerklRewards480(
  user: string,
  fetchImpl: typeof fetch = fetch,
): Promise<MerklRewardsResult> {
  if (!isNonZeroAddress(user)) {
    return { ok: false, error: 'Invalid wallet address for Merkl lookup' };
  }
  const addr = getAddress(user);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetchImpl(
      `${MERKL_USER_REWARDS_API}/${addr}/rewards?chainId=${WORLD_CHAIN_ID}`,
      { method: 'GET', headers: { accept: 'application/json' }, signal: controller.signal, cache: 'no-store' },
    );
    if (!res.ok) {
      return { ok: false, error: `Merkl API returned HTTP ${res.status}` };
    }
    const json = (await res.json()) as unknown;
    return { ok: true, rewards: parseMerklRewardsPayload(json) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Merkl API unreachable',
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Browser-safe same-origin Merkl v4 lookup via /api/merkl-rewards (CSP 'self'). */
export async function fetchMerklRewardsViaProxy(
  user: string,
  fetchImpl: typeof fetch = fetch,
): Promise<MerklRewardsResult> {
  if (!isNonZeroAddress(user)) {
    return { ok: false, error: 'Invalid wallet address for Merkl lookup' };
  }
  const addr = getAddress(user);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetchImpl(
      `/api/merkl-rewards?address=${encodeURIComponent(addr)}`,
      { method: 'GET', cache: 'no-store', signal: controller.signal },
    );
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      rewards?: Array<{
        chainId?: number;
        token?: string;
        symbol?: string;
        decimals?: number;
        cumulativeAmount?: string;
        claimedAmount?: string;
        claimableAmount?: string;
        proofs?: unknown;
      }>;
    } | null;

    if (!res.ok || !json?.ok || !Array.isArray(json.rewards)) {
      return {
        ok: false,
        error: json?.error ?? `Rewards proxy returned HTTP ${res.status}`,
      };
    }

    const hydrated: MerklClaimItem[] = [];
    for (const r of json.rewards) {
      if (!isNonZeroAddress(r.token)) continue;
      const proofs = Array.isArray(r.proofs)
        ? r.proofs.filter((p): p is Hex => typeof p === 'string' && BYTES32_RE.test(p))
        : [];
      if (proofs.length === 0) continue;
      const cumulativeAmount = parseBigIntSafe(r.cumulativeAmount, BigInt(0));
      const claimedAmount = parseBigIntSafe(r.claimedAmount, BigInt(0));
      const claimableAmount = parseBigIntSafe(
        r.claimableAmount,
        cumulativeAmount > claimedAmount ? cumulativeAmount - claimedAmount : BigInt(0),
      );
      if (claimableAmount <= BigInt(0)) continue;
      hydrated.push({
        chainId: Number(r.chainId ?? WORLD_CHAIN_ID),
        token: getAddress(r.token),
        symbol: r.symbol?.trim() || 'WLD',
        decimals: typeof r.decimals === 'number' && Number.isInteger(r.decimals) ? r.decimals : 18,
        cumulativeAmount,
        claimedAmount,
        claimableAmount,
        proofs,
      });
    }
    return { ok: true, rewards: hydrated };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Rewards proxy unreachable',
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Build Merkl Distributor.claim(users, tokens, cumulativeAmounts, proofs). */
export function buildMerklClaimOps(params: {
  user: string;
  rewards: readonly MerklClaimItem[];
  distributor?: string;
}): WriteOp[] {
  const user = assertNonZeroAddress(params.user, 'user');
  const distributor = getAddress(params.distributor ?? MERKL_DISTRIBUTOR_480);
  if (distributor.toLowerCase() !== MERKL_DISTRIBUTOR_480.toLowerCase()) {
    throw new RangeError('Rejected unpinned Merkl Distributor address');
  }
  const valid = params.rewards.filter(
    (r) => r.claimableAmount > BigInt(0) && r.proofs.length > 0,
  );
  if (valid.length === 0) {
    throw new RangeError('No claimable Merkl rewards available');
  }
  return [
    {
      to: MERKL_DISTRIBUTOR_480,
      data: encodeFunctionData({
        abi: MERKL_DISTRIBUTOR_ABI,
        functionName: 'claim',
        args: [
          valid.map(() => user),
          valid.map((r) => getAddress(r.token)),
          valid.map((r) => r.cumulativeAmount),
          valid.map((r) => r.proofs),
        ],
      }),
    },
  ];
}

export type SaveVaultLiquidityStatus =
  | 'empty'
  | 'liquid'
  | 'partially_queued'
  | 'queued';

export type SaveVaultPosition = {
  symbol: SaveAssetSymbol;
  vault: Address;
  asset: Address;
  decimals: number;
  walletBalance: bigint;
  vaultAllowance: bigint;
  shares: bigint;
  totalPositionAssets: bigint;
  maxRedeemShares: bigint;
  maxWithdrawAssets: bigint;
  queuedAssets: bigint;
  vaultTotalAssets: bigint | null;
  liquidityStatus: SaveVaultLiquidityStatus;
};

export type SavePositionsResult =
  | {
      ok: true;
      usedMulticall3: boolean;
      usdc: SaveVaultPosition;
      wld: SaveVaultPosition;
    }
  | { ok: false; error: string };

function asBigIntItem(item: DecodedMulticallItem | undefined): bigint | null {
  if (!item || !item.success) return null;
  const v = item.value;
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return BigInt(Math.trunc(v));
  return null;
}

export async function readSaveVaultPositions(
  user: string,
  opts?: { client?: ReadClientLike; rpcUrl?: string },
): Promise<SavePositionsResult> {
  if (!isNonZeroAddress(user)) {
    return { ok: false, error: 'Enter or connect a valid wallet address' };
  }
  const wallet = getAddress(user);
  const client = opts?.client ?? createWorldChain480Client(opts?.rpcUrl);

  const pairs: readonly PinnedSaveVault[] = [
    PINNED_SAVE_VAULTS_480.USDC,
    PINNED_SAVE_VAULTS_480.WLD,
  ];

  const batch1Reads: TypedMulticallRead[] = pairs.flatMap((v) => [
    {
      target: v.asset,
      abi: ERC20_VAULT_TOKEN_ABI as unknown as Abi,
      functionName: 'balanceOf',
      args: [wallet],
    },
    {
      target: v.asset,
      abi: ERC20_VAULT_TOKEN_ABI as unknown as Abi,
      functionName: 'allowance',
      args: [wallet, v.id],
    },
    {
      target: v.id,
      abi: ERC4626_VAULT_ABI as unknown as Abi,
      functionName: 'balanceOf',
      args: [wallet],
    },
    {
      target: v.id,
      abi: ERC4626_VAULT_ABI as unknown as Abi,
      functionName: 'maxRedeem',
      args: [wallet],
    },
    {
      target: v.id,
      abi: ERC4626_VAULT_ABI as unknown as Abi,
      functionName: 'maxWithdraw',
      args: [wallet],
    },
    {
      target: v.id,
      abi: ERC4626_VAULT_ABI as unknown as Abi,
      functionName: 'totalAssets',
    },
  ]);

  const b1 = await executeTypedMulticallReads(client, batch1Reads);
  const anySucceeded = b1.items.some((item) => item.success);
  if (!anySucceeded) {
    return {
      ok: false,
      error: 'Unable to reach World Chain vault state right now — tap Retry.',
    };
  }

  // Convert non-zero vault shares to underlying assets in one compact pass.
  const usdcShares = asBigIntItem(b1.items[2]);
  const wldShares = asBigIntItem(b1.items[8]);
  if (usdcShares === null && wldShares === null) {
    return {
      ok: false,
      error: 'Vault share balance readback failed — tap Retry before withdrawing.',
    };
  }

  const convertReads: TypedMulticallRead[] = [];
  const convertIdx: { usdc?: number; wld?: number } = {};
  if (usdcShares !== null && usdcShares > BigInt(0)) {
    convertIdx.usdc = convertReads.length;
    convertReads.push({
      target: PINNED_SAVE_VAULTS_480.USDC.id,
      abi: ERC4626_VAULT_ABI as unknown as Abi,
      functionName: 'convertToAssets',
      args: [usdcShares],
    });
  }
  if (wldShares !== null && wldShares > BigInt(0)) {
    convertIdx.wld = convertReads.length;
    convertReads.push({
      target: PINNED_SAVE_VAULTS_480.WLD.id,
      abi: ERC4626_VAULT_ABI as unknown as Abi,
      functionName: 'convertToAssets',
      args: [wldShares],
    });
  }
  const b2 =
    convertReads.length > 0
      ? await executeTypedMulticallReads(client, convertReads)
      : { usedMulticall3: b1.usedMulticall3, items: [] as DecodedMulticallItem[] };

  function buildPos(
    vault: PinnedSaveVault,
    offset: number,
    convPosIdx?: number,
  ): SaveVaultPosition | null {
    const walletBalance = asBigIntItem(b1.items[offset + 0]);
    const vaultAllowance = asBigIntItem(b1.items[offset + 1]);
    const shares = asBigIntItem(b1.items[offset + 2]);
    const maxRedeemShares = asBigIntItem(b1.items[offset + 3]);
    const maxWithdrawAssets = asBigIntItem(b1.items[offset + 4]);
    const vaultTotalAssets = asBigIntItem(b1.items[offset + 5]);

    if (
      walletBalance === null ||
      shares === null ||
      maxRedeemShares === null ||
      maxWithdrawAssets === null
    ) {
      return null;
    }

    const totalPositionAssets =
      shares === BigInt(0)
        ? BigInt(0)
        : (convPosIdx !== undefined
            ? asBigIntItem(b2.items[convPosIdx])
            : null) ?? maxWithdrawAssets;

    const queuedAssets =
      totalPositionAssets > maxWithdrawAssets
        ? totalPositionAssets - maxWithdrawAssets
        : BigInt(0);

    const liquidityStatus: SaveVaultLiquidityStatus =
      shares === BigInt(0) && totalPositionAssets === BigInt(0)
        ? 'empty'
        : maxWithdrawAssets === BigInt(0) && queuedAssets > BigInt(0)
          ? 'queued'
          : queuedAssets > BigInt(0)
            ? 'partially_queued'
            : 'liquid';

    return {
      symbol: vault.symbol,
      vault: vault.id,
      asset: vault.asset,
      decimals: vault.decimals,
      walletBalance,
      vaultAllowance: vaultAllowance ?? BigInt(0),
      shares,
      totalPositionAssets,
      maxRedeemShares,
      maxWithdrawAssets,
      queuedAssets,
      vaultTotalAssets,
      liquidityStatus,
    };
  }

  const usdc = buildPos(PINNED_SAVE_VAULTS_480.USDC, 0, convertIdx.usdc);
  const wld = buildPos(PINNED_SAVE_VAULTS_480.WLD, 6, convertIdx.wld);
  if (!usdc || !wld) {
    return {
      ok: false,
      error: 'Partial vault position readback failed — tap Retry.',
    };
  }

  return {
    ok: true,
    usedMulticall3: b1.usedMulticall3,
    usdc,
    wld,
  };
}

// ============================================================================
// WAVE V1-C (slice 4, card t_9d121052) — Portal-Safe Hybrid Browser Writes.
//
// Law (owner directive thread 52402, resume 2026-12-14):
//   * Inside World App MiniKit (MiniKit.isInstalled() === true) the portal
//     review protection HOLDS: isSaveWritesLive() (NEXT_PUBLIC_SAVE_WRITES_LIVE,
//     default false) remains the ONLY write gate and the MiniKit sendOps lane
//     is untouched — moneySheet.golden.test.ts + V1 Portal review stay green.
//   * Outside MiniKit, an EIP-1193 browser wallet connected on Chain 480
//     (NEXT_PUBLIC_SAVE_BROWSER_WRITES_LIVE !== "false") executes real
//     exact-amount approve(vault, exactAssets) — NEVER MAX_UINT256 — plus
//     ERC4626 deposit/withdraw/redeem via wallet_switchEthereumChain (0x1e0)
//     + eth_sendTransaction.
// ============================================================================

/** True inside the World App MiniKit webview. Uses the window.MiniKit bridge
 *  probe (the capability.ts pattern) — no @worldcoin/minikit-js import here,
 *  so server bundles and vitest node lanes stay import-safe. */
export function isInsideWorldAppMiniKit(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const w = window as Window & { MiniKit?: { isInstalled?: () => boolean } };
    if (typeof w.MiniKit?.isInstalled === "function" && w.MiniKit.isInstalled()) {
      return true;
    }
  } catch {
    /* bridge probe is best-effort — absence means "not inside World App" */
  }
  return false;
}

/** Owner kill-switch: NEXT_PUBLIC_SAVE_BROWSER_WRITES_LIVE === "false"
 *  disables the browser-wallet lane explicitly (any other value = enabled). */
export function isBrowserWritesEnvEnabled(): boolean {
  return process.env.NEXT_PUBLIC_SAVE_BROWSER_WRITES_LIVE !== "false";
}

/** Synchronous render-safe capability probe: env lane enabled AND not inside
 *  MiniKit AND an EIP-1193 provider is injected. Callers must re-probe inside
 *  event handlers (post-mount) — the render value is hydration-stable. */
export function isBrowserWritesReady(): boolean {
  if (!isBrowserWritesEnvEnabled()) return false;
  if (isInsideWorldAppMiniKit()) return false;
  if (typeof window === "undefined") return false;
  const eth = (window as Window & { ethereum?: { request?: unknown } }).ethereum;
  return Boolean(eth && typeof eth.request === "function");
}

export type BrowserWalletAccountResult =
  | { ok: true; address: Address }
  | { ok: false; reason: string; detail?: string };

/** Resolve the injected browser wallet provider. window.ethereum (the
 *  canonical injected provider — EIP-6963 wallets also populate it) wins for
 *  determinism; resolveBrowserProvider (EIP-6963 discovery + preferred-rdns
 *  memory) is the fallback for multi-extension setups. */
async function resolveSaveBrowserProvider(): Promise<Eip1193Provider | null> {
  if (typeof window === "undefined") return null;
  const w = window as Window & { ethereum?: Eip1193Provider };
  if (w.ethereum && typeof w.ethereum.request === "function") {
    return w.ethereum;
  }
  try {
    const chosen = await resolveBrowserProvider(w);
    return chosen?.provider ?? null;
  } catch {
    return null;
  }
}

/** Connect (if needed) and return the browser wallet's signing account. */
export async function resolveBrowserWalletAccount(): Promise<BrowserWalletAccountResult> {
  const provider = await resolveSaveBrowserProvider();
  if (!provider) {
    return {
      ok: false,
      reason: "no_browser_wallet",
      detail:
        "No EIP-1193 browser wallet detected — open TandaBill inside World App or use a desktop browser wallet.",
    };
  }
  try {
    const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
    if (!accounts?.length) {
      return { ok: false, reason: "wallet_declined", detail: "Wallet permission was declined." };
    }
    return { ok: true, address: getAddress(accounts[0]) };
  } catch (err) {
    return {
      ok: false,
      reason: "account_error",
      detail: err instanceof Error ? err.message : String(err ?? ""),
    };
  }
}

export type BrowserWriteResult =
  | { ok: true; txHashes: string[] }
  | { ok: false; reason: string; detail?: string };

/** Execute pre-encoded Chain-480 ops (exact-amount ERC20 approve + ERC4626
 *  deposit/withdraw/redeem — NEVER MAX_UINT256) through the EIP-1193 browser
 *  wallet: chain switch/add to 0x1e0 with eth_chainId verification BEFORE any
 *  value move, then one eth_sendTransaction per op. MiniKit lanes keep
 *  using sendOps() — this function never runs inside World App. */
/** M-P1N1 (owner t_9d121122): human-readable wallet error detail — never "[object Object]". */
export function extractWalletErrorDetail(err: unknown): string {
  const e = err as {
    details?: { simulationError?: string; message?: string };
    shortMessage?: string;
    data?: { message?: string };
    message?: string;
  };
  const direct =
    e?.details?.simulationError ||
    e?.details?.message ||
    e?.shortMessage ||
    e?.data?.message ||
    e?.message;
  if (direct && direct.trim()) return direct;
  try {
    const s = JSON.stringify(err);
    if (s && s !== "{}" && s !== "null") return s.slice(0, 180);
  } catch {
    /* JSON-safe fallback only */
  }
  return "wallet request failed";
}

const ERC20_ALLOWANCE_SELECTOR = "0xdd62ed3e";

/** M-P1N1: allowance read through the chain-read proxy; null only when the read fails. */
export async function readChain480Erc20Allowance(params: {
  token: Address;
  owner: Address;
  spender: Address;
}): Promise<bigint | null> {
  const data = `${ERC20_ALLOWANCE_SELECTOR}${params.owner
    .slice(2)
    .padStart(64, "0")}${params.spender.slice(2).padStart(64, "0")}`;
  try {
    const res = await fetch("/api/chain-read", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        method: "eth_call",
        params: [{ to: params.token, data }, "latest"],
      }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { result?: string };
    return body.result ? BigInt(body.result) : null;
  } catch {
    return null;
  }
}

export type Chain480ReceiptState = "mined" | "approval_reverted" | "timeout";

/** M-P1N1: poll eth_getTransactionReceipt until mined; fail-closed on revert/timeout. */
export async function waitForChain480Receipt(
  provider: { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> },
  txHash: string,
  opts?: { pollIntervalMs?: number; timeoutMs?: number },
): Promise<Chain480ReceiptState> {
  const pollIntervalMs = opts?.pollIntervalMs ?? 1000;
  const timeoutMs = opts?.timeoutMs ?? 60000;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      let receipt: { status?: string } | null = null;
      try {
        const res = await fetch("/api/chain-read", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            method: "eth_getTransactionReceipt",
            params: [txHash],
          }),
        });
        if (res.ok) {
          receipt =
            ((await res.json()) as { result?: { status?: string } | null }).result ?? null;
        }
      } catch {
        receipt = null;
      }
      if (!receipt) {
        receipt = (await provider.request({
          method: "eth_getTransactionReceipt",
          params: [txHash],
        })) as { status?: string } | null;
      }
      if (receipt?.status === "0x1") return "mined";
      if (receipt?.status === "0x0") return "approval_reverted";
    } catch {
      /* keep polling until deadline */
    }
    if (Date.now() > deadline) return "timeout";
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }
}

export async function executeSaveOpsViaBrowserWallet(params: {
  ops: readonly WriteOp[];
  from: Address;
  onStep?: (step: number, total: number, phase: "signing" | "confirming") => void;
  receiptPollMs?: number;
}): Promise<BrowserWriteResult> {
  if (params.ops.length === 0) {
    return { ok: false, reason: "no_ops", detail: "Nothing to send." };
  }
  const provider = await resolveSaveBrowserProvider();
  if (!provider) {
    return { ok: false, reason: "no_browser_wallet", detail: "No EIP-1193 browser wallet detected." };
  }
  // Chain-480 law: switch/add then verify eth_chainId before any value move.
  let chainId: number;
  try {
    chainId = await ensureTargetChain(provider);
  } catch (err) {
    return {
      ok: false,
      reason: "chain_switch_failed",
      detail: extractWalletErrorDetail(err),
    };
  }
  if (chainId !== WORLD_CHAIN_ID) {
    return {
      ok: false,
      reason: "wrong_chain",
      detail: `Wallet is on chain ${chainId}; TandaSave writes only execute on World Chain (480).`,
    };
  }
  const txHashes: string[] = [];
  for (let i = 0; i < params.ops.length; i += 1) {
    const op = params.ops[i];
    try {
      params.onStep?.(i + 1, params.ops.length, "signing");
      const hash = (await provider.request({
        method: "eth_sendTransaction",
        params: [{ from: params.from, to: op.to, data: op.data, value: "0x0" }],
      })) as string;
      txHashes.push(hash);
      if (i < params.ops.length - 1) {
        params.onStep?.(i + 1, params.ops.length, "confirming");
        const rec = await waitForChain480Receipt(provider, hash, {
          pollIntervalMs: params.receiptPollMs,
        });
        if (rec !== "mined") {
          return {
            ok: false,
            reason: rec === "approval_reverted" ? "approval_reverted" : "receipt_timeout",
            detail: `Op ${i + 1}/${params.ops.length} did not mine (${rec}).`,
          };
        }
      }
    } catch (err) {
      const code = (err as { code?: number })?.code;
      return {
        ok: false,
        reason: code === 4001 ? "user_rejected" : "send_failed",
        detail: extractWalletErrorDetail(err),
      };
    }
  }
  return { ok: true, txHashes };
}

/** Explorer URL for a pinned Chain-480 vault — outbound ↗ links (dark-blue
 *  V1-C spec) point here, never at an unverified third-party scheme. */
export function saveVaultExplorerUrl(vault: Address): string {
  return `${CHAIN.explorerBase}/address/${vault}`;
}

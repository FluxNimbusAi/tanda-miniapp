// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getAddress, type Hex } from 'viem';

const NAV = vi.hoisted(() => ({
  push: vi.fn(),
  sendOps: vi.fn(),
  rpcShouldFail: false,
  mockLiquidityRatio: 'liquid' as 'liquid' | 'partial_queue' | 'full_queue',
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: NAV.push }),
}));

vi.mock('@/lib/world/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/world/hooks')>();
  return {
    ...actual,
    sendOps: (...args: unknown[]) => NAV.sendOps(...args),
  };
});

import {
  MERKL_DISTRIBUTOR_480,
  MULTICALL3_ADDRESS_480,
  RE7_USDC_VAULT_480,
  RE7_WLD_VAULT_480,
  USDC_480,
  WLD_480,
  assertPinnedSaveVault,
  buildMerklClaimOps,
  buildMorphoDepositOps,
  buildMorphoRedeemOps,
  buildMorphoWithdrawOps,
  executeSaveOpsViaBrowserWallet,
  fetchMerklRewards480,
  isBrowserWritesReady,
  isInsideWorldAppMiniKit,
  isPinnedSaveVault,
  isSaveWritesLive,
  readSaveVaultPositions,
  resolveBrowserWalletAccount,
  type ReadClientLike,
} from '@/lib/morphoSaveWrite';
import {
  EXIT_TRUST_GATE_EXEMPT,
  LEGACY_ERC20_DISTINCTION_NOTE,
  PERMIT2_LOCKDOWN_SELECTOR,
  buildLegacyErc20RevokeOp,
  buildMulticall3Aggregate3Op,
  buildPermit2LockdownOp,
  executeCashOutSweep,
  formatMaturationCountdown,
  scanCashOutSweep,
} from '@/lib/cashOutSweep';
import { DEPLOY_STATE_480 } from '@/config/deployState';
import { PERMIT2 } from '@/config/router2a';
import { ReserveDesk } from '@/components/ReserveDesk';

const WALLET = getAddress('0xb3d6c7745d84bcd845dbbc996994fe698dd171f8');
const BILL_SETTLED = getAddress('0x5dbda2c3270377fa6b2552c8d09a51dcc67112ca');
const BILL_EXPIRED = getAddress('0x7a1234567890abcdef1234567890abcdef123456');
const BILL_MATURING = getAddress('0x9f1234567890abcdef1234567890abcdef123456');
const SPOOF_VAULT = getAddress('0x1111111111111111111111111111111111111111');
const MAX_UINT256_HEX = 'f'.repeat(64);

describe('Category 3A — Chain-480 Morpho ERC-4626 + Merkl v4 Builders', () => {
  it('enforces pinned Chain-480 Re7 vault allowlist and NEXT_PUBLIC_SAVE_WRITES_LIVE default false', () => {
    expect(isSaveWritesLive()).toBe(false);
    expect(isSaveWritesLive('false')).toBe(false);
    expect(isSaveWritesLive('true')).toBe(true);

    expect(isPinnedSaveVault(RE7_USDC_VAULT_480, 'USDC')).toBe(true);
    expect(isPinnedSaveVault(RE7_WLD_VAULT_480, 'WLD')).toBe(true);
    expect(isPinnedSaveVault(RE7_USDC_VAULT_480, 'WLD')).toBe(false);
    expect(isPinnedSaveVault(SPOOF_VAULT)).toBe(false);
    expect(() => assertPinnedSaveVault(SPOOF_VAULT, 'USDC')).toThrow(/allowlist/i);
  });

  it('encodes exact-amount approve(vault, exactAssets) + ERC4626.deposit — NEVER MAX_UINT256', () => {
    const exactAssets = BigInt(25_000_000); // 25 USDC
    const built = buildMorphoDepositOps({
      asset: 'USDC',
      exactAssets,
      receiver: WALLET,
      currentAllowance: BigInt(0),
    });

    expect(built.requiresApprove).toBe(true);
    expect(built.ops).toHaveLength(2);
    expect(built.ops[0].to).toBe(USDC_480);
    expect(built.ops[1].to).toBe(RE7_USDC_VAULT_480);
    expect(built.ops[0].data.toLowerCase()).not.toContain(MAX_UINT256_HEX);
    expect(built.ops[0].data.toLowerCase()).toContain(exactAssets.toString(16));

    // Skips ERC-20 approve when existing allowance suffices
    const noApprove = buildMorphoDepositOps({
      asset: 'USDC',
      exactAssets,
      receiver: WALLET,
      currentAllowance: BigInt(30_000_000),
    });
    expect(noApprove.requiresApprove).toBe(false);
    expect(noApprove.ops).toHaveLength(1);
    expect(noApprove.ops[0].to).toBe(RE7_USDC_VAULT_480);
  });

  it('encodes ERC4626 redeem & withdraw and blocks amounts above immediate liquidity', () => {
    const red = buildMorphoRedeemOps({
      asset: 'WLD',
      shares: BigInt('5000000000000000000'),
      owner: WALLET,
      maxRedeemShares: BigInt('5000000000000000000'),
    });
    expect(red.ops).toHaveLength(1);
    expect(red.ops[0].to).toBe(RE7_WLD_VAULT_480);
    expect(red.ops[0].data.startsWith('0xba087652')).toBe(true); // redeem(uint256,address,address)

    expect(() =>
      buildMorphoWithdrawOps({
        asset: 'USDC',
        assets: BigInt(50_000_000),
        owner: WALLET,
        maxWithdrawAssets: BigInt(10_000_000),
      }),
    ).toThrow(/liquid/i);
  });

  it('fetches Merkl v4 rewards with BigInt delta math and encodes Distributor.claim with cumulativeAmount', async () => {
    const proofHash = (`0x${'ab'.repeat(32)}`) as Hex;
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify([
          {
            chain: { id: 480 },
            rewards: [
              {
                token: { address: WLD_480, symbol: 'WLD', decimals: 18, chainId: 480 },
                amount: '1500000000000000000',
                claimed: '500000000000000000',
                proofs: [proofHash],
              },
            ],
          },
        ]),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const res = await fetchMerklRewards480(WALLET, mockFetch);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.rewards).toHaveLength(1);
    expect(res.rewards[0].claimableAmount).toBe(BigInt('1000000000000000000'));
    expect(res.rewards[0].cumulativeAmount).toBe(BigInt('1500000000000000000'));

    const claimOps = buildMerklClaimOps({ user: WALLET, rewards: res.rewards });
    expect(claimOps).toHaveLength(1);
    expect(claimOps[0].to).toBe(MERKL_DISTRIBUTOR_480);

    const errFetch = vi.fn(async () => new Response('down', { status: 503 })) as unknown as typeof fetch;
    const errRes = await fetchMerklRewards480(WALLET, errFetch);
    expect(errRes.ok).toBe(false);
  });

  it('uses Multicall3 aggregate3 read with sequential fallback and preserves queued vs liquid', async () => {
    const aggFailClient: ReadClientLike = {
      readContract: vi.fn(async ({ address, functionName }) => {
        if (address.toLowerCase() === MULTICALL3_ADDRESS_480.toLowerCase()) {
          throw new Error('multicall disabled');
        }
        if (functionName === 'balanceOf' && address.toLowerCase() === RE7_USDC_VAULT_480.toLowerCase()) {
          return BigInt(100_000_000);
        }
        if (functionName === 'convertToAssets' && address.toLowerCase() === RE7_USDC_VAULT_480.toLowerCase()) {
          return BigInt(100_000_000);
        }
        if (functionName === 'maxRedeem' && address.toLowerCase() === RE7_USDC_VAULT_480.toLowerCase()) {
          return BigInt(1_000_000); // 99% utilized!
        }
        if (functionName === 'maxWithdraw' && address.toLowerCase() === RE7_USDC_VAULT_480.toLowerCase()) {
          return BigInt(1_000_000);
        }
        if (functionName === 'totalAssets') return BigInt(500_000_000_000);
        return BigInt(0);
      }),
    };

    const pos = await readSaveVaultPositions(WALLET, { client: aggFailClient });
    expect(pos.ok).toBe(true);
    if (!pos.ok) throw new Error('expected positions');
    expect(pos.usedMulticall3).toBe(false);
    expect(pos.usdc.liquidityStatus).toBe('partially_queued');
    expect(pos.usdc.maxWithdrawAssets).toBe(BigInt(1_000_000));
    expect(pos.usdc.queuedAssets).toBe(BigInt(99_000_000));

    const totalFailClient: ReadClientLike = {
      readContract: vi.fn(async () => {
        throw new Error('rpc down');
      }),
    };
    const failPos = await readSaveVaultPositions(WALLET, { client: totalFailClient });
    expect(failPos.ok).toBe(false);
  });
});

describe('Category 3B — Sovereign 1-Tap Cash Out & Sweep (§9.1 Four Hard Laws)', () => {
  it('enforces EXIT_TRUST_GATE_EXEMPT, 99% utilization queue honesty, bill claim, 72h rescue + countdown, and Permit2 lockdown vs legacy ERC-20 distinction', async () => {
    expect(EXIT_TRUST_GATE_EXEMPT).toBe(true);
    const nowSec = 1_765_000_000;

    const client: ReadClientLike = {
      readContract: vi.fn(async ({ address, functionName, args }) => {
        if (address.toLowerCase() === MULTICALL3_ADDRESS_480.toLowerCase()) {
          throw new Error('force fallback verification');
        }
        const low = address.toLowerCase();
        // Morpho USDC: 100 USDC shares, only 1 USDC liquid (99% utilization)
        if (low === RE7_USDC_VAULT_480.toLowerCase()) {
          if (functionName === 'balanceOf') return BigInt(100_000_000);
          if (functionName === 'convertToAssets') return BigInt(100_000_000);
          if (functionName === 'maxRedeem') return BigInt(1_000_000);
          if (functionName === 'maxWithdraw') return BigInt(1_000_000);
          if (functionName === 'totalAssets') return BigInt(1_000_000_000);
        }
        if (low === RE7_WLD_VAULT_480.toLowerCase()) return BigInt(0);

        // Legacy ERC-20 allowance: non-zero cap to Re7 USDC Vault
        if (low === USDC_480.toLowerCase() && functionName === 'allowance') {
          const sp = String(args?.[1] ?? '').toLowerCase();
          if (sp === RE7_USDC_VAULT_480.toLowerCase()) return BigInt(25_000_000);
          return BigInt(0);
        }
        if (low === WLD_480.toLowerCase()) return BigInt(0);

        // Permit2 allowance(user, token, spender): active grant to TandaRouter
        if (low === PERMIT2.toLowerCase() && functionName === 'allowance') {
          const sp = String(args?.[2] ?? '').toLowerCase();
          if (sp === DEPLOY_STATE_480.router.toLowerCase()) {
            return [BigInt(50_000_000), nowSec + 120, 1] as const;
          }
          return [BigInt(0), 0, 0] as const;
        }

        // Settled bill with unclaimed payout for WALLET (seat 0)
        if (low === BILL_SETTLED.toLowerCase()) {
          if (functionName === 'owner') return WALLET;
          if (functionName === 'router') return DEPLOY_STATE_480.router;
          if (functionName === 'token') return USDC_480;
          if (functionName === 'escrowBalance') return BigInt(0);
          if (functionName === 'activeSeatCount') return BigInt(1);
          if (functionName === 'settlementInitiated') return true;
          if (functionName === 'expiresAt') return BigInt(0);
          if (functionName === 'MAX_HOLD') return BigInt(72 * 3600);
          if (functionName === 'seats') return [WALLET, BigInt(nowSec - 5000), true] as const;
          if (functionName === 'settlements' && args?.[0] === BigInt(0)) {
            return [BigInt(40_000_000), nowSec - 100, nowSec - 4000, BigInt(1), BigInt(1), BigInt(0), nowSec - 3700, false] as const;
          }
          throw new Error('no more settlements');
        }

        // >=72h expired uninitiated bill
        if (low === BILL_EXPIRED.toLowerCase()) {
          if (functionName === 'owner') return WALLET;
          if (functionName === 'router') return DEPLOY_STATE_480.router;
          if (functionName === 'token') return WLD_480;
          if (functionName === 'escrowBalance') return BigInt('2000000000000000000');
          if (functionName === 'activeSeatCount') return BigInt(1);
          if (functionName === 'settlementInitiated') return false;
          if (functionName === 'expiresAt') return BigInt(nowSec - 60);
          if (functionName === 'MAX_HOLD') return BigInt(72 * 3600);
          if (functionName === 'seats') return [WALLET, BigInt(nowSec - 300000), true] as const;
          throw new Error('no settlements');
        }

        // <72h maturing bill (must countdown, NEVER emit self-rescue tx)
        if (low === BILL_MATURING.toLowerCase()) {
          if (functionName === 'owner') return WALLET;
          if (functionName === 'router') return DEPLOY_STATE_480.router;
          if (functionName === 'token') return USDC_480;
          if (functionName === 'escrowBalance') return BigInt(15_000_000);
          if (functionName === 'activeSeatCount') return BigInt(1);
          if (functionName === 'settlementInitiated') return false;
          if (functionName === 'expiresAt') return BigInt(nowSec + 47 * 3600 + 15 * 60);
          if (functionName === 'MAX_HOLD') return BigInt(72 * 3600);
          if (functionName === 'seats') return [WALLET, BigInt(nowSec - 3600), true] as const;
          throw new Error('no settlements');
        }

        return BigInt(0);
      }),
    };

    const plan = await scanCashOutSweep({
      wallet: WALLET,
      billAddresses: [BILL_SETTLED, BILL_EXPIRED, BILL_MATURING],
      nowSec,
      client,
    });

    expect(plan.trustGateApplied).toBe(false);
    expect(plan.legs.some((l) => l.id === 'morpho-usdc' && l.summary.includes('Queued') && l.status === 'ready')).toBe(true);
    expect(plan.legs.some((l) => l.category === 'bill_claim' && l.status === 'ready')).toBe(true);
    expect(plan.legs.some((l) => l.category === 'bill_rescue' && l.status === 'ready')).toBe(true);
    const maturing = plan.legs.find((l) => l.status === 'maturing');
    expect(maturing).toBeDefined();
    expect(maturing!.op).toBeUndefined();
    expect(formatMaturationCountdown(maturing!.remainingSec!)).toBe('47h 15m');

    // Permit2 lockdown present + distinct from legacy ERC-20 approvals
    const p2Leg = plan.legs.find((l) => l.category === 'permit2_lockdown');
    expect(p2Leg?.op?.to).toBe(getAddress(PERMIT2));
    expect(p2Leg?.op?.data.startsWith(PERMIT2_LOCKDOWN_SELECTOR)).toBe(true);
    expect(plan.legacyErc20Approvals.some((a) => a.spender.toLowerCase() === RE7_USDC_VAULT_480.toLowerCase())).toBe(true);
    expect(plan.legacyDistinctionNote).toBe(LEGACY_ERC20_DISTINCTION_NOTE);

    // Multicall3 delegatecall envelope present alongside direct WriteOp[]
    expect(plan.multicall3Aggregate3Op?.to).toBe(MULTICALL3_ADDRESS_480);

    // Test sequential fallback execution when batch send rejects non-user error
    const sendSpy = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'simulation_failed', detail: 'batch unsupported' })
      .mockResolvedValue({ ok: true, hash: '0xabc' });
    const execRes = await executeCashOutSweep(plan, { send: sendSpy });
    expect(execRes.ok).toBe(true);
    expect(execRes.mode).toBe('sequential_fallback');
    expect(sendSpy).toHaveBeenCalledTimes(1 + plan.directOps.length);

    // Direct standalone helpers sanity
    const lockOp = buildPermit2LockdownOp([{ token: USDC_480, spender: DEPLOY_STATE_480.router }]);
    expect(lockOp.data.startsWith('0xcc53287f')).toBe(true);
    const legacyOp = buildLegacyErc20RevokeOp(USDC_480, RE7_USDC_VAULT_480);
    expect(legacyOp.to).toBe(USDC_480);
    expect(buildMulticall3Aggregate3Op([lockOp, legacyOp])?.to).toBe(MULTICALL3_ADDRESS_480);
  });
});

import { NextRequest } from 'next/server';
import { GET as getMerklRewardsRoute } from '@/app/api/merkl-rewards/route';

describe('ReserveDesk UI — No Stubs, Withdraw Flow & Honest Error vs 0.00', () => {
  beforeEach(() => {
    NAV.push.mockReset();
    NAV.sendOps.mockReset();
    NAV.rpcShouldFail = false;
    NAV.mockLiquidityRatio = 'liquid';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/morpho-save')) {
          return new Response(
            JSON.stringify({
              ok: true,
              rate: 'live',
              vaults: [
                { id: RE7_USDC_VAULT_480, assetSymbol: 'USDC', apy: 5.4, decimals: 6 },
                { id: RE7_WLD_VAULT_480, assetSymbol: 'WLD', apy: 2.1, decimals: 18 },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/merkl-rewards')) {
          return new Response(JSON.stringify({ ok: true, chainId: 480, rewards: [] }), { status: 200 });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('keeps deposit preview interactive without calling router.push(/create?view=save-deposit) and exposes wired Withdraw + Use Max', async () => {
    render(<ReserveDesk address={WALLET} />);

    // Wait for initial async effects
    await waitFor(() => expect(screen.getByTestId('save-dashboard')).toBeInTheDocument());

    // Deposit preview opens locally and NEVER pushes /create?view=save-deposit
    fireEvent.change(screen.getByTestId('save-amount-input'), { target: { value: '25.00' } });
    fireEvent.click(screen.getByTestId('save-deposit-cta'));
    expect(await screen.findByTestId('save-preview-receipt')).toBeInTheDocument();
    expect(NAV.push).not.toHaveBeenCalled();

    // Switch to Withdraw tab: has [USDC | WLD] toggle, numeric input, Use Max, liquidity note, Preview Withdraw CTA
    fireEvent.click(screen.getByTestId('save-tab-withdraw'));
    expect(screen.getByTestId('save-withdraw-token-usdc')).toBeInTheDocument();
    expect(screen.getByTestId('save-withdraw-token-wld')).toBeInTheDocument();
    expect(screen.getByTestId('save-withdraw-amount-input')).toBeInTheDocument();
    expect(screen.getByTestId('save-withdraw-max')).toBeInTheDocument();
    expect(screen.getByTestId('save-withdraw-liquidity')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('save-withdraw-token-wld'));
    fireEvent.change(screen.getByTestId('save-withdraw-amount-input'), { target: { value: '1.5' } });
    fireEvent.click(screen.getByTestId('save-withdraw-cta'));
    expect(await screen.findByTestId('save-withdraw-preview-receipt')).toBeInTheDocument();
    expect(screen.getByTestId('save-withdraw-preview-receipt').textContent).toContain('Re7 WLD');
    expect(NAV.push).not.toHaveBeenCalled();

    // Switch to Claim tab: preview works and NEVER pushes /create?view=save-claim
    fireEvent.click(screen.getByTestId('save-tab-claim'));
    fireEvent.click(screen.getByTestId('save-claim-cta'));
    expect(await screen.findByTestId('save-claim-preview-receipt')).toBeInTheDocument();
    expect(NAV.push).not.toHaveBeenCalled();

    // Sovereign sweep drawer mounted cleanly
    expect(screen.getByTestId('save-sovereign-sweep')).toBeInTheDocument();
  });

  it('distinguishes Chain-480 RPC failure from 0.00 balance and surfaces Retry sync', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/morpho-save')) {
          return new Response(
            JSON.stringify({
              ok: true,
              rate: 'live',
              vaults: [
                { id: RE7_USDC_VAULT_480, assetSymbol: 'USDC', apy: 5.4, decimals: 6 },
                { id: RE7_WLD_VAULT_480, assetSymbol: 'WLD', apy: 2.1, decimals: 18 },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/merkl-rewards')) {
          return new Response(JSON.stringify({ ok: false, error: 'merkl unavailable' }), { status: 502 });
        }
        if (init?.method === 'POST') {
          return new Response('rpc error', { status: 500 });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }),
    );

    render(<ReserveDesk address={WALLET} />);

    expect(await screen.findByTestId('save-retry-read')).toBeInTheDocument();
    expect(screen.getByTestId('save-wallet-error')).toBeInTheDocument();
    expect(screen.getByTestId('save-morpho-earnings').textContent).not.toContain('0.00 USDC · 0.00 WLD');
  });

  it('CSP-safe /api/merkl-rewards route rejects invalid addresses (400) and serializes claimable rewards (200)', async () => {
    const badReq = new NextRequest('http://localhost/api/merkl-rewards?address=not-a-wallet');
    const badRes = await getMerklRewardsRoute(badReq);
    expect(badRes.status).toBe(400);

    const proofHash = (`0x${'cd'.repeat(32)}`) as Hex;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify([
            {
              chain: { id: 480 },
              rewards: [
                {
                  token: { address: WLD_480, symbol: 'WLD', decimals: 18, chainId: 480 },
                  amount: '2000000000000000000',
                  claimed: '500000000000000000',
                  proofs: [proofHash],
                },
              ],
            },
          ]),
          { status: 200 },
        ),
      ),
    );

    const okReq = new NextRequest(`http://localhost/api/merkl-rewards?address=${WALLET}`);
    const okRes = await getMerklRewardsRoute(okReq);
    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as {
      ok: boolean;
      rewards: Array<{ claimableAmount: string; symbol: string }>;
    };
    expect(json.ok).toBe(true);
    expect(json.rewards).toHaveLength(1);
    expect(json.rewards[0].claimableAmount).toBe('1500000000000000000');
  });
});

describe('Wave V1-C — portal-safe hybrid browser writes + sovereign auto-fill (t_9d121052)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    delete process.env.NEXT_PUBLIC_SAVE_BROWSER_WRITES_LIVE;
  });

  const vaultFeed = () =>
    new Response(
      JSON.stringify({
        ok: true,
        rate: 'live',
        vaults: [
          { id: RE7_USDC_VAULT_480, assetSymbol: 'USDC', apy: 5.4, decimals: 6 },
          { id: RE7_WLD_VAULT_480, assetSymbol: 'WLD', apy: 2.1, decimals: 18 },
        ],
      }),
      { status: 200 },
    );

  it('gating matrix: MiniKit protection holds; browser lane needs injected wallet + env flag not "false"', () => {
    // jsdom baseline: no window.MiniKit, no window.ethereum
    expect(isInsideWorldAppMiniKit()).toBe(false);
    expect(isBrowserWritesReady()).toBe(false);

    // injected EIP-1193 wallet flips the lane on
    vi.stubGlobal('ethereum', { request: vi.fn(async () => null) });
    expect(isBrowserWritesReady()).toBe(true);

    // inside World App MiniKit the browser lane stays OFF even with a wallet
    (globalThis as Record<string, unknown>).MiniKit = { isInstalled: () => true };
    expect(isInsideWorldAppMiniKit()).toBe(true);
    expect(isBrowserWritesReady()).toBe(false);

    // env kill-switch disables the lane outside MiniKit too
    delete (globalThis as Record<string, unknown>).MiniKit;
    process.env.NEXT_PUBLIC_SAVE_BROWSER_WRITES_LIVE = 'false';
    expect(isBrowserWritesReady()).toBe(false);
    delete process.env.NEXT_PUBLIC_SAVE_BROWSER_WRITES_LIVE;
    expect(isBrowserWritesReady()).toBe(true);
  });

  it('executeSaveOpsViaBrowserWallet verifies chain 0x1e0 before value and sends exact approve + deposit (never MAX_UINT256)', async () => {
    const calls: Array<{ method: string; params?: unknown[] }> = [];
    vi.stubGlobal(
      'ethereum',
      {
        request: vi.fn(async (args: { method: string; params?: unknown[] }) => {
          calls.push(args);
          if (args.method === 'eth_requestAccounts') return [WALLET];
          if (args.method === 'eth_chainId') return '0x1e0';
          if (args.method === 'eth_sendTransaction') return `0x${'ab'.repeat(32)}`;
          if (args.method === 'eth_getTransactionReceipt') return { status: '0x1' };
          return null;
        }),
      },
    );

    const acct = await resolveBrowserWalletAccount();
    expect(acct.ok).toBe(true);

    const built = buildMorphoDepositOps({
      asset: 'USDC',
      exactAssets: BigInt(25_000_000),
      receiver: WALLET,
      currentAllowance: null,
    });
    expect(built.requiresApprove).toBe(true);
    expect(built.ops).toHaveLength(2);

    const res = await executeSaveOpsViaBrowserWallet({ ops: built.ops, from: WALLET });
    expect(res.ok).toBe(true);

    const methods = calls.map((c) => c.method);
    expect(methods).toContain('wallet_switchEthereumChain');
    expect(methods.indexOf('wallet_switchEthereumChain')).toBeLessThan(
      methods.indexOf('eth_sendTransaction'),
    );
    expect(methods.filter((m) => m === 'eth_sendTransaction')).toHaveLength(2);

    const sentData = calls
      .filter((c) => c.method === 'eth_sendTransaction')
      .flatMap((c) => (c.params as Array<{ data: string }>).map((p) => p.data));
    expect(sentData.some((d) => d.includes('f'.repeat(64)))).toBe(false);
  });

  it('wrong chain refuses to move value', async () => {
    vi.stubGlobal(
      'ethereum',
      {
        request: vi.fn(async (args: { method: string }) => {
          if (args.method === 'eth_chainId') return '0x1';
          return null;
        }),
      },
    );
    const res = await executeSaveOpsViaBrowserWallet({
      ops: [{ to: RE7_USDC_VAULT_480, data: '0xdeadbeef' }],
      from: WALLET,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('wrong_chain');
  });

  it('sovereign auto-fill renders checked claimable/refundable checkboxes and excludes refunded', async () => {
    const billsUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/bills-for')) {
          billsUrls.push(url);
          return new Response(
            JSON.stringify({
              address: WALLET,
              count: 3,
              via: 'local',
              bills: [
                { bill_id: BILL_SETTLED, status: 'executed', amount_units: 500, tx_hash: null, token: 'USDC' },
                { bill_id: BILL_EXPIRED, status: 'initiated', amount_units: 250, tx_hash: null, token: 'USDC' },
                { bill_id: '0x9999999999999999999999999999999999999999', status: 'refunded', amount_units: 100, tx_hash: null, token: 'USDC' },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/morpho-save')) return vaultFeed();
        if (url.includes('/api/merkl-rewards')) {
          return new Response(JSON.stringify({ ok: true, chainId: 480, rewards: [] }), { status: 200 });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }),
    );

    render(<ReserveDesk address={WALLET} />);
    await waitFor(() => expect(screen.getByTestId('save-dashboard')).toBeInTheDocument());

    await waitFor(() => {
      const boxes = screen
        .getByTestId('save-sweep-auto-bills')
        .querySelectorAll('input[type="checkbox"]');
      expect(boxes).toHaveLength(2);
    });
    expect(
      screen.getByTestId(`save-sweep-auto-bill-${BILL_SETTLED.slice(0, 10)}`),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(`save-sweep-auto-bill-${BILL_EXPIRED.slice(0, 10)}`),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('save-sweep-auto-empty')).not.toBeInTheDocument();
    expect(billsUrls[0]).toContain('live=1');

    // custom 0x lives in a collapsed-by-default details
    const custom = screen.getByTestId('save-sweep-custom-bills') as HTMLDetailsElement;
    expect(custom.open).toBe(false);
  });

  it('empty bill trail shows the 0-unclaimed-escrow-bills state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/bills-for')) {
          return new Response(
            JSON.stringify({ address: WALLET, count: 0, via: 'local', bills: [] }),
            { status: 200 },
          );
        }
        if (url.includes('/api/morpho-save')) return vaultFeed();
        if (url.includes('/api/merkl-rewards')) {
          return new Response(JSON.stringify({ ok: true, chainId: 480, rewards: [] }), { status: 200 });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }),
    );

    render(<ReserveDesk address={WALLET} />);
    await waitFor(() => expect(screen.getByTestId('save-dashboard')).toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByTestId('save-sweep-auto-empty')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('save-sweep-auto-empty').textContent).toContain(
      '0 unclaimed escrow bills',
    );
  });
});

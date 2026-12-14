// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { getAddress } from 'viem';

const MOCKS = vi.hoisted(() => ({
  tokenAddr: '0x2cFc85d8E48F8EAB294be644d9E25C3030863003',
  tokenDelayMs: 0,
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: MOCKS.push }),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => ({
    status: 'authenticated',
    data: { user: { walletAddress: '0xb3d6c7745d84bcd845dbbc996994fe698dd171f8' } },
  }),
}));

vi.mock('@/components/TxLane', () => ({
  BILL_SELECTORS: {},
  billActionData: vi.fn(),
  billHistoryLogs: vi.fn(async () => []),
  fundEscrowBatch: vi.fn(),
  sendOps: vi.fn(),
}));

vi.mock('@/lib/billTokenHydration', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/billTokenHydration')>();
  return {
    ...actual,
    hydrateBillTokenAddress: vi.fn(async () => {
      if (MOCKS.tokenDelayMs > 0) {
        await new Promise((r) => setTimeout(r, MOCKS.tokenDelayMs));
      }
      return MOCKS.tokenAddr ? getAddress(MOCKS.tokenAddr) : null;
    }),
  };
});

import { BillScreen } from '@/components/BillScreen';
import { DEPLOY_STATE_480 } from '@/config/deployState';
import { resolveBillTokenPresentation } from '@/lib/billTokenHydration';

const BILL = '0xdbe352ea759e53f4ef93041799b8cec4907cc31d';

describe('Category 3C — BillScreen WLD token() hydration bugfix', () => {
  beforeEach(() => {
    MOCKS.tokenAddr = DEPLOY_STATE_480.wld;
    MOCKS.tokenDelayMs = 0;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('resolveBillTokenPresentation never brands loading WLD bills as USDC before hydration', () => {
    const loading = resolveBillTokenPresentation({ status: null, hydratedToken: null });
    expect(loading.sym).toBe('Escrow');
    expect(loading.isHydratingToken).toBe(true);

    const hydratedWld = resolveBillTokenPresentation({
      status: null,
      hydratedToken: getAddress(DEPLOY_STATE_480.wld),
    });
    expect(hydratedWld.sym).toBe('WLD');
    expect(hydratedWld.dec).toBe(18);
    expect(hydratedWld.isHydratingToken).toBe(false);

    // Legacy loaded status without token keeps USDC default
    const legacy = resolveBillTokenPresentation({
      status: { token: null, decimals: null },
      hydratedToken: null,
    });
    expect(legacy.sym).toBe('USDC');
    expect(legacy.dec).toBe(6);
  });

  it('BillScreen hydrates WLD from direct on-chain token() even when /api/bill-status omits token or degrades', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/bill-status')) {
          // Simulate degraded oracle while direct client token() returns WLD_480
          return new Response(JSON.stringify({ degraded: true }), { status: 503 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<BillScreen billId={BILL} />);

    // Before hydration resolves or immediately upon hydration, never renders "USDC bill receipt"
    await waitFor(() => {
      expect(screen.getByTestId('bill-title').textContent).toBe('WLD bill receipt');
    });
  });

  it('BillScreen preserves "USDC bill receipt" for legacy status payloads with no token field when token() yields USDC', async () => {
    MOCKS.tokenAddr = DEPLOY_STATE_480.usdc;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/bill-status')) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: 'funded',
              amount_units: '25000000',
              settled_units: 0,
              initiated: false,
              executable: false,
              refundable: false,
              claimable: false,
              active_seats: 2,
              seat_wallets: [
                '0xb3d6c7745d84bcd845dbbc996994fe698dd171f8',
                '0x1111111111111111111111111111111111111111',
              ],
              as_of_block: 100,
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<BillScreen billId={BILL} />);
    await waitFor(() => {
      expect(screen.getByTestId('bill-title').textContent).toBe('USDC bill receipt');
    });
  });
});

// PHASE 2A write-lane verification for World Chain Mainnet (480):
// confirms confirm/execute/claim/refund ride the static router while the
// two owner-only clone verbs not yet in router ABI (addExpense,
// initiateSettlement) execute cleanly via the static factory.callBill
// forwarder instead of returning null / error.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAddress } from 'viem';

const BILL = getAddress('0xc0901cFD785c31DCB7c4f93620f46EAd11910222');

afterEach(() => {
  delete process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
  vi.resetModules();
});

describe('routerWrite Mainnet 480 verb coverage', () => {
  it('routes lifecycle verbs to router and unblocks addExpense/initiateSettlement via factory callBill', async () => {
    process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = '480';
    vi.resetModules();

    const { DEPLOY_STATE_480 } = await import('@/config/deployState');
    const { activeLane, laneAction } = await import('@/lib/routerWrite');

    expect(activeLane()).toBe('router');

    for (const fn of ['confirmSettlement', 'executeSettlement', 'claimSettlement', 'refundSettlement'] as const) {
      const res = laneAction(BILL, fn, BigInt(0));
      expect(res.ops).not.toBeNull();
      expect(res.lane).toBe('router');
      expect(res.ops![0].to.toLowerCase()).toBe(DEPLOY_STATE_480.router.toLowerCase());
    }

    const addRes = laneAction(BILL, 'addExpense', BigInt(250000));
    expect(addRes.lane).toBe('factory');
    expect(addRes.ops).not.toBeNull();
    expect(addRes.ops![0].to.toLowerCase()).toBe(DEPLOY_STATE_480.factory.toLowerCase());

    const initRes = laneAction(BILL, 'initiateSettlement');
    expect(initRes.lane).toBe('factory');
    expect(initRes.ops).not.toBeNull();
    expect(initRes.ops![0].to.toLowerCase()).toBe(DEPLOY_STATE_480.factory.toLowerCase());
  });
});

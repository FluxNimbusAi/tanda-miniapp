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

  it('routes factory-era Chain 480 clones (bill.router == 0x0 or null) through factory.callBill instead of ForeignRouter', async () => {
    process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = '480';
    vi.resetModules();

    const { DEPLOY_STATE_480 } = await import('@/config/deployState');
    const { laneAction, laneDeposit, laneRefundExpired } = await import('@/lib/routerWrite');

    const ZERO_ROUTER = '0x0000000000000000000000000000000000000000';
    for (const r of [ZERO_ROUTER, null]) {
      for (const fn of ['confirmSettlement', 'executeSettlement', 'claimSettlement', 'refundSettlement'] as const) {
        const res = laneAction(BILL, fn, BigInt(0), r);
        expect(res.lane).toBe('factory');
        expect(res.ops).not.toBeNull();
        expect(res.ops![0].to.toLowerCase()).toBe(DEPLOY_STATE_480.factory.toLowerCase());
      }
      const dep = laneDeposit({
        bill: BILL,
        token: DEPLOY_STATE_480.usdc,
        amount: BigInt(200000),
        permit2Allowance: BigInt(0),
        nowSec: 1800000000,
        billRouter: r,
      });
      expect(dep.lane).toBe('factory');
      expect(dep.ops[dep.ops.length - 1].to.toLowerCase()).toBe(DEPLOY_STATE_480.factory.toLowerCase());

      const esc = laneRefundExpired(BILL, r);
      expect(esc.to.toLowerCase()).toBe(DEPLOY_STATE_480.factory.toLowerCase());
    }

    // Explicitly router-bound clone still rides TandaRouter
    const rBound = laneAction(BILL, 'executeSettlement', BigInt(0), DEPLOY_STATE_480.router);
    expect(rBound.lane).toBe('router');
    expect(rBound.ops![0].to.toLowerCase()).toBe(DEPLOY_STATE_480.router.toLowerCase());
  });
});

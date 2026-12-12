// @vitest-environment node
// SHIP 3a golden: mainnet write legs ride the whitelisted Router pass-through
// (TandaRouterV2 L92-120); rehearsal lane + unknown sigs stay factory/null.
import { describe, it, expect } from 'vitest';
import { toFunctionSelector, type Address } from 'viem';
import { routerOpData, ROUTER } from '../hooks';

const BILL = '0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f' as Address;
const ARGS = '0x' + '00'.repeat(31) + '03';

describe('routerOpData — whitelisted Router pass-through (SHIP 3a)', () => {
  it('claim routes to ROUTER with claim(address,uint256) selector + padded clone', () => {
    const op = routerOpData(BILL, 'claimSettlement(uint256)', ARGS, true);
    expect(op).not.toBeNull();
    expect(op!.to).toBe(ROUTER);
    expect(op!.data.startsWith(toFunctionSelector('claim(address,uint256)'))).toBe(true);
    expect(op!.data).toContain(BILL.slice(2).toLowerCase());
  });
  it('all seven post-create sigs map; unknown sig returns null', () => {
    for (const sig of [
      'confirmSettlement(uint256)',
      'executeSettlement(uint256)',
      'claimSettlement(uint256)',
      'refundSettlement(uint256)',
      'addExpense(uint256)',
      'initiateSettlement()',
      'refundExpired()',
    ]) {
      expect(routerOpData(BILL, sig, sig.endsWith('(uint256)') ? ARGS : '', true)).not.toBeNull();
    }
    expect(routerOpData(BILL, 'bogus()', '', true)).toBeNull();
  });
  it('rehearsal lane (mainnet=false) returns null — factory forwarder unchanged', () => {
    expect(routerOpData(BILL, 'claimSettlement(uint256)', ARGS, false)).toBeNull();
  });
  it('ROUTER is the whitelisted Portal entrypoint 0x720f…a0b6', () => {
    expect(ROUTER.toLowerCase()).toBe('0x720febe8d0856ac74f2c191e4a3ee6130faea0b6');
  });
});
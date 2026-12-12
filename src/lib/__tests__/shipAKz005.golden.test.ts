// @vitest-environment node
// SHIP A (KZ-005) golden: audited-AA delegate clearing + registry veto label honesty.
import { describe, it, expect } from 'vitest';
import { delegationAuditedClear } from '../multichainTrustEngine';
import { WTS_AUDITED_DELEGATES } from '../wtsSeedSync';

const AMBIRE = '5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d';
const CALIBUR = '000000009b1daf20d8c6d0a44e162d11f9b8f00';

describe('delegationAuditedClear — KZ-005 audited AA whitelist', () => {
  it('all-audited delegates clear the penalty', () => {
    expect(delegationAuditedClear([AMBIRE, CALIBUR])).toBe(true);
  });
  it('one unknown delegate keeps the elevated warning', () => {
    expect(delegationAuditedClear([AMBIRE, 'dead'.repeat(10)])).toBe(false);
  });
  it('null delegate target keeps the warning', () => {
    expect(delegationAuditedClear([null])).toBe(false);
  });
  it('empty delegation set is not a clear', () => {
    expect(delegationAuditedClear([])).toBe(false);
  });
  it('whitelist carries the four sourced audited implementations', () => {
    for (const a of [AMBIRE, CALIBUR, '69007702764179f14f51cdce752f4f775d74e139', '63c0c19a282a1b52b07dd5a65b58948a07dae32b']) {
      expect(WTS_AUDITED_DELEGATES.has('0x' + a)).toBe(true);
    }
  });
});
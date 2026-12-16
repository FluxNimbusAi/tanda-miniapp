// PHASE 2A §3.5 formatUnits sweep — the single canonical formatter's law:
// 1. bill.decimals > frozen token pin > USDC default (never a wild guess).
// 2. 6-dec outputs are BYTE-IDENTICAL to the retired `/1e6` sites (the sweep
//    changes the math, not the display contract — merged goldens stay green).
// 3. 18-dec WLD formats exact: 0.1 WLD never renders as a dust float.
// 4. Trimming obeys the dot-guard law (100 -> 100, never 1).
import { describe, expect, it } from 'vitest';

import {
  amountPattern,
  asUnits,
  billDecimals,
  billTokenLabel,
  fixedAmount,
  parseTokenAmount,
  tokenAmount,
  tokenValue,
  trimmedAmount,
} from '@/lib/tokenFormat';
import { USDC_480, WLD_480 } from '@/config/router2a';

describe('decimals resolution (bill.decimals is the source of truth)', () => {
  it('explicit decimals field wins over the token pin', () => {
    expect(billDecimals({ decimals: 18, token: USDC_480.address })).toBe(18);
  });
  it('known token address -> frozen pin (USDC 6, WLD 18)', () => {
    expect(billDecimals({ token: WLD_480.address })).toBe(18);
    expect(billDecimals({ token: USDC_480.address })).toBe(6);
    expect(billDecimals({ token: WLD_480.address.toLowerCase() })).toBe(18);
  });
  it('unknown / missing -> USDC default 6 (legacy single-token app, never 18)', () => {
    expect(billDecimals(null)).toBe(6);
    expect(billDecimals({})).toBe(6);
    expect(billDecimals({ token: '0xdead' })).toBe(6);
    expect(billDecimals({ token: 'not-an-address' })).toBe(6);
  });
  it('label follows the token: WLD / USDC', () => {
    expect(billTokenLabel({ token: WLD_480.address })).toBe('WLD');
    expect(billTokenLabel({ token: USDC_480.address })).toBe('USDC');
    expect(billTokenLabel(null)).toBe('USDC');
  });
});

describe('USDC parity — every retired /1e6 site reproduces byte-exact', () => {
  it('2-decimal headline math unchanged', () => {
    expect(fixedAmount('3000000', 6, 2)).toBe('3.00');
    expect(fixedAmount(25000000, 6, 2)).toBe('25.00');
    expect(fixedAmount('12500000', 6, 2)).toBe('12.50');
  });
  it('6-decimal detail lines unchanged (invite panel / draft shape)', () => {
    expect(fixedAmount(BigInt(100000000), 6, 6)).toBe('100.000000'); // m6SplitAgain pin
    expect(tokenAmount(BigInt(100000000), 6)).toBe('100');
  });
  it('integer-vs-fraction OG-card law unchanged: 12.500000 -> 12.5, 100 -> 100', () => {
    expect(trimmedAmount(BigInt(12500000), 6)).toBe('12.5');
    expect(trimmedAmount(BigInt(100000000), 6)).toBe('100');
    expect(trimmedAmount(BigInt(1), 6)).toBe('0.000001');
  });
});

describe('WLD 18-dec lane (opt-in token bill)', () => {
  it('formats exact, no float dust: 0.51 WLD, 0.1 WLD, 51e16 units', () => {
    expect(fixedAmount(BigInt(510000000000000000), 18, 2)).toBe('0.51');
    expect(tokenAmount('100000000000000000', 18)).toBe('0.1');
    expect(trimmedAmount(BigInt(1000000000000000000), 18)).toBe('1');
  });
  it('O3-N1a diagnostic safeguard: 10000.05 WLD + founder Re7 vault position stay exact (18-dec, no float drift)', () => {
    // Live Chain-480 read-only diagnostic (drpc, chainId 480, 2026-12-16) against
    // morphoSaveWrite's pinned Re7 WLD vault 0x348831b46876d3dF2Db98BdEc5E3B4083329Ab9f:
    //   balanceOf(founder 0xb3d6c7745d84bcd845dbbc996994fe698dd171f8) = 9998531212584344222823 shares
    //   convertToAssets(shares) = 10000051507530890257263 -> 10000.051507530890257263 WLD
    // The canonical 10000.05 WLD and the founder's exact on-chain position must
    // format decimal-exact — no Number()/1e6 float drift past 2^53.
    expect(tokenAmount(BigInt('10000050000000000000000'), 18)).toBe('10000.05');
    expect(tokenAmount(BigInt('10000051507530890257263'), 18)).toBe('10000.051507530890257263');
    expect(fixedAmount(BigInt('10000050000000000000000'), 18, 2)).toBe('10000.05');
    expect(parseTokenAmount('10000.05', 18)).toBe(BigInt('10000050000000000000000'));
  });
  it('parses user input at 18 decimals', () => {
    expect(parseTokenAmount('1.5', 18)).toBe(BigInt(1500000000000000000));
    expect(parseTokenAmount('0.000000000000000001', 18)).toBe(BigInt(1));
    expect(parseTokenAmount('1.0000000000000000001', 18)).toBeNull(); // 19 dp throws -> null
    expect(parseTokenAmount('abc', 18)).toBeNull();
  });
  it('input pattern scales with the token: 6 dp gate vs 18 dp gate', () => {
    expect(amountPattern(6).test('25.1234567')).toBe(false);
    expect(amountPattern(6).test('25.123456')).toBe(true);
    expect(amountPattern(18).test('25.1234567')).toBe(true);
    expect(amountPattern(18).test('25.1234567890123456789')).toBe(false);
    expect(amountPattern(18).test('25')).toBe(true);
  });
});

describe('fail-closed hygiene', () => {
  it('asUnits tolerates wire shapes, rejects garbage', () => {
    expect(asUnits('25000000')).toBe(BigInt(25000000));
    expect(asUnits('25.0')).toBe(BigInt(25)); // decimal-string rows (Number() legacy parity)
    expect(asUnits(25)).toBe(BigInt(25));
    expect(asUnits(null)).toBeNull();
    expect(asUnits(undefined)).toBeNull();
    expect(asUnits('')).toBeNull();
    expect(asUnits('—')).toBeNull();
    expect(asUnits(NaN)).toBeNull();
  });
  it('null/unknown rows render the fallback, never NaN', () => {
    expect(fixedAmount(null, 6, 2, '0.00')).toBe('0.00');
    expect(fixedAmount('junk', 6, 2)).toBe('—');
    expect(trimmedAmount(null)).toBe('—');
    expect(tokenValue('junk')).toBeNull();
  });
  it('large WLD sums stay exact past 2^53 (the old Number()/1e6 class of loss)', () => {
    const huge = BigInt('1234567890123456789012345678'); // > 2^72 base units (STRING — number args > 2^53 lose precision at parse)
    expect(tokenAmount(huge, 18)).toBe('1234567890.123456789012345678');
  });
});

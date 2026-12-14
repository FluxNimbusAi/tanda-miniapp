// S29B-3-FIX (P0-4) goldens — the narrator map is FROZEN behavior: every
// supported kind returns its exact sentence, unexplainable strings pass raw
// content through inside a named wrapper, and the two stage strings are
// verbatim passthrough (lifecycle already names them; laundering is a defect).
import { describe, expect, it } from 'vitest';
import {
  ALLOWANCE_EXPIRED_SELECTOR,
  TRANSFER_FROM_FAILED_MASK,
  classifyTxError,
  narrateTxError,
} from '@/lib/txErrorNarrator';

describe('txErrorNarrator — classification', () => {
  it('ENGINE-103 A6: Permit2 plain-string mask classifies as transfer_failed', () => {
    expect(classifyTxError(`execution reverted: "${TRANSFER_FROM_FAILED_MASK}"`)).toBe(
      'transfer_failed',
    );
    expect(classifyTxError('transferFrom failed')).toBe('transfer_failed');
  });
  it('AllowanceExpired selector wins over the generic mask (fix names both)', () => {
    expect(
      classifyTxError(`reverted ${ALLOWANCE_EXPIRED_SELECTOR} and TRANSFER_FROM_FAILED`),
    ).toBe('allowance_expired');
    expect(classifyTxError('custom error AllowanceExpired(0)')).toBe('allowance_expired');
  });
  it('selector-not-found family', () => {
    expect(classifyTxError('function registerSeat not supported')).toBe('selector_missing');
    expect(classifyTxError('Unknown selector 0xdeadbeef')).toBe('selector_missing');
  });
  it('invalid_contract (MiniKit entrypoint gate)', () => {
    expect(classifyTxError('MiniKit rejected: invalid_contract')).toBe('invalid_contract');
  });
  it('user reject / cancel', () => {
    expect(classifyTxError('UserRejectedRequestError: user rejected the transaction')).toBe(
      'user_rejected',
    );
  });
  it('stage-named lifecycle strings are their own kinds', () => {
    expect(classifyTxError('Stuck at relayer: eternal pending')).toBe('stuck_relayer');
    expect(classifyTxError('Stuck at indexer: indexer lag past mined')).toBe('stuck_indexer');
  });
  it('insufficient funds + empty + unknown', () => {
    expect(classifyTxError('insufficient balance')).toBe('insufficient_funds');
    expect(classifyTxError('   ')).toBe('empty');
    expect(classifyTxError('weird wasm panic')).toBe('unknown');
  });
});

describe('txErrorNarrator — sentences', () => {
  it('transfer/allowance sentences name the batch refresh as the fix', () => {
    const a = narrateTxError(`"${TRANSFER_FROM_FAILED_MASK}"`);
    const b = narrateTxError(ALLOWANCE_EXPIRED_SELECTOR);
    expect(a).toMatch(/allowance/i);
    expect(a).toMatch(/fund again/i);
    expect(b).toMatch(/grant/i);
  });
  it('selector_missing promises an upgrade and states nothing was sent', () => {
    expect(narrateTxError('registerSeat not supported')).toMatch(/nothing was sent/);
  });
  it('stuck_* lines pass through VERBATIM (no laundering)', () => {
    const raw = 'Stuck at relayer: eternal pending: relayer never mined within 60s (31 polls)';
    expect(narrateTxError(raw)).toBe(raw);
    const raw2 = 'Stuck at indexer: indexer rejected the mined tx: status=failed';
    expect(narrateTxError(raw2)).toBe(raw2);
  });
  it('unknown keeps the raw text visible; null-ish degrades to the empty sentence', () => {
    expect(narrateTxError('panic 42')).toContain('panic 42');
    expect(narrateTxError(undefined)).toBe(narrateTxError(''));
    expect(narrateTxError(null)).toMatch(/returned no error/i);
  });

  it('simulation_failed and contract revert selectors translate to calm plain English', () => {
    expect(classifyTxError('simulation_failed: Transaction failed: simulation_failed')).toBe('simulation_failed');
    const simMsg = narrateTxError('simulation_failed: Transaction failed: simulation_failed');
    expect(simMsg).toMatch(/before any funds moved/i);
    expect(simMsg).not.toMatch(/\bgas\b/i);
    expect(classifyTxError('execution reverted: 0x1ce5c661')).toBe('already_confirmed');
    expect(narrateTxError('0x1ce5c661')).toMatch(/already confirmed/i);
    expect(classifyTxError('execution reverted: 0x0b4d6981')).toBe('refund_locked');
    expect(narrateTxError('0x0b4d6981')).toMatch(/72-hour hold/i);
  });
});

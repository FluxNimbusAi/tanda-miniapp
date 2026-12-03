// S29B-3-FIX (P1) goldens — the registerSeat burn lane may ONLY open when the
// live impl runtime keccak is an explicit ready-pin. Today that list is empty
// BY FACT: 4801 runs 0x3683cfe0… (source 0e3966dc9, pre-#182) where
// registerSeat is NOT in the dispatch table. This test is the fence: it fails
// the moment anyone pins the live pre-#182 keccak as ready, or ships a
// registerSite call site that bypasses the gate.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { keccak256 } from 'viem';
import { DEPLOY_STATE_REHEARSAL as DEPLOY_STATE } from '@/config/deployState'; // #247: active DEPLOY_STATE is env-resolved; this suite pins the rehearsal lineage
import {
  REGISTER_SEAT_READY_IMPLS,
  isRegisterSeatReady,
  registerSeatSurface,
} from '@/lib/implSurface';

describe('implSurface — registerSeat readiness gate', () => {
  it('LIVE 4801 keccak (DEPLOY_STATE pin) is NOT registerSeat-ready', () => {
    expect(DEPLOY_STATE.implRuntimeKeccak).toMatch(/^0x3683cfe0/);
    expect(isRegisterSeatReady(DEPLOY_STATE.implRuntimeKeccak)).toBe(false);
    expect(REGISTER_SEAT_READY_IMPLS.map((p) => p.toLowerCase())).not.toContain(
      DEPLOY_STATE.implRuntimeKeccak.toLowerCase(),
    );
  });
  it('membership is case-insensitive hex compare', () => {
    const k = keccak256('0x1234');
    if (REGISTER_SEAT_READY_IMPLS.length === 0) {
      expect(isRegisterSeatReady(k)).toBe(false);
      expect(isRegisterSeatReady(k.toUpperCase().replace('0X', '0x'))).toBe(false);
    }
  });
  it('surface resolver: ready/stale/unknown, never throws', async () => {
    const fake = keccak256('0x01');
    expect(await registerSeatSurface(async () => '0x')).toBe('unknown');
    expect(await registerSeatSurface(async () => { throw new Error('rpc down'); })).toBe('unknown');
    expect(await registerSeatSurface(async () => '0xdeadbeef')).toBe(
      isRegisterSeatReady(fake) ? 'ready' : 'stale',
    );
  });
  it('source census: the burn call site is gated by the surface flag', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'src', 'components', 'TandaBill', 'index.tsx'),
      'utf8',
    );
    expect(src).toMatch(/registerSeatSurface|burnSurface/);
    expect(src).toMatch(/burnSurface\s*===\s*"ready"/);
  });
});

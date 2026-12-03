import { describe, expect, it } from 'vitest';

import { DEPLOY_STATE, DEPLOY_STATE_480, DEPLOY_STATE_REHEARSAL } from '../deployState';
import { TANDA } from '../tanda';

// UGLY-3 goldens (Flux ruling 2026-11-24): the app defaults must never drift
// from the signed deploy state again. Anchor values recomputed live from
// World Chain Sepolia 4801 on 2026-11-24 (Nimbus; keccak==DEPLOY_STATE lineage).
describe('config single-source — DEPLOY_STATE (UGLY-3)', () => {
  it('defaults to the V3 canonical factory/impl pair', () => {
    expect(TANDA.factory).toBe(DEPLOY_STATE.factory);
    expect(TANDA.implementation).toBe(DEPLOY_STATE.implementation);
    expect(TANDA.factory.toLowerCase()).toBe(
      '0x010872d47bd7bb001037577a15d090556bfd24c3',
    );
    expect(TANDA.implementation.toLowerCase()).toBe(
      '0xd0cc3595679a36b64c860568217b623605980e6a',
    );
  });

  it('pins the live-verified impl runtime keccak + size', () => {
    // #247: DEPLOY_STATE is now the ACTIVE lane (env-resolved); the rehearsal
    // lineage fields (keccak/bytes/sha) are pinned off the named rehearsal
    // export — unset env keeps DEPLOY_STATE itself byte-equal to it.
    expect(DEPLOY_STATE).toEqual(DEPLOY_STATE_REHEARSAL);
    expect(DEPLOY_STATE_REHEARSAL.implRuntimeKeccak).toBe(
      '0x3683cfe0de28d6e06e53f74b6879789a81a6286a0ea1d69b1997880999eba0d8',
    );
    expect(DEPLOY_STATE_REHEARSAL.implRuntimeBytes).toBe(9817);
  });

  it('pins canonical Permit2 for the Router fund path (t_daacbe13 Option A)', () => {
    expect(DEPLOY_STATE.permit2.toLowerCase()).toBe(
      '0x000000000022d473030f116ddee9f6b43ac78ba3',
    );
  });

  it('#241 mainnet stamp: the LIVE cutover-verified 480 plane (eth_getCode 2026-12-03)', () => {
    expect(DEPLOY_STATE_480.chainId).toBe(480);
    expect(DEPLOY_STATE_480.router.toLowerCase()).toBe(
      '0x720febe8d0856ac74f2c191e4a3ee6130faea0b6',
    );
    expect(DEPLOY_STATE_480.factory.toLowerCase()).toBe(
      '0x0eb13774afc2583bb75126a8f7edbd53b9eb3691',
    );
    expect(DEPLOY_STATE_480.implementation.toLowerCase()).toBe(
      '0x783661cb862b5044ad9f0be8a4afb4e91041d95a',
    );
    expect(DEPLOY_STATE_480.usdc.toLowerCase()).toBe(
      '0x79a02482a880bce3f13e09da970dc34db4cd24d1',
    );
    expect(DEPLOY_STATE_480.wld.toLowerCase()).toBe(
      '0x2cfc85d8e48f8eab294be644d9e25c3030863003',
    );
    // Canonical Permit2 singleton — identical deployment on both planes.
    expect(DEPLOY_STATE_480.permit2.toLowerCase()).toBe(
      DEPLOY_STATE.permit2.toLowerCase(),
    );
    // SC1 frozen client mirror.
    expect(DEPLOY_STATE_480.maxTtl).toBe(300);
  });

  it('#241 stamp is DISJOINT from the rehearsal pair (no cross-plane bleed)', () => {
    for (const k of ['factory', 'implementation', 'usdc'] as const) {
      expect(DEPLOY_STATE_480[k].toLowerCase()).not.toBe(
        DEPLOY_STATE[k].toLowerCase(),
      );
    }
    expect(DEPLOY_STATE_480.router.toLowerCase()).not.toBe(
      DEPLOY_STATE.factory.toLowerCase(),
    );
  });

  it('registers V3 factory first and keeps historical eras decodable', () => {
    expect(TANDA.knownFactories[0]).toBe(DEPLOY_STATE.factory);
    for (const hist of [
      '0x96B6Ebc35aD760561d26a6C57d5b3F491B524332',
      '0x65Ba0bB4959c2b6121d9e4Da822452aEEC6e61e6',
      '0x70A5dC7Ea69D19618335D89d84a32c2a605c2Ac6',
    ]) {
      expect(TANDA.knownFactories).toContain(hist as never);
    }
  });
});

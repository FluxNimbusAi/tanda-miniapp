// APP-2 close-out (issue #79): the mainnet cutover must be a CONFIG change,
// never a code change. Pins: (a) defaults = DEPLOY_STATE (testnet 4801 pair);
// (b) NEXT_PUBLIC_TANDA_* env overrides flip chainId/factory/usdc cleanly;
// (c) a bogus chainId falls back honestly (Number('x')=NaN guard).

import { describe, expect, it, vi } from 'vitest';

const load = async (env: Record<string, string | undefined>) => {
  vi.resetModules();
  for (const [k, v] of Object.entries(env))
    (process.env as Record<string, string | undefined>)[k] = v;
  const m = await import('../tanda');
  return m.TANDA;
};

describe('W9 mainnet switch posture (#79)', () => {
  it('defaults are the frozen testnet V3 pair', async () => {
    const t = await load({});
    expect(t.chainId).toBe(4801);
  });
  it('env trio flips the whole money plane (480 rehearsal)', async () => {
    const t = await load({
      NEXT_PUBLIC_TANDA_CHAIN_ID: '480',
      NEXT_PUBLIC_TANDA_FACTORY: '0x' + 'ab'.repeat(20),
      NEXT_PUBLIC_TANDA_USDC: '0x' + 'cd'.repeat(20),
    });
    expect(t.chainId).toBe(480);
    expect(t.factory).toBe(`0x${'ab'.repeat(20)}`);
    expect(t.usdc).toBe(`0x${'cd'.repeat(20)}`);
    // factory stays INSIDE knownFactories only via DEPLOY_STATE - an env
    // factory must still be the single client `to` (entrypoint law):
    expect(t.knownFactories.length).toBeGreaterThanOrEqual(4);
  });
  it('garbage chainId fails loud-safe, not silently wrong', async () => {
    const t = await load({ NEXT_PUBLIC_TANDA_CHAIN_ID: 'not-a-number' });
    expect(Number.isNaN(t.chainId)).toBe(true);
    // Garbage must NOT arm the mainnet stamp either (loud-safe, not fake-live).
    const { TANDA_ROUTER } = await import('../router2a');
    expect(TANDA_ROUTER).toBeNull();
  });
  it('#241: chain 480 with zero money-env resolves the LIVE mainnet stamp', async () => {
    // Cutover-complete posture: NEXT_PUBLIC_TANDA_CHAIN_ID=480 alone flips
    // the whole plane to the eth_getCode-verified 480 coordinates.
    vi.resetModules();
    for (const k of ['NEXT_PUBLIC_TANDA_FACTORY', 'NEXT_PUBLIC_TANDA_IMPL',
                     'NEXT_PUBLIC_TANDA_USDC', 'NEXT_PUBLIC_TANDA_ROUTER_480',
                     'NEXT_PUBLIC_TANDA_ROUTER']) delete process.env[k];
    process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = '480';
    try {
      const m = await import('../tanda');
      const { DEPLOY_STATE_480 } = await import('../deployState');
      expect(m.TANDA.factory).toBe(DEPLOY_STATE_480.factory);
      expect(m.TANDA.implementation).toBe(DEPLOY_STATE_480.implementation);
      expect(m.TANDA.usdc).toBe(DEPLOY_STATE_480.usdc);
      expect(m.TANDA.rpcUrl).toContain('worldchain-mainnet');
      // *_480 env aliases remain honored as overrides (owner production names).
      vi.resetModules();
      process.env.NEXT_PUBLIC_TANDA_FACTORY_480 = `0x${'ef'.repeat(20)}`;
      const over = await import('../tanda');
      expect(over.TANDA.factory.toLowerCase()).toBe(`0x${'ef'.repeat(20)}`);
      delete process.env.NEXT_PUBLIC_TANDA_FACTORY_480;
    } finally {
      vi.resetModules();
      delete process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
      delete process.env.NEXT_PUBLIC_TANDA_FACTORY;
      delete process.env.NEXT_PUBLIC_TANDA_IMPL;
      delete process.env.NEXT_PUBLIC_TANDA_USDC;
      delete process.env.NEXT_PUBLIC_TANDA_FACTORY_480;
    }
  });
});

// #92 golden pins — official docs.world.org table values, hard-coded so a drift
// in the module fails the test rather than production. Executed-By: Flux.
import { describe, expect, it } from 'vitest';

import {
  GROUP_ID,
  WORLD_CHAIN,
  WORLD_ID_ROUTER,
  WORLD_ID_VERIFIER,
  worldIdVerifyTarget,
} from '../worldChainAnchors';
import { DEPLOY_STATE } from '../deployState';
import { TANDA } from '../tanda';

describe('#92 World Chain alignment', () => {
  it('chain ids match the official network table (480 / 4801)', () => {
    expect(WORLD_CHAIN.mainnetChainId).toBe(480);
    expect(WORLD_CHAIN.sepoliaChainId).toBe(4801);
    // Our rehearsal plane is pinned to Sepolia: DEPLOY_STATE and TANDA agree.
    expect(DEPLOY_STATE.chainId).toBe(WORLD_CHAIN.sepoliaChainId);
    expect(TANDA.chainId).toBe(WORLD_CHAIN.sepoliaChainId);
  });

  it('RPC pins match the official table', () => {
    expect(WORLD_CHAIN.rpcSepolia).toBe(
      'https://worldchain-sepolia.g.alchemy.com/public',
    );
    // TANDA default RPC must equal the pinned Sepolia RPC (single source).
    expect(TANDA.rpcUrl).toBe(WORLD_CHAIN.rpcSepolia);
    expect(WORLD_CHAIN.rpcMainnet).toBe(
      'https://worldchain-mainnet.g.alchemy.com/public',
    );
  });

  it('WorldIDRouter proxies pinned per chain from the official table', () => {
    expect(WORLD_ID_ROUTER.mainnet).toBe(
      '0x17B354dD2595411ff79041f930e491A4Df39A278',
    );
    expect(WORLD_ID_ROUTER.sepolia).toBe(
      '0x57f928158C3EE7CDad1e4D8642503c4D0201f611',
    );
  });

  it('WorldIDVerifier (World ID 4.0) proxies pinned; groupId frozen at 1', () => {
    expect(WORLD_ID_VERIFIER.prodMainnet).toBe(
      '0x00000000009E00F9FE82CfeeBB4556686da094d7',
    );
    expect(WORLD_ID_VERIFIER.stagingSepolia).toBe(
      '0x703a6316c975DEabF30b637c155edD53e24657DB',
    );
    expect(GROUP_ID).toBe(1);
  });

  it('Engine-81 gate: canonical target per chain+era; unknown chain -> null (fail loud)', () => {
    expect(worldIdVerifyTarget(480, 'v3-legacy')).toBe(WORLD_ID_ROUTER.mainnet);
    expect(worldIdVerifyTarget(4801, 'v3-legacy')).toBe(WORLD_ID_ROUTER.sepolia);
    expect(worldIdVerifyTarget(480, 'v4-uniqueness')).toBe(
      WORLD_ID_VERIFIER.prodMainnet,
    );
    expect(worldIdVerifyTarget(4801, 'v4-uniqueness')).toBe(
      WORLD_ID_VERIFIER.stagingSepolia,
    );
    expect(worldIdVerifyTarget(1, 'v4-uniqueness')).toBeNull(); // never a memory-pinned direct contract
  });
});

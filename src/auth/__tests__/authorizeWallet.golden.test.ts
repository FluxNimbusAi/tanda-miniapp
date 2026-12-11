// S29B-1 golden (t_b3549dda): pins the REAL fail-closed wallet-auth contract
// and the token->session identity mapping. Default vitest env = node: this
// module is pure and the minikit legs are mocked, so the suite runs without an
// Orb, World App, or network. Every case is a leg that could silently 500 or
// silently mint a broken session in prod — the golden IS the enforcement.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';

const H = vi.hoisted(() => ({
  siweImpl: vi.fn(),
  userInfoImpl: vi.fn(),
}));

vi.mock('@worldcoin/minikit-js/siwe', () => ({
  verifySiweMessage: (...args: unknown[]) => H.siweImpl(...args),
}));
vi.mock('@worldcoin/minikit-js', () => ({
  MiniKit: { getUserInfo: (...args: unknown[]) => H.userInfoImpl(...args) },
}));

import {
  authorizeWallet,
  mapJwtToSession,
  mapUserToJwt,
  resetConsumedNoncesForTesting,
} from '@/auth/authorize';
import { hashNonce } from '@/auth/wallet/client-helpers';

const SECRET = 'test-nonce-oracle-key';
const sign = (nonce: string) =>
  crypto.createHmac('sha256', SECRET).update(nonce).digest('hex');
const ADDR = '0x1111111111111111111111111111111111111111';
const LIE_ADDR = '0x2222222222222222222222222222222222222222';
const payloadJson = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    status: 'success',
    address: ADDR,
    message: 'siwe-message-text',
    signature: '0xdeadbeef',
    ...over,
  });
const goodCreds = (nonce = 'a'.repeat(32)) => ({
  nonce,
  signedNonce: sign(nonce),
  finalPayloadJson: payloadJson(),
});

beforeEach(() => {
  process.env.HMAC_SECRET_KEY = SECRET;
  delete process.env.VERCEL_ENV;
  resetConsumedNoncesForTesting();
  H.siweImpl.mockReset();
  H.userInfoImpl.mockReset();
});

describe('authorizeWallet — fail-closed legs in order', () => {
  it('rejects missing and non-string credentials without touching crypto', async () => {
    await expect(authorizeWallet(undefined)).resolves.toBeNull();
    await expect(
      authorizeWallet({ nonce: 42, signedNonce: 'x', finalPayloadJson: '{}' })
    ).resolves.toBeNull();
    expect(H.siweImpl).not.toHaveBeenCalled();
  });

  it('rejects a forged signedNonce BEFORE any SIWE work (oracle leg first)', async () => {
    const { nonce } = goodCreds();
    await expect(
      authorizeWallet({
        nonce,
        signedNonce: 'b'.repeat(64),
        finalPayloadJson: payloadJson(),
      })
    ).resolves.toBeNull();
    expect(H.siweImpl).not.toHaveBeenCalled();
  });

  it('rejects garbage finalPayloadJson WITHOUT throwing (pre-fix: raw JSON.parse escaped as 500)', async () => {
    const nonce = 'c'.repeat(32);
    await expect(
      authorizeWallet({ nonce, signedNonce: sign(nonce), finalPayloadJson: '{not json' })
    ).resolves.toBeNull();
    // non-object JSON parses fine but must fail the shape gate
    await expect(
      authorizeWallet({ nonce, signedNonce: sign(nonce), finalPayloadJson: '"str"' })
    ).resolves.toBeNull();
    expect(H.siweImpl).not.toHaveBeenCalled();
  });

  it('rejects payloads missing message/signature shape', async () => {
    const nonce = 'd'.repeat(32);
    await expect(
      authorizeWallet({
        nonce,
        signedNonce: sign(nonce),
        finalPayloadJson: JSON.stringify({ status: 'success', address: ADDR }),
      })
    ).resolves.toBeNull();
    expect(H.siweImpl).not.toHaveBeenCalled();
  });

  it('translates a thrown verifySiweMessage ("Validation failed") into null — clean 401, never 500', async () => {
    H.siweImpl.mockRejectedValueOnce(new Error('Validation failed'));
    await expect(authorizeWallet(goodCreds())).resolves.toBeNull();
  });

  it('translates isValid:false into null', async () => {
    H.siweImpl.mockResolvedValueOnce({ isValid: false, siweMessageData: {} });
    await expect(authorizeWallet(goodCreds())).resolves.toBeNull();
    expect(H.userInfoImpl).not.toHaveBeenCalled();
  });

  it('binds identity to the RECOVERED signer, not the client-declared address', async () => {
    // Attacker ships a valid-verified SIWE message for ADDR while declaring
    // LIE_ADDR at top level: the session must carry the verified address.
    H.siweImpl.mockResolvedValueOnce({
      isValid: true,
      siweMessageData: { address: ADDR },
    });
    H.userInfoImpl.mockResolvedValueOnce({
      walletAddress: LIE_ADDR, // user-info service is NOT an identity source
      username: 'daniel',
      profilePictureUrl: 'https://x/p.png',
    });
    const user = await authorizeWallet(
      goodCreds('e'.repeat(32))
    );
    expect(user).toEqual({
      id: ADDR,
      walletAddress: ADDR,
      username: 'daniel',
      profilePictureUrl: 'https://x/p.png',
    });
  });

  it('degrades to address-identity when getUserInfo rejects (enhancement, never blocks login)', async () => {
    H.siweImpl.mockResolvedValueOnce({
      isValid: true,
      siweMessageData: { address: ADDR },
    });
    H.userInfoImpl.mockRejectedValueOnce(new Error('world api down'));
    await expect(authorizeWallet(goodCreds('f'.repeat(32)))).resolves.toEqual({
      id: ADDR,
      walletAddress: ADDR,
      username: '',
      profilePictureUrl: '',
    });
  });

  it('API-2: rejects replay of an already-consumed {nonce, signedNonce, message, signature} tuple', async () => {
    const creds = goodCreds('9'.repeat(32));
    H.siweImpl.mockResolvedValue({
      isValid: true,
      siweMessageData: { address: ADDR },
    });
    H.userInfoImpl.mockResolvedValue({
      walletAddress: ADDR,
      username: 'daniel',
      profilePictureUrl: '',
    });

    const first = await authorizeWallet(creds);
    expect(first?.walletAddress).toBe(ADDR);
    expect(H.siweImpl).toHaveBeenCalledTimes(1);

    const replay = await authorizeWallet(creds);
    expect(replay).toBeNull();
    // Replayed nonce short-circuits before SIWE verification is re-invoked
    expect(H.siweImpl).toHaveBeenCalledTimes(1);
  });

  it('SEC-06: rejects placeholder HMAC_SECRET_KEY ("some-secret", "changeme") when VERCEL_ENV=production', async () => {
    process.env.VERCEL_ENV = 'production';
    for (const placeholder of ['some-secret', 'changeme']) {
      process.env.HMAC_SECRET_KEY = placeholder;
      const forged = crypto.createHmac('sha256', placeholder).update('1'.repeat(32)).digest('hex');
      expect(() => hashNonce({ nonce: '1'.repeat(32) })).toThrow();
      const out = await authorizeWallet({
        nonce: '1'.repeat(32),
        signedNonce: forged,
        finalPayloadJson: payloadJson(),
      });
      expect(out).toBeNull();
    }
    expect(H.siweImpl).not.toHaveBeenCalled();
  });
});

describe('session identity contract', () => {
  it('P0 REGRESSION LOCK: token.walletAddress survives into session.user.walletAddress', async () => {
    // Pre-fix session callback read token.address (undefined) — this case is
    // the invariant that silently 401-ed every browser session leg in prod.
    const token = mapUserToJwt({}, {
      id: ADDR,
      walletAddress: ADDR,
      username: 'daniel',
      profilePictureUrl: 'u',
    });
    const session = mapJwtToSession(
      { user: {} as unknown as Parameters<typeof mapJwtToSession>[0]["user"], expires: '' },
      token,
    );
    expect(session.user.walletAddress).toBe(ADDR);
    expect(session.user.username).toBe('daniel');
    expect(session.user.id).toBe(ADDR);
  });

  it('mapUserToJwt without a user (subsequent token refreshes) mutates nothing', () => {
    const token = { userId: 'old' };
    expect(mapUserToJwt(token, undefined)).toEqual({ userId: 'old' });
  });

  it('mapJwtToSession with an anonymous token leaves the session user untouched', () => {
    const session = { user: {}, expires: '' } as unknown as Parameters<typeof mapJwtToSession>[0];
    expect(mapJwtToSession(session, {})).toBe(session);
    expect(session.user).toEqual({});
  });
});

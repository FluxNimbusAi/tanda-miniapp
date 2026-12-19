// S29B-1 (t_b3549dda): the REAL wallet-auth verifier + session identity map,
// extracted from the NextAuth config so goldens can exercise every fail-closed
// leg without an Orb, a World App session, or next-auth runtime (index.ts
// constructs NextAuth at import time; this module is pure).
//
// Leg order (never reorder): string-check -> HMAC nonce oracle -> shape-check
// -> SIWE crypto. The HMAC proves the nonce was minted by OUR server action
// (getNewNonces, server-only HMAC_SECRET_KEY); verifySiweMessage from the
// vendored @worldcoin/minikit-js/siwe does the real cryptography — EIP-191
// signer recovery, SIWE nonce binding, and an EIP-1271 contract-wallet
// fallback (read from the installed build, not assumed). No stubs in this path.
import crypto from 'node:crypto';
import { MiniKit } from '@worldcoin/minikit-js';
import type { MiniAppWalletAuthSuccessPayload } from '@worldcoin/minikit-js/commands';
import { verifySiweMessage } from '@worldcoin/minikit-js/siwe';
import {
  hashNonce,
  isPlaceholderHmacSecret,
} from '@/auth/wallet/client-helpers';

// API-2: bounded in-memory consumed-nonce set with TTL pruning (> 15m SIWE expiry)
// so a captured {nonce, signedNonce, message, signature} cannot be replayed on
// the same server instance.
const CONSUMED_NONCE_TTL_MS = 20 * 60 * 1000;
const MAX_CONSUMED_NONCES = 4096;
const consumedNonces = new Map<string, number>();

function pruneConsumedNonces(now: number): void {
  for (const [n, ts] of consumedNonces) {
    if (now - ts >= CONSUMED_NONCE_TTL_MS) consumedNonces.delete(n);
  }
}

function isNonceConsumed(nonce: string, now = Date.now()): boolean {
  pruneConsumedNonces(now);
  return consumedNonces.has(nonce);
}

function markNonceConsumed(nonce: string, now = Date.now()): void {
  pruneConsumedNonces(now);
  if (!consumedNonces.has(nonce) && consumedNonces.size >= MAX_CONSUMED_NONCES) {
    const oldest = consumedNonces.keys().next().value;
    if (oldest !== undefined) consumedNonces.delete(oldest);
  }
  consumedNonces.set(nonce, now);
}

/** Test seam: clears consumed-nonce replay state between test suites. */
export function resetConsumedNoncesForTesting(): void {
  consumedNonces.clear();
}

export type WalletCredentialBag = Partial<
  Record<'nonce' | 'signedNonce' | 'finalPayloadJson' | 'requestId', unknown>
>;

export type AuthorizedWalletUser = {
  id: string;
  walletAddress: string;
  username: string;
  profilePictureUrl: string;
};

export type JwtLike = {
  userId?: unknown;
  walletAddress?: unknown;
  username?: unknown;
  profilePictureUrl?: unknown;
  [key: string]: unknown;
};

export type SessionLike = {
  user: {
    id?: unknown;
    walletAddress?: unknown;
    username?: unknown;
    profilePictureUrl?: unknown;
    [key: string]: unknown;
  };
};

/** JWT-side identity map — single source; index.ts delegates here. */
export function mapUserToJwt(
  token: JwtLike,
  user?: {
    id?: string | null;
    walletAddress?: string;
    username?: string;
    profilePictureUrl?: string;
  } | null
): JwtLike {
  if (user) {
    token.userId = user.id;
    token.walletAddress = user.walletAddress;
    token.username = user.username;
    token.profilePictureUrl = user.profilePictureUrl;
  }
  return token;
}

/** Session-side identity map.
 *  S29B-1 P0 FIX: reads token.walletAddress. The pre-fix code read
 *  token.address — a field that never exists (jwt stores walletAddress) — so
 *  EVERY session shipped session.user.walletAddress === undefined, silently
 *  killing the /bills LANE-1 address and the session leg of the
 *  /api/rp-signature + /api/notify privileged gates. */
import type { Session } from "next-auth";
export function mapJwtToSession<TSession extends Session>(
  session: TSession,
  token: JwtLike
): TSession {
  if (token.userId) {
    session.user.id = token.userId as string;
    session.user.walletAddress = token.walletAddress as string;
    session.user.username = token.username as string;
    session.user.profilePictureUrl = token.profilePictureUrl as string;
  }
  return session;
}

/**
 * Credentials-authorize for the World App wallet lane. Fail-closed contract:
 * returns null for EVERY rejection and never throws — pre-fix, a forged
 * finalPayloadJson escaped JSON.parse and verifySiweMessage's thrown
 * "Validation failed" as an unhandled 500 instead of a clean 401.
 */
export async function authorizeWallet(
  credentials: WalletCredentialBag | undefined
): Promise<AuthorizedWalletUser | null> {
  const { nonce, signedNonce, finalPayloadJson } = credentials ?? {};
  if (
    typeof nonce !== 'string' ||
    typeof signedNonce !== 'string' ||
    typeof finalPayloadJson !== 'string'
  ) {
    console.log('Malformed wallet credentials');
    return null;
  }

  // SEC-06 + RT-WEB-03: refuse unset or known placeholder HMAC_SECRET_KEY in production
  // (both Vercel and self-hosted Docker NODE_ENV=production) lazily inside the request handler.
  const rawHmacSecret = process.env.HMAC_SECRET_KEY;
  if (
    !rawHmacSecret ||
    rawHmacSecret.trim().length === 0 ||
    ((process.env.VERCEL_ENV === 'production' ||
      process.env.NODE_ENV === 'production') &&
      isPlaceholderHmacSecret(rawHmacSecret))
  ) {
    console.log('HMAC oracle unavailable (HMAC_SECRET_KEY unset or placeholder)');
    return null;
  }

  // Leg 1: server-minted nonce oracle. Fixed-length hex both sides, so the
  // equal-length precondition of timingSafeEqual always holds; unguarded
  // anyway (defense in depth) and unset HMAC_SECRET_KEY fails closed too.
  let expectedSignedNonce: string;
  try {
    expectedSignedNonce = hashNonce({ nonce });
  } catch {
    console.log('HMAC oracle unavailable (HMAC_SECRET_KEY unset)');
    return null;
  }
  const got = Buffer.from(signedNonce);
  const want = Buffer.from(expectedSignedNonce);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
    console.log('Invalid signed nonce');
    return null;
  }

  if (isNonceConsumed(nonce)) {
    console.log('Replayed wallet auth nonce');
    return null;
  }

  // Leg 2: the payload must be an object carrying message + signature strings.
  let finalPayload: unknown;
  try {
    finalPayload = JSON.parse(finalPayloadJson);
  } catch {
    console.log('Unparseable final payload');
    return null;
  }
  if (
    typeof finalPayload !== 'object' ||
    finalPayload === null ||
    typeof (finalPayload as { message?: unknown }).message !== 'string' ||
    typeof (finalPayload as { signature?: unknown }).signature !== 'string'
  ) {
    console.log('Invalid final payload shape');
    return null;
  }

  // Leg 3: real SIWE verification. The library THROWS "Validation failed" /
  // "Signature verification failed" / "Invalid nonce" — an exception here is
  // a credential rejection, not a server fault: translate to null (clean 401).
  let result: Awaited<ReturnType<typeof verifySiweMessage>>;
  try {
    result = await verifySiweMessage(
      finalPayload as MiniAppWalletAuthSuccessPayload,
      nonce
    );
  } catch {
    console.log('SIWE verification rejected payload');
    return null;
  }
  if (!result.isValid || !result.siweMessageData?.address) {
    console.log('Invalid final payload');
    return null;
  }

  // RT-WEB-14: fail-closed SIWE domain, expiration_time (closing NaN bypass),
  // and not_before validation whenever present on siweMessageData.
  const siweMeta = result.siweMessageData as Record<string, unknown>;
  const rawExp = siweMeta.expiration_time ?? siweMeta.expirationTime;
  if (rawExp !== undefined && rawExp !== null && String(rawExp).trim() !== '') {
    const expMs = Date.parse(String(rawExp));
    if (Number.isNaN(expMs) || expMs <= Date.now()) {
      console.log('Expired or malformed SIWE expiration_time');
      return null;
    }
  }
  const rawNbf = siweMeta.not_before ?? siweMeta.notBefore;
  if (rawNbf !== undefined && rawNbf !== null && String(rawNbf).trim() !== '') {
    const nbfMs = Date.parse(String(rawNbf));
    if (Number.isNaN(nbfMs) || nbfMs > Date.now() + 60_000) {
      console.log('Future or malformed SIWE not_before');
      return null;
    }
  }
  const rawDomain = siweMeta.domain;
  if (typeof rawDomain === 'string' && rawDomain.trim() !== '') {
    const hostOnly = rawDomain.trim().toLowerCase().replace(/:\d+$/, '');
    let authHost = '';
    if (process.env.AUTH_URL) {
      try {
        authHost = new URL(process.env.AUTH_URL).hostname.toLowerCase();
      } catch {
        /* ignore malformed AUTH_URL */
      }
    }
    const domainAllowed =
      hostOnly === 'app.tandabill.world' ||
      hostOnly === 'tandabill.world' ||
      hostOnly === 'fluxnimbusai.com' ||
      hostOnly === 'localhost' ||
      hostOnly === '127.0.0.1' ||
      (authHost !== '' && hostOnly === authHost) ||
      hostOnly.endsWith('.tandabill.world') ||
      hostOnly.endsWith('.vercel.app') ||
      hostOnly.endsWith('.world.org') ||
      hostOnly.endsWith('.worldcoin.org');
    if (!domainAllowed) {
      console.log('Untrusted SIWE domain');
      return null;
    }
  }
  if (typeof credentials?.requestId === 'string' && credentials.requestId.trim() !== '') {
    const gotRequestId = String(siweMeta.request_id ?? siweMeta.requestId ?? '').trim();
    if (gotRequestId !== credentials.requestId.trim()) {
      console.log('SIWE requestId mismatch');
      return null;
    }
  }

  // Atomic check-and-consume post-SIWE so concurrent replays cannot both pass,
  // while failed SIWE attempts cannot burn an unverified victim nonce.
  if (isNonceConsumed(nonce)) {
    console.log('Replayed wallet auth nonce');
    return null;
  }
  markNonceConsumed(nonce);

  // Identity binds to the RECOVERED signer, not the client-declared field.
  const address = result.siweMessageData.address;
  // getUserInfo fields are optional upstream (User augmentation declares them
  // required, so normalize at this boundary — Kaizen t_393a399e) and the call
  // is an ENHANCEMENT: a World-API outage must never block a verified login.
  const userInfo = await MiniKit.getUserInfo(address).catch(() => ({
    walletAddress: address,
    username: '',
    profilePictureUrl: '',
  }) as Awaited<ReturnType<typeof MiniKit.getUserInfo>>);

  return {
    id: address,
    // Identity law: the session carries the SIWE-RECOVERED signer. The
    // user-info service is an enhancement (username/pfp), NEVER an identity
    // source — a declared/returned mismatch must not overwrite the verified
    // address (golden test pins this anti-spoofing contract).
    walletAddress: address,
    username: userInfo.username ?? '',
    profilePictureUrl: userInfo.profilePictureUrl ?? '',
  };
}

// BATON-D instrument (t_1a600001, Eye lane): the ONLY way headless probes ever
// saw the authenticated branch was the owner's phone. maybeDevSession is the
// pure seam: with DEV_WU=1 (server env, unset in prod => zero behavior change),
// an anonymous request resolves to a synthetic probe session; a real session
// always wins; nothing else about wallet-auth is touched.
// API-6 hard lock: refused unconditionally whenever NODE_ENV === 'production'
// or VERCEL_ENV === 'production'.
export const DEV_WU_SESSION = {
  walletAddress: "0x000000000000000000000000000000000000000d",
  username: "devprobe",
  profilePictureUrl: "",
};
export function maybeDevSession<T extends { user?: unknown; expires?: string } | null>(
  session: T,
  devWu: string | undefined,
): T | { user: typeof DEV_WU_SESSION; expires: string } {
  if (session) return session;
  if (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  ) {
    return session as T;
  }
  if (devWu === "1") return { user: DEV_WU_SESSION, expires: new Date(Date.now() + 3_600_000).toISOString() };
  return session as T;
}

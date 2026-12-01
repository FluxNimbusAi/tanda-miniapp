import type { DefaultSession } from 'next-auth';
import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
// S29B-1 (t_b3549dda): all wallet-auth logic lives in authorize.ts (pure,
// golden-testable). This file only constructs NextAuth around it.
// P0 FIX: the session callback used to read token.address — a field the jwt
// callback never sets (it stores walletAddress) — so every session shipped
// session.user.walletAddress === undefined. mapJwtToSession reads the correct
// field; the regression is pinned by src/auth/__tests__/authorizeWallet.golden.test.ts.
import {
  authorizeWallet,
  maybeDevSession,
  mapJwtToSession,
  mapUserToJwt,
} from '@/auth/authorize';

declare module 'next-auth' {
  interface User {
    walletAddress: string;
    username: string;
    profilePictureUrl: string;
  }

  interface Session {
    user: {
      walletAddress: string;
      username: string;
      profilePictureUrl: string;
    } & DefaultSession['user'];
  }
}

// Auth configuration for Wallet Auth based sessions
// For more information on each option (and a full list of options) go to
// https://authjs.dev/getting-started/authentication/credentials
const base = NextAuth({
  secret: process.env.AUTH_SECRET,
  trustHost: process.env.AUTH_TRUST_HOST === 'true',
  session: { strategy: 'jwt' },
  providers: [
    Credentials({
      name: 'World App Wallet',
      credentials: {
        nonce: { label: 'Nonce', type: 'text' },
        signedNonce: { label: 'Signed Nonce', type: 'text' },
        finalPayloadJson: { label: 'Final Payload', type: 'text' },
      },
      // Fail-closed: authorizeWallet returns null for every rejection (never
      // throws) so forged/malformed credentials land as a clean 401 instead
      // of an unhandled 500. Real crypto: HMAC nonce oracle + vendored
      // verifySiweMessage (EIP-191 + EIP-1271 + SIWE-nonce binding) — no
      // stubs in this path.
      authorize: async (credentials) => authorizeWallet(credentials),
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      return mapUserToJwt(token, user);
    },
    session: async ({ session, token }) => mapJwtToSession(session, token),
  },
});

// BATON-D: env-gated dev session seam for the probe harness (prod: DEV_WU unset
// => base.auth verbatim). handlers/signIn/signOut untouched.
export const handlers = base.handlers;
export const signIn = base.signIn;
export const signOut = base.signOut;
export const auth = async () =>
  maybeDevSession(await (base.auth as unknown as () => Promise<never>)(), process.env.DEV_WU);

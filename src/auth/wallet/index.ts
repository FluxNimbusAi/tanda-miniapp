import { MiniKit } from '@worldcoin/minikit-js';
import { signIn } from 'next-auth/react';
import { getNewNonces } from './server-helpers';
import { safeRedirect } from '@/lib/inviteLink';

/**
 * Authenticates a user via their wallet using a nonce-based challenge-response mechanism.
 *
 * This function generates a unique `nonce` and requests the user to sign it with their wallet,
 * producing a `signedNonce`. The `signedNonce` ensures the response we receive from wallet auth
 * is authentic and matches our session creation.
 *
 * S-29B-2 (rank 14): the return path is THREADED, not hardcoded. An explicit
 * `redirectTo` wins; otherwise a `?redirect=` carried by the current URL (the
 * invite-deep-link case: recipient opens /bills/[id] signed out, signs in
 * mid-invite) is honored — but only through the fail-closed `safeRedirect`
 * gate (same-origin internal path, never protocol-relative/scheme). Anything
 * unsafe falls back to '/home', the pre-fix default.
 *
 * @returns {Promise<SignInResponse>} The result of the sign-in attempt.
 * @throws {Error} If wallet authentication fails at any step.
 */
export const walletAuth = async (opts?: { redirectTo?: string }) => {
  const { nonce, signedNonce } = await getNewNonces();

  const result = await MiniKit.walletAuth({
    nonce,
    expirationTime: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    notBefore: new Date(Date.now() - 24 * 60 * 60 * 1000),
    statement: `Authenticate (${crypto.randomUUID().replace(/-/g, '')}).`,
  });
  console.log('Result', result);

  const queryRedirect =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('redirect') ?? undefined
      : undefined;
  const candidate = opts?.redirectTo ?? queryRedirect;
  const redirectTo = candidate !== undefined && safeRedirect(candidate) ? candidate : '/home';

  await signIn('credentials', {
    redirectTo,
    nonce,
    signedNonce,
    finalPayloadJson: JSON.stringify({
      status: 'success',
      address: result.data.address,
      message: result.data.message,
      signature: result.data.signature,
    }),
  });
};

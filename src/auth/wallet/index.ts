import { MiniKit } from '@worldcoin/minikit-js';
import { signIn } from 'next-auth/react';
import { getNewNonces } from './server-helpers';
import { safeRedirect } from '@/lib/inviteLink';
import { resolveLaunchAppId } from '@/lib/worldAppLaunch';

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
 * unsafe falls back to '/' (the ONE canonical home; UX-TRUST fold).
 *
 * S29B-1 (t_b3549dda) fail-loud contract: a declined/failed MiniKit walletAuth NEVER reaches
 * signIn with an unsigned payload (pre-fix, a rejected flow minted a finalPayloadJson of
 * `undefined`s that authorize only caught by accident), and a rejected signIn THROWS so
 * callers (AuthButton LiveFeedback) move pending -> failed instead of silently no-op'ing.
 * Navigation happens only after a confirmed sign-in, so a rejection never burns the
 * threaded redirect with a dead redirect.
 *
 * @returns {Promise<SignInResponse>} The result of the sign-in attempt.
 * @throws {Error} If wallet authentication fails at any step.
 */
export const walletAuth = async (opts?: { redirectTo?: string }) => {
  if (
    typeof window !== 'undefined' &&
    (window as { WorldApp?: unknown }).WorldApp != null &&
    typeof MiniKit.isInstalled === 'function' &&
    !MiniKit.isInstalled() &&
    typeof MiniKit.install === 'function'
  ) {
    MiniKit.install(resolveLaunchAppId());
  }

  const { nonce, signedNonce } = await getNewNonces();

  const result = await MiniKit.walletAuth({
    nonce,
    expirationTime: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    notBefore: new Date(Date.now() - 24 * 60 * 60 * 1000),
    statement: `Authenticate (${crypto.randomUUID().replace(/-/g, '')}).`,
  });
  console.log('Result', result);

  // Guard: only a fully signed payload may reach signIn. The vendored minikit
  // 2.0.3 result is { executedWith, data } (no status field); a declined flow
  // yields undefined data fields — never stringify those into credentials.
  const data = result?.data as
    | { address?: unknown; message?: unknown; signature?: unknown }
    | undefined;
  if (
    typeof data?.address !== 'string' ||
    typeof data?.message !== 'string' ||
    typeof data?.signature !== 'string'
  ) {
    throw new Error('Wallet authentication was declined or failed');
  }

  const queryRedirect =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('redirect') ?? undefined
      : undefined;
  const candidate = opts?.redirectTo ?? queryRedirect;
  const redirectTo = candidate !== undefined && safeRedirect(candidate) ? candidate : '/';

  const signInResult = await signIn('credentials', {
    redirect: false,
    nonce,
    signedNonce,
    finalPayloadJson: JSON.stringify({
      status: 'success',
      address: data.address,
      message: data.message,
      signature: data.signature,
    }),
  });

  // A rejected credential (authorize -> null) resolves as { error } with no
  // redirect — throw so the UI surfaces it.
  if (signInResult?.error) {
    throw new Error(`Wallet sign-in rejected: ${signInResult.error}`);
  }
  // redirect:false never navigates; replicate the pre-fix redirectTo behavior,
  // honoring the threaded destination (already safeRedirect-gated above).
  if (typeof window !== 'undefined') {
    window.location.assign(redirectTo);
  }
  return signInResult;
};

'use client';
import { walletAuth } from '@/auth/wallet';
import { browserWalletAuth } from '@/auth/wallet/browser';
import { Button, LiveFeedback } from '@worldcoin/mini-apps-ui-kit-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { probeCapability, type AuthCapability } from '@/lib/capability';
import { safeRedirect } from '@/lib/inviteLink';
import { walletErrorCopy } from '@/lib/wallet';

type AuthState = 'pending' | 'success' | 'failed' | undefined;

/**
 * M6 P1 capability matrix (owner phone catch 12-03 + P0 login fix 12-08):
 *   worldapp -> MiniKit walletAuth (native no-friction; auto-attempt once)
 *   plain    -> "Open in World App ↗" deep link as the PRIMARY action plus one
 *               line of truth.
 *   eip1193  -> "Open in World App ↗" stays PRIMARY (so injected Edge/MetaMask
 *               wallets never hijack World ID login), with browser SIWE
 *               ("Sign in with browser wallet") offered cleanly underneath.
 * LiveFeedback NEVER hides the action button after a failure (`state='failed'`
 * would set `invisible` on the child button and strand the user); errors
 * surface in an inline `role="alert"` message so every CTA stays tappable.
 */
export const AuthButton = ({ redirectTo }: { redirectTo?: string }) => {
  const [cap, setCap] = useState<AuthCapability | null>(null);
  const [currentPath, setCurrentPath] = useState<string>('/');
  const [authState, setAuthState] = useState<AuthState>(undefined);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const hasAttemptedAuth = useRef(false);

  useEffect(() => {
    setCap(probeCapability());
    const candidate = `${window.location.pathname}${window.location.search}`;
    if (safeRedirect(candidate)) {
      setCurrentPath(candidate);
    }
  }, []);

  const targetPath = redirectTo ?? currentPath;

  const run = useCallback(async (leg: () => Promise<unknown>) => {
    setErrorMsg(null);
    setAuthState('pending');
    try {
      await leg();
      // success legs navigate on their own; label is truthful pre-navigation
      setAuthState('success');
    } catch (error) {
      console.error('Wallet authentication error', error);
      setAuthState('failed');
      setErrorMsg(walletErrorCopy(error));
    }
  }, []);

  // Auto-authenticate on load inside World App only (native launch feel; after
  // a sign-out lands here, this fresh mount is the clean re-auth attempt).
  useEffect(() => {
    if (cap === 'worldapp' && !hasAttemptedAuth.current) {
      hasAttemptedAuth.current = true;
      void run(() => walletAuth({ redirectTo: targetPath }));
    }
  }, [cap, run, targetPath]);

  if (cap === null) {
    return (
      <button
        type="button"
        disabled
        data-testid="auth-probing"
        aria-label="Connect wallet or World App"
        className="obsidian-btn-quiet inline-flex min-h-[44px] w-full cursor-default items-center justify-center rounded-xl px-4 text-xs font-semibold text-slate-200 opacity-85"
      >
        Connect wallet or World App
      </button>
    );
  }

  const liveFeedbackState = authState === 'failed' ? undefined : authState;

  if (cap === 'worldapp') {
    return (
      <div className="w-full" data-testid="auth-worldapp">
        <LiveFeedback
          label={{
            failed: 'Failed to login',
            pending: 'Logging in',
            success: 'Logged in',
          }}
          state={liveFeedbackState}
        >
          {/* P2A-DEVICE-2: ONE clean, full-width sign-in button that stays
              visible for instant retry if World App sign-in is dismissed. */}
          <Button
            onClick={() =>
              void run(() => walletAuth({ redirectTo: targetPath }))
            }
            disabled={authState === 'pending'}
            size="lg"
            variant="primary"
            fullWidth
            data-testid="auth-signin-worldapp"
          >
            Sign in with World App
          </Button>
        </LiveFeedback>
        {authState === 'failed' && (
          <p
            role="alert"
            data-testid="auth-error"
            className="mt-2 text-center text-xs text-amber-300"
          >
            {errorMsg ?? 'Sign-in did not complete. Tap above to try again.'}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="w-full" data-testid="auth-plain">
      {/* A2 (owner 12-13): world.org launch anchor REMOVED from plain mode —
          off the 5-domain allowlist. Inside WA this component self-hid anyway
          (MiniKit.isInWorldApp); the in-WA MiniKit branch above is untouched. */}
      <p
        className="mt-2 text-center text-xs text-neutral-400"
        data-testid="auth-plain-note"
      >
        Connect wallet or World App: open inside World App on mobile or connect MetaMask or an EVM browser wallet to sign in.
      </p>
      {cap === 'eip1193' && (
        <div
          className="mt-3 border-t border-neutral-800 pt-3"
          data-testid="auth-browser-secondary"
        >
          <LiveFeedback
            label={{
              failed: 'Failed to login',
              pending: 'Logging in',
              success: 'Logged in',
            }}
            state={liveFeedbackState}
          >
            <button
              type="button"
              onClick={() =>
                void run(() => browserWalletAuth({ redirectTo: targetPath }))
              }
              disabled={authState === 'pending'}
              data-testid="auth-connect-wallet"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-neutral-700 bg-neutral-800/80 px-4 py-2 text-sm font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-60"
            >
              Sign in with MetaMask or EVM wallet
            </button>
          </LiveFeedback>
          {authState === 'failed' && (
            <p
              role="alert"
              data-testid="auth-error"
              className="mt-2 text-center text-xs text-amber-300"
            >
              {errorMsg ?? 'Sign-in did not complete. Tap above to try again.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

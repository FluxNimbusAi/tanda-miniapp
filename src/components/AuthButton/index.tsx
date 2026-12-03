'use client';
import { walletAuth } from '@/auth/wallet';
import { browserWalletAuth } from '@/auth/wallet/browser';
import { Button, LiveFeedback } from '@worldcoin/mini-apps-ui-kit-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { probeCapability, type AuthCapability } from '@/lib/capability';
import { OpenInWorldApp } from '@/components/OpenInWorldApp';

type AuthState = 'pending' | 'success' | 'failed' | undefined;

/**
 * M6 P1 capability matrix (owner phone catch 12-03) — replaces the pre-fix
 * AuthButton whose onClick early-returned outside World App (dead tap, zero
 * effect) and whose browser users had NO sign-in lane at all:
 *   worldapp -> MiniKit walletAuth (native no-friction; auto-attempt once)
 *   eip1193  -> browser SIWE lane (/api/auth/nonce + personal_sign + the same
 *               credentials contract authorizeWallet already verifies)
 *   plain    -> "Open in World App ↗" deep link as the PRIMARY action plus one
 *               line of truth. A tap on anything rendered here does something.
 * S29B-1 law preserved: LiveFeedback reflects the real outcome; walletAuth/
 * browserWalletAuth throw on decline -> 'failed', never a silent no-op.
 * The probe resolves in ONE effect after mount (SSR renders the inert probing
 * button — no hydration race, no wrong-button promise).
 */
export const AuthButton = ({ redirectTo }: { redirectTo?: string }) => {
  const [cap, setCap] = useState<AuthCapability | null>(null);
  const [authState, setAuthState] = useState<AuthState>(undefined);
  const hasAttemptedAuth = useRef(false);

  useEffect(() => {
    setCap(probeCapability());
  }, []);

  const run = useCallback(async (leg: () => Promise<unknown>) => {
    setAuthState('pending');
    try {
      await leg();
      // success legs navigate on their own; label is truthful pre-navigation
      setAuthState('success');
    } catch (error) {
      console.error('Wallet authentication error', error);
      setAuthState('failed');
    }
  }, []);

  // Auto-authenticate on load inside World App only (native launch feel; after
  // a sign-out lands here, this fresh mount is the clean re-auth attempt).
  useEffect(() => {
    if (cap === 'worldapp' && !hasAttemptedAuth.current) {
      hasAttemptedAuth.current = true;
      void run(() => walletAuth(redirectTo ? { redirectTo } : undefined));
    }
  }, [cap, run, redirectTo]);

  if (cap === null) {
    return (
      <button
        type="button"
        disabled
        data-testid="auth-probing"
        className="min-h-[44px] w-full cursor-default rounded-xl bg-neutral-800/60 px-4 text-sm text-neutral-500"
      >
        …
      </button>
    );
  }

  if (cap === 'plain') {
    return (
      <div className="w-full" data-testid="auth-plain">
        <OpenInWorldApp
          path={redirectTo ?? '/home'}
          testId="auth-open-in-worldapp"
          className="w-full rounded-xl"
        />
        <p
          className="mt-2 text-center text-xs text-neutral-400"
          data-testid="auth-plain-note"
        >
          TandaBill signs you in with your World ID wallet — one tap to continue
          in the World App.
        </p>
      </div>
    );
  }

  const isWorldApp = cap === 'worldapp';
  return (
    <LiveFeedback
      label={{
        failed: 'Failed to login',
        pending: 'Logging in',
        success: 'Logged in',
      }}
      state={authState}
    >
      {/* P2A-DEVICE-2 (owner phone catch 12-15): ONE clean, correctly-sized
          sign-in button — fullWidth so the capsule fills the row instead of
          collapsing into a half-bar next to other chrome. */}
      <Button
        onClick={() =>
          void run(() =>
            isWorldApp
              ? walletAuth(redirectTo ? { redirectTo } : undefined)
              : browserWalletAuth(redirectTo ? { redirectTo } : undefined),
          )
        }
        disabled={authState === 'pending'}
        size="lg"
        variant="primary"
        fullWidth
        data-testid={isWorldApp ? 'auth-signin-worldapp' : 'auth-connect-wallet'}
      >
        {isWorldApp ? 'Sign in with World App' : 'Connect wallet'}
      </Button>
    </LiveFeedback>
  );
};

'use client';
import { walletAuth } from '@/auth/wallet';
import { Button, LiveFeedback } from '@worldcoin/mini-apps-ui-kit-react';
import { useMiniKit } from '@worldcoin/minikit-js/minikit-provider';
import { useCallback, useEffect, useRef, useState } from 'react';

type AuthState = 'pending' | 'success' | 'failed' | undefined;

/**
 * Wallet-auth login lane for World App.
 * S29B-1 (t_b3549dda): LiveFeedback now reflects the REAL outcome — pre-fix the
 * state was only ever 'pending' then undefined, so a rejected auto-auth (the
 * installed-app bar re-fires walletAuth on mount) was a silent no-op.
 * walletAuth() throws on decline/rejection -> 'failed'; signIn success -> 'success'.
 */
export const AuthButton = () => {
  console.log('AuthButton render');
  const [authState, setAuthState] = useState<AuthState>(undefined);
  const { isInstalled } = useMiniKit();
  const hasAttemptedAuth = useRef(false);

  console.log('AuthButton state:', { authState, isInstalled });

  const runAuth = useCallback(async () => {
    setAuthState('pending');
    try {
      await walletAuth();
      // signIn({redirectTo:'/home'}) navigates on success; the label simply
      // needs to be truthful in the window before the route changes.
      setAuthState('success');
    } catch (error) {
      console.error('Wallet authentication error', error);
      setAuthState('failed');
    }
  }, []);

  const onClick = useCallback(async () => {
    if (!isInstalled || authState === 'pending') {
      return;
    }
    await runAuth();
  }, [isInstalled, authState, runAuth]);

  // Auto-authenticate on load when MiniKit is ready. After a sign-out lands on
  // '/', this fresh mount re-fires walletAuth = the clean re-auth tap.
  useEffect(() => {
    console.log('AuthButton effect:', {
      isInstalled,
      hasAttemptedAuth: hasAttemptedAuth.current,
    });
    if (isInstalled === true && !hasAttemptedAuth.current) {
      console.log('Firing walletAuth automatically');
      hasAttemptedAuth.current = true;
      void runAuth();
    }
  }, [isInstalled, runAuth]);

  return (
    <LiveFeedback
      label={{
        failed: 'Failed to login',
        pending: 'Logging in',
        success: 'Logged in',
      }}
      state={authState}
    >
      <Button
        onClick={onClick}
        disabled={authState === 'pending'}
        size="lg"
        variant="primary"
      >
        Login with Wallet
      </Button>
    </LiveFeedback>
  );
};

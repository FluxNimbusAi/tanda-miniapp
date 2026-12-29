'use client';
import dynamic from 'next/dynamic';

// PERF-WAVE (V3 Quad-100): MiniKit only initializes inside World App
// (window.WorldApp != null). Skipping MiniKitProvider on SSR/plain-browser loads
// avoids both the next/dynamic ssr:false bailout and 130+ KiB of main-thread
// hydration work during cold renders while preserving full World App behavior.
const MiniKitProvider = dynamic(
  () =>
    import('@worldcoin/minikit-js/minikit-provider').then(
      (c) => c.MiniKitProvider,
    ),
  { ssr: false },
);
import { Session } from 'next-auth';
import { SessionProvider } from 'next-auth/react';
import { MiniKit } from '@worldcoin/minikit-js';
import { useEffect, useState, type ReactNode } from 'react';
import { isMiniKitWebView } from '@/lib/minikitWebView';
import { resolveLaunchAppId } from '@/lib/worldAppLaunch';

interface ClientProvidersProps {
  children: ReactNode;
  session: Session | null;
}

export default function ClientProviders({
  children,
  session,
}: ClientProvidersProps) {
  const [inWorldApp, setInWorldApp] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hasWorldApp = (window as Window & { WorldApp?: unknown }).WorldApp != null;
      const isMiniKitHost = isMiniKitWebView();
      const isWorldAppEnv =
        hasWorldApp || isMiniKitHost || MiniKit.isInWorldApp?.() === true;

      if (isWorldAppEnv) {
        setInWorldApp(true);
      }
    }
  }, []);

  // G1-F (owner decree t_9d121222): Farcaster mini-app readiness. The dynamic
  // import fires ONLY inside a Farcaster/Base iframe or ReactNativeWebView host
  // and never inside World App, so cold web + World App renders bundle 0 KiB
  // of @farcaster/miniapp-sdk (lazy chunk resolved at call time, never on SSR).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const inFarcasterHost =
      window !== window.parent || 'ReactNativeWebView' in window;
    const inWorldApp = !!(window as Window & { WorldApp?: unknown }).WorldApp;
    if (!inFarcasterHost || inWorldApp) return;
    void import('@farcaster/miniapp-sdk')
      .then(({ sdk }) => sdk.actions.ready())
      .catch(() => {});
  }, []);

  const content = <SessionProvider session={session}>{children}</SessionProvider>;

  if (!inWorldApp) {
    return content;
  }

  return (
    <MiniKitProvider props={{ appId: resolveLaunchAppId() }}>
      {content}
    </MiniKitProvider>
  );
}

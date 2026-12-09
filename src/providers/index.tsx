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
import { useEffect, useState, type ReactNode } from 'react';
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
    if (
      typeof window !== 'undefined' &&
      (window as Window & { WorldApp?: unknown }).WorldApp != null
    ) {
      setInWorldApp(true);
    }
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

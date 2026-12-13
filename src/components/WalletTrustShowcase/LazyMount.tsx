'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

const WalletTrustShowcaseInner = dynamic(
  () => import('./index').then((m) => m.WalletTrustShowcase),
  { ssr: false },
);

export function LazyWalletTrustShowcase({
  signedIn = false,
  walletAddress = null,
  compactOnHome = false,
  scanTarget = null,
}: {
  signedIn?: boolean;
  walletAddress?: string | null;
  compactOnHome?: boolean;
  scanTarget?: string | null;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setMounted(true);
      return;
    }
    const target = anchorRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMounted(true);
          observer.disconnect();
        }
      },
      { rootMargin: '280px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [mounted]);

  if (mounted) {
    return (
      <WalletTrustShowcaseInner
        signedIn={signedIn}
        walletAddress={walletAddress}
        compactOnHome={compactOnHome}
        scanTarget={scanTarget}
      />
    );
  }

  return (
    <div ref={anchorRef} id="wallet-trust-showcase" className="w-full">
      <section
        aria-label="HBS Trust and Verified Wallet Preview"
        className="shield-rim w-full min-h-[240px] rounded-2xl bg-neutral-900/70 p-4 text-neutral-100"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-neutral-50">
            Trust Ledger &amp; Custody Shield
          </h2>
          <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
            Scroll to Inspect
          </span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-neutral-300">
          Direct wallet-to-wallet settlement — zero custody, zero pooled treasury risk, and 72-hour self-rescue guarantees.
        </p>
      </section>
    </div>
  );
}

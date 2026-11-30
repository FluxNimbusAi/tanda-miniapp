import Image from 'next/image';
import { auth } from '@/auth';
import { Page } from '@/components/PageLayout';
import { UserInfo } from '@/components/UserInfo';
import { WalletConnect } from '@/components/WalletConnect';
import { TandaBill } from '@/components/TandaBill';
import { ClaimSweep } from '@/components/ClaimSweep';
import { ViewPermissions } from '@/components/ViewPermissions';
import { NotificationConsent } from '@/components/NotificationConsent';
import { Marble, TopBar } from '@worldcoin/mini-apps-ui-kit-react';

// W2.5-3 (t_14b21fee, review-critical per Harley OPP-001): template residue
// PURGED from the app home - the demo Verify widget (pinned to the dead demo
// action that the PR #14 rp-signature allowlist 403s anyway) and the
// Pay/Transaction widgets that transacted real USDC to the template's demo
// username via MiniKit.getUserByUsername. Pay/ is deleted from the repo;
// Transaction/index.tsx SURVIVES per the W26-FIX CoS dual-preservation
// ruling (it carries landed #28 useUserOpStatus wiring; the demo transfer
// is stripped inside it) but is imported by no shipped page. The product
// path is TandaBill (which carries its own
// SEAT_JOIN_ACTION Verify). Gate: src/app/__tests__/templateResidue.golden.test.ts.
export default async function Home() {
  const session = await auth();

  return (
    <>
      <Page.Header className="p-0">
        <TopBar
          title="Home"
          // BATON-C-7 (t_21597b1f): at 360px the vendor row (px-6 + 2×gap-10
          // + 40px mark + 163px chip) overflows and the flex-1 truncate title
          // absorbs the deficit — "Home" rendered as "H…". Below the xs
          // breakpoint (375px) the gap tightens 40→16px and the chip swaps to
          // "Connect" (~61px), freeing ~130px so the title keeps full width.
          // 390/414 keep the untouched vendor gap-10 + long chip (acceptance).
          className="max-xs:gap-4"
          startAdornment={
            <Image
              src="/brand/navbar-mark.png"
              alt="TandaBill brand mark"
              width={40}
              height={40}
              unoptimized
              className="rounded-full"
              data-testid="navbar-brand-mark"
            />
          }
          endAdornment={
            <div className="flex items-center gap-2">
              {session?.user ? (
                <>
                  <p className="text-sm font-semibold capitalize max-w-[7.5rem] truncate">
                    {session.user.username}
                  </p>
                  <Marble
                    src={session.user.profilePictureUrl}
                    className="w-12"
                  />
                </>
              ) : (
                <p className="text-sm text-slate-400">
                  {/* BATON-C-7: long hint only fits >=375px; narrow phones get "Connect" */}
                  <span className="max-xs:hidden">Connect to see your profile</span>
                  <span className="xs:hidden">Connect</span>
                </p>
              )}
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col items-center justify-start gap-4 mb-16">
        <UserInfo />
        <WalletConnect />
        <NotificationConsent />
        <TandaBill />
        <ClaimSweep />
        <ViewPermissions />
      </Page.Main>
    </>
  );
}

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
          // BATON-C-7 (t_21597b1f) + BATON-C-12 (t_682ce7c7): at phone widths the
          // vendor row (px-6 + 2×gap-10 + 40px mark + 163px chip) overflows and the
          // flex-1 truncate title absorbs the deficit — "H…" at 360, sw 46 > cw 43
          // at 390. C-7's xs tier (375px) covered only Galaxy-class phones; C-12
          // extends the relief to <420px so the whole 360–414 band gets gap
          // 40→16px and the chip swaps to "Connect" (~61px), freeing ~130px so the
          // title keeps full width. >=420 fits the untouched vendor geometry.
          // NOTE (C-12 finding): the bang is load-bearing — the vendor ui-kit
          // chunk (e531…) ships UNLAYERED .gap-10{gap:2.5rem}, which beats any
          // layered Tailwind v4 utility regardless of source order; max-xs:gap-4
          // in #161 was cascade-dead (chip swap did all the work at 360).
          className="max-phone:gap-4!"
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
                  {/* BATON-C-7 + C-12: long hint only fits >=420px; phones get "Connect" */}
                  <span className="max-phone:hidden">
                    Connect to see your profile
                  </span>
                  <span className="phone:hidden">Connect</span>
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

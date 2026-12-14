'use client';
import { CircularIcon } from '@worldcoin/mini-apps-ui-kit-react';
import { CheckCircleSolid } from 'iconoir-react';
import { signOut, useSession } from 'next-auth/react';

/** 0x1234…abcd display floor for wallet addresses. */
const shortAddress = (address?: string): string | null => {
  if (typeof address === 'string' && /^0x[0-9a-fA-F]{40}$/.test(address)) {
    return `${address.slice(0, 6)}\u2026${address.slice(-4)}`;
  }
  return null;
};

/**
 * Minikit is only available on client side. Thus user info needs to be rendered on client side.
 * UserInfo component displays user information including profile picture, username, and verification status.
 * It uses the Marble component from the mini-apps-ui-kit-react library to display the profile picture.
 * S29B-1 (t_b3549dda):
 *  - Real sign-out lane: pre-fix signOut was exported from @/auth with ZERO call
 *    sites — there was no way to leave a session. This button uses next-auth's
 *    built-in signOut (cookie invalidation via /api/auth/signout) and lands on
 *    '/' where AuthButton's mount auto-auth re-fires = clean re-auth tap.
 *  - Display floor: username (World Profile) first; blank username falls back to
 *    the short wallet address (now a real session field post P0 fix) instead of
 *    rendering an empty label.
 */
export const UserInfo = () => {
  // Fetching the user state client side
  const session = useSession();

  const username = session?.data?.user?.username;
  const walletAddress = session?.data?.user?.walletAddress;
  const displayName = username || shortAddress(walletAddress) || 'Signed in';
  // S-29-D: signed-out must not claim a signed-in card next to the
  // connect affordance (sweep blocker: 'Signed In' + 'No wallet detected' both visible).
  if (!username && !walletAddress) return null;

  const onSignOut = () => {
    void signOut({ callbackUrl: '/' });
  };

  return (
    <div className="flex flex-row items-center justify-start gap-4 rounded-xl w-full border border-line bg-surface p-4">
      <span
        data-testid="user-avatar"
        aria-hidden
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-500/30 to-fuchsia-500/30 text-lg font-bold uppercase text-foreground ring-1 ring-white/15"
      >
        {(username || shortAddress(walletAddress) || "?").replace(/^@/, "").slice(0, 1).toUpperCase()}
      </span>
      <div className="flex flex-row items-center justify-center gap-3">
        <span className="text-lg font-semibold text-foreground">
          {displayName}
        </span>
        {session?.data?.user?.profilePictureUrl && (
          <CircularIcon size="sm" className="ml-0">
            <CheckCircleSolid className="text-blue-600" />
          </CircularIcon>
        )}
        <button
          type="button"
          data-testid="sign-out"
          onClick={onSignOut}
          className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full bg-[#38BDF8]/15 px-3 text-sm font-semibold text-[#38BDF8] ring-1 ring-inset ring-[#38BDF8]/50 hover:bg-[#38BDF8]/25"
        >
          Sign out
        </button>
      </div>
    </div>
  );
};

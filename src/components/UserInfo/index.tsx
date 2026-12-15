'use client';
import { CircularIcon } from '@worldcoin/mini-apps-ui-kit-react';
import { CheckCircleSolid } from 'iconoir-react';
import Image from 'next/image';
import { signOut, useSession } from 'next-auth/react';
import QRCode from 'qrcode';
import { useCallback, useEffect, useRef, useState } from 'react';

/** 0x1234…abcd display floor for wallet addresses. */
const shortAddress = (address?: string): string | null => {
  if (typeof address === 'string' && /^0x[0-9a-fA-F]{40}$/.test(address)) {
    return `${address.slice(0, 6)}\u2026${address.slice(-4)}`;
  }
  return null;
};

/**
 * Integer-only micro-USDC presets (10^6 atomic units; ES2017-safe BigInt(...) calls).
 * Avoids IEEE-754 floating-point currency math in receive-pass link building.
 */
export const PASS_AMOUNT_PRESETS_MICRO_USDC = [
  { id: 'any', label: 'Any', units: BigInt(0) },
  { id: '5', label: '$5', units: BigInt(5_000_000) },
  { id: '15', label: '$15', units: BigInt(15_000_000) },
  { id: '25', label: '$25', units: BigInt(25_000_000) },
  { id: '50', label: '$50', units: BigInt(50_000_000) },
] as const;

export function formatMicroUsdcWhole(units: bigint): string {
  const scale = BigInt(1_000_000);
  const whole = units / scale;
  const rem = units % scale;
  if (rem === BigInt(0)) return whole.toString();
  const cents = (rem / BigInt(10_000)).toString().padStart(2, '0');
  return `${whole.toString()}.${cents}`;
}

/**
 * Signed-in World Passport identity card + progressive-disclosure Split-with-me QR pass.
 * Preserves signed-out null guard, exact handle/address casing, whitespace-nowrap Sign out,
 * cascade-safe icon dimensions, Doherty <100ms status feedback, and Fitts >=44px/48px targets.
 */
export const UserInfo = () => {
  const session = useSession();
  const username = session?.data?.user?.username;
  const walletAddress = session?.data?.user?.walletAddress;
  const displayName = username || shortAddress(walletAddress) || 'Signed in';
  const shortWallet = shortAddress(walletAddress);

  const [copyStatus, setCopyStatus] = useState('');
  const [passOpen, setPassOpen] = useState(false);
  const [selectedUnits, setSelectedUnits] = useState<bigint>(BigInt(0));
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const splitPassToggleRef = useRef<HTMLButtonElement | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastStatusRef = useRef('');

  const announce = useCallback((text: string) => {
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    const next = text === lastStatusRef.current ? `${text}\u00A0` : text;
    lastStatusRef.current = next;
    setCopyStatus(next);
    statusTimerRef.current = setTimeout(() => setCopyStatus(''), 2200);
  }, []);

  const copyText = useCallback(
    async (value: string, label: string) => {
      try {
        if (navigator?.clipboard?.writeText) {
          await navigator.clipboard.writeText(value);
          announce(label);
          return;
        }
      } catch {
        /* fall through to legacy execCommand copy */
      }
      let ok = false;
      if (typeof document !== 'undefined') {
        const prev = document.activeElement as HTMLElement | null;
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
        document.body.append(ta);
        ta.select();
        try {
          ok = document.execCommand('copy');
        } catch {
          ok = false;
        } finally {
          ta.remove();
          prev?.focus({ preventScroll: true });
        }
      }
      announce(ok ? label : 'Copy unavailable on this device');
    },
    [announce],
  );

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, []);

  const passTarget = username || walletAddress || '';
  const amountParam =
    selectedUnits > BigInt(0) ? `&amount=${formatMicroUsdcWhole(selectedUnits)}` : '';
  const passUrl = passTarget
    ? `https://app.tandabill.world/create?to=${encodeURIComponent(passTarget)}${amountParam}`
    : '';

  useEffect(() => {
    if (!passOpen || !passUrl) return;
    let alive = true;
    QRCode.toDataURL(passUrl, {
      width: 264,
      margin: 1,
      color: { dark: '#090B10', light: '#ffffff' },
    })
      .then((url) => {
        if (alive) setQrDataUrl(url);
      })
      .catch(() => {
        if (alive) setQrDataUrl(null);
      });
    return () => {
      alive = false;
    };
  }, [passOpen, passUrl]);

  useEffect(() => {
    if (!passOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPassOpen(false);
        splitPassToggleRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [passOpen]);

  // S-29-D: signed-out must not claim a signed-in card next to the connect affordance.
  if (!username && !walletAddress) return null;

  const onSignOut = () => {
    void signOut({ callbackUrl: '/' });
  };

  const handleSharePass = async () => {
    if (!passUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Split a bill with me on TandaBill',
          text:
            selectedUnits > BigInt(0)
              ? `Split $${formatMicroUsdcWhole(selectedUnits)} with me ($0.00 fee, USDC or WLD)`
              : 'Split a bill with me ($0.00 fee, USDC or WLD)',
          url: passUrl,
        });
        announce('Share opened');
        return;
      } catch {
        /* user cancelled native sheet or share unavailable; fall back to copy */
      }
    }
    await copyText(passUrl, 'Receive link copied');
  };

  return (
    <section
      data-testid="userinfo-passport-card"
      className="flex w-full flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span
            data-testid="user-avatar"
            aria-hidden
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-500/30 to-fuchsia-500/30 text-lg font-bold uppercase text-foreground ring-1 ring-white/15"
          >
            <Image
              src="/brand/navbar-mark.png"
              alt=""
              width={48}
              height={48}
              unoptimized
              className="h-12 w-12 rounded-full object-contain"
              data-testid="profile-brand-shield"
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                data-testid="userinfo-identity"
                className="truncate text-base font-semibold text-foreground"
              >
                {displayName}
              </span>
              {session?.data?.user?.profilePictureUrl && (
                <CircularIcon size="sm" className="ml-0 shrink-0">
                  <CheckCircleSolid
                    className="text-sky-400"
                    style={{ width: 14, height: 14 }}
                  />
                </CircularIcon>
              )}
            </div>
            {username && shortWallet && (
              <p className="truncate font-mono text-xs text-slate-400">
                {shortWallet}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          data-testid="sign-out"
          onClick={onSignOut}
          className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-full bg-[#38BDF8]/15 px-3.5 text-sm font-semibold text-[#38BDF8] ring-1 ring-inset ring-[#38BDF8]/50 hover:bg-[#38BDF8]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          Sign out
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {username && (
          <button
            type="button"
            data-testid="userinfo-copy-handle"
            onClick={() => void copyText(username, '@handle copied')}
            className="inline-flex min-h-[44px] items-center rounded-full border border-neutral-700 bg-neutral-900/70 px-3 text-xs font-semibold text-neutral-200 hover:border-sky-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            Copy @handle
          </button>
        )}
        {walletAddress && (
          <button
            type="button"
            data-testid="userinfo-copy-wallet"
            onClick={() => void copyText(walletAddress, 'Address copied')}
            className="inline-flex min-h-[44px] items-center rounded-full border border-neutral-700 bg-neutral-900/70 px-3 text-xs font-semibold text-neutral-200 hover:border-sky-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            Copy address
          </button>
        )}
        <button
          ref={splitPassToggleRef}
          type="button"
          data-testid="userinfo-split-pass-toggle"
          aria-expanded={passOpen}
          onClick={() => setPassOpen((prev) => !prev)}
          className="ml-auto inline-flex min-h-[48px] items-center rounded-full bg-[#56CCF2]/15 px-4 text-xs font-bold text-[#56CCF2] ring-1 ring-inset ring-[#56CCF2]/50 hover:bg-[#56CCF2]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          {passOpen ? 'Hide split QR' : 'Split with me QR'}
        </button>
      </div>

      <span
        role="status"
        aria-live="polite"
        data-testid="userinfo-copy-status"
        className={`text-xs font-medium ${copyStatus ? 'text-emerald-300' : 'sr-only'}`}
      >
        {copyStatus}
      </span>

      {passOpen && (
        <div
          data-testid="userinfo-split-pass-panel"
          className="flex flex-col items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-950/75 p-4 text-center"
        >
          <div
            role="group"
            aria-label="Request amount presets"
            className="flex flex-wrap items-center justify-center gap-1.5"
          >
            {PASS_AMOUNT_PRESETS_MICRO_USDC.map((preset) => {
              const active = selectedUnits === preset.units;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`userinfo-pass-amt-${preset.id}`}
                  aria-pressed={active}
                  onClick={() => setSelectedUnits(preset.units)}
                  className={`inline-flex min-h-[44px] items-center rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    active
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:border-neutral-500'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              width={132}
              height={132}
              style={{ width: 132, height: 132 }}
              alt="Split with me QR code"
              data-testid="userinfo-split-pass-qr"
              className="rounded-xl bg-white p-1"
            />
          ) : (
            <div
              aria-hidden
              className="h-[132px] w-[132px] animate-pulse rounded-xl bg-neutral-800"
            />
          )}

          <p
            data-testid="userinfo-pass-caption"
            className="text-xs leading-relaxed text-neutral-300"
          >
            {selectedUnits > BigInt(0)
              ? `Friends scan to split $${formatMicroUsdcWhole(selectedUnits)} with you — $0.00 fee in USDC or WLD, private to your circle.`
              : 'Friends scan to split with you — $0.00 fee in USDC or WLD, private to your circle.'}
          </p>

          <button
            type="button"
            data-testid="userinfo-pass-share"
            onClick={() => void handleSharePass()}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-sky-500/20 px-4 text-sm font-bold text-sky-200 ring-1 ring-inset ring-sky-400/50 hover:bg-sky-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            Share or Copy Split Pass
          </button>
        </div>
      )}
    </section>
  );
};

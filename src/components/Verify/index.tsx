'use client';
import * as idkitNamespace from '@worldcoin/idkit';
import {
  IDKit,
  orbLegacy,
  proofOfHuman,
  type IDKitErrorCodes,
  type IDKitRequestWidgetProps,
  type IDKitResult,
  type Preset,
  type RpContext,
} from '@worldcoin/idkit';
import { Button, LiveFeedback } from '@worldcoin/mini-apps-ui-kit-react';
import { useRef, useState, type ComponentType } from 'react';
import { probeCapability } from '@/lib/capability';
import {
  SEAT_JOIN_ACTION,
  buildSeatVerifyProofBody,
  normalizeAddress,
  seatJoinSignal,
} from '@/lib/seatJoin';
import { PORTAL_APP_ID } from '@/lib/portalAnchors';

function resolveDesktopQrWidget(): ComponentType<IDKitRequestWidgetProps> | null {
  try {
    const candidate = (idkitNamespace as Record<string, unknown>)[
      'IDKitRequestWidget'
    ];
    return typeof candidate === 'function'
      ? (candidate as ComponentType<IDKitRequestWidgetProps>)
      : null;
  } catch {
    return null;
  }
}

/** Seat context for the W2-F1 real join: the bill whose roster the wallet sits
 *  on. When present the proof is cryptographically bound to it via
 *  signal = `${bill}:${wallet}` and verify-proof can fire seat_grants. */
export type SeatContext = { bill: string; wallet: string };

type DesktopQrSession = {
  rpContext: RpContext;
  resolvedAction: string;
  preset: Preset;
  billL: string | null;
  walletL: string | null;
};

function narrateRpSignatureHttpError(status: number): string {
  if (status === 401) {
    return 'Sign in with your wallet first, then tap Verify with World ID.';
  }
  if (status === 429) {
    return 'Too many verification attempts right now — wait a minute and try again.';
  }
  if (status === 503) {
    return 'World ID signing is temporarily paused — escrow funding and settlement still work normally.';
  }
  return 'World ID verification is unavailable right now — escrow funding and settlement still work normally without it.';
}

function narrateWidgetError(errorCode: IDKitErrorCodes | string): {
  note: string;
  allowLegacyRetry: boolean;
} {
  const code = String(errorCode ?? '');
  if (/user_rejected|cancelled|rejected|dismiss/i.test(code)) {
    return {
      note: 'World ID check cancelled (optional). Escrow funding and settlement continue normally.',
      allowLegacyRetry: false,
    };
  }
  if (/max_verifications/i.test(code)) {
    return {
      note: 'Your World ID verification is already recorded for this action — refreshing standing.',
      allowLegacyRetry: false,
    };
  }
  if (/credential_unavailable|failed_by_host_app/i.test(code)) {
    return {
      note: 'World ID 4.0 credential did not complete on your phone — retry in Compatibility Mode below if you verified on an Orb earlier.',
      allowLegacyRetry: true,
    };
  }
  if (/timeout|connection_failed|network/i.test(code)) {
    return {
      note: 'World App did not finish scanning the QR code — tap Verify with World ID to generate a fresh QR code.',
      allowLegacyRetry: true,
    };
  }
  return {
    note: 'World ID check did not finish in World App (optional — never blocks funding or settlement). If World ID 4.0 is still syncing, retry in Compatibility Mode below.',
    allowLegacyRetry: true,
  };
}

/**
 * World ID verification via IDKit (native World App and desktop QR web).
 * Server-side verification is mandatory in IDKit 4.x: /api/rp-signature
 * produces the RP signature (nonce = single-use replay key) and /api/verify-proof
 * forwards to the Developer Portal v4 endpoint.
 *
 * Dual-mode architecture:
 *  - Inside World App (or legacy test environments without IDKitRequestWidget):
 *    uses `IDKit.request(...).preset(...).pollUntilCompletion()` bounded at 90s.
 *  - On Desktop / external browsers: mounts `<IDKitRequestWidget>` with a live
 *    scannable QR code (`allow_legacy_proofs: true`), preventing the 90s silent hang.
 *
 * @see https://docs.world.org/mini-apps/commands/verify#verifying-the-proof
 */
export const Verify = ({
  action,
  seat,
  onVerified,
  compact = false,
}: {
  action: string;
  seat?: SeatContext;
  /** Fired after any seat-join attempt settles (granted true OR false) so the
   *  host panel can refresh badges — a 409 duplicate means the grant already
   *  exists and the badge, not the button, is the source of truth. */
  onVerified?: (granted: boolean) => void;
  compact?: boolean;
}) => {
  const [buttonState, setButtonState] = useState<
    'pending' | 'success' | 'failed' | undefined
  >(undefined);
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const [showLegacyFallback, setShowLegacyFallback] = useState(false);
  const [desktopSession, setDesktopSession] = useState<DesktopQrSession | null>(
    null,
  );
  const desktopSettledRef = useRef(false);

  const submitVerifyProof = async (
    rpId: string,
    idkitResponse: IDKitResult,
    billL: string | null,
    walletL: string | null,
  ): Promise<boolean> => {
    const response = await fetch('/api/verify-proof', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        seat
          ? buildSeatVerifyProofBody({
              rp_id: rpId,
              idkitResponse,
              bill: billL as string,
              wallet: walletL as string,
            })
          : { rp_id: rpId, idkitResponse },
      ),
    });

    if (response.ok === false) {
      return false;
    }
    const data = (await response.json()) as {
      success?: boolean;
      granted?: boolean;
    };
    // Seat join: verified AND granted. Account-level / demo: verified is enough.
    return seat
      ? data.success === true && data.granted === true
      : data.success === true;
  };

  const runVerify = async (mode: 'default' | 'legacy') => {
    setButtonState('pending');
    setErrorNote(null);
    setDesktopSession(null);
    desktopSettledRef.current = false;

    try {
      // Resolve the seat binding BEFORE touching IDKit: an invalid
      // bill:wallet pair can never be granted, so never start the proof.
      const billL = seat ? normalizeAddress(seat.bill) : null;
      const walletL = seat ? normalizeAddress(seat.wallet) : null;
      const signal = seat ? seatJoinSignal(seat.bill, seat.wallet) : '';
      if (seat && (signal === null || billL === null || walletL === null)) {
        setButtonState('failed');
        setErrorNote(
          'Connect a valid wallet address first. Escrow actions stay available.',
        );
        setTimeout(() => setButtonState(undefined), 2000);
        onVerified?.(false);
        return;
      }

      const resolvedAction = seat ? SEAT_JOIN_ACTION : action;

      // Server-side RP signature (IDKit 4.x mandatory backend duty).
      const rpRes = await fetch('/api/rp-signature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: resolvedAction }),
      });

      if (rpRes.ok === false) {
        setButtonState('failed');
        setErrorNote(narrateRpSignatureHttpError(rpRes.status));
        setTimeout(() => setButtonState(undefined), 2500);
        onVerified?.(false);
        return;
      }

      const rpSig = await rpRes.json();
      const rpContext: RpContext = {
        rp_id: rpSig.rp_id,
        nonce: rpSig.nonce,
        created_at: rpSig.created_at,
        expires_at: rpSig.expires_at,
        signature: rpSig.sig,
      };

      // Desktop / external browser readiness: open the real IDKit QR modal when
      // IDKitRequestWidget is present and we are not running inside World App.
      const DesktopQrWidget = resolveDesktopQrWidget();
      const canUseDesktopQrWidget =
        probeCapability() !== 'worldapp' && DesktopQrWidget !== null;

      if (canUseDesktopQrWidget) {
        const widgetPreset: Preset =
          mode === 'legacy'
            ? orbLegacy({ signal: seat ? (signal as string) : '' })
            : proofOfHuman({ signal: seat ? (signal as string) : '' });

        setDesktopSession({
          rpContext,
          resolvedAction,
          preset: widgetPreset,
          billL,
          walletL,
        });
        return;
      }

      // Native World App / MiniKit path (also keeps legacy-mocked goldens intact):
      const request = await IDKit.request({
        app_id: (process.env.NEXT_PUBLIC_APP_ID ?? PORTAL_APP_ID) as `app_${string}`,
        action: resolvedAction,
        rp_context: rpContext,
        allow_legacy_proofs: true,
      }).preset(
        seat
          ? mode === 'legacy'
            ? orbLegacy({ signal: signal as string })
            : proofOfHuman({ signal: signal as string })
          : orbLegacy({ signal: '' }),
      );

      // U7A (owner 12-14): pollUntilCompletion has no timeout — bound it to 90s.
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const timeoutGuard = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(
          () =>
            reject(
              new Error(
                'The World App portal took too long to respond — tap Try Again. Nothing was charged.',
              ),
            ),
          90_000,
        );
      });
      timeoutGuard.catch(() => {});
      const completion = await Promise.race([
        request.pollUntilCompletion(),
        timeoutGuard,
      ]);
      if (timeoutHandle) clearTimeout(timeoutHandle);

      if (!completion.success) {
        setButtonState('failed');
        const errCode = String((completion as { error?: unknown }).error ?? '');
        if (/cancel|reject|dismiss/i.test(errCode)) {
          setErrorNote(
            'World ID check cancelled (optional). Escrow funding and settlement continue normally.',
          );
          setShowLegacyFallback(false);
        } else {
          setErrorNote(
            'World ID check did not finish in World App (optional — never blocks funding or settlement). If World ID 4.0 is still syncing, retry in Compatibility Mode below.',
          );
          setShowLegacyFallback(Boolean(seat));
        }
        setTimeout(() => setButtonState(undefined), 2000);
        onVerified?.(false);
        return;
      }

      const granted = await submitVerifyProof(
        rpSig.rp_id,
        completion.result,
        billL,
        walletL,
      );
      if (granted) {
        setButtonState('success');
        setErrorNote(null);
        setShowLegacyFallback(false);
      } else {
        setButtonState('failed');
        setErrorNote(
          'Optional World ID proof could not be recorded right now. Escrow funding and settlement still work normally.',
        );
        setTimeout(() => setButtonState(undefined), 2000);
      }
      onVerified?.(granted);
    } catch {
      setButtonState('failed');
      setErrorNote(
        'World ID verification is unavailable right now — escrow funding and settlement still work normally without it.',
      );
      setTimeout(() => setButtonState(undefined), 2000);
      onVerified?.(false);
    }
  };

  const onClickVerify = () => void runVerify('default');

  return (
    <div className="grid w-full gap-3">
      {!compact && <p className="text-lg font-semibold">Verify</p>}
      <LiveFeedback
        label={{
          failed: 'Failed to verify',
          pending: 'Verifying',
          success: 'Verified',
        }}
        state={buttonState}
        className="w-full"
      >
        <Button
          onClick={onClickVerify}
          disabled={buttonState === 'pending'}
          size="lg"
          variant="primary"
          className="w-full"
        >
          Verify with World ID
        </Button>
      </LiveFeedback>

      {desktopSession && (() => {
        const DesktopQrWidget = resolveDesktopQrWidget();
        if (!DesktopQrWidget) return null;
        return (
        <DesktopQrWidget
          key={desktopSession.rpContext.nonce}
          open={true}
          onOpenChange={(nextOpen) => {
            if (nextOpen) return;
            const current = desktopSession;
            setDesktopSession(null);
            if (!desktopSettledRef.current && current) {
              desktopSettledRef.current = true;
              setButtonState(undefined);
              setErrorNote(
                'World ID check cancelled (optional). Escrow funding and settlement continue normally.',
              );
              onVerified?.(false);
            }
          }}
          app_id={(process.env.NEXT_PUBLIC_APP_ID ?? PORTAL_APP_ID) as `app_${string}`}
          action={desktopSession.resolvedAction}
          rp_context={desktopSession.rpContext}
          allow_legacy_proofs={true}
          preset={desktopSession.preset}
          autoClose={true}
          handleVerify={async (result) => {
            const granted = await submitVerifyProof(
              desktopSession.rpContext.rp_id,
              result,
              desktopSession.billL,
              desktopSession.walletL,
            );
            if (!granted) {
              throw new Error('World ID proof could not be verified');
            }
          }}
          onSuccess={() => {
            desktopSettledRef.current = true;
            setDesktopSession(null);
            setButtonState('success');
            setErrorNote(null);
            setShowLegacyFallback(false);
            onVerified?.(true);
          }}
          onError={(errorCode) => {
            desktopSettledRef.current = true;
            setDesktopSession(null);
            setButtonState('failed');
            const mapped = narrateWidgetError(errorCode);
            setErrorNote(mapped.note);
            setShowLegacyFallback(mapped.allowLegacyRetry);
            setTimeout(() => setButtonState(undefined), 2500);
            onVerified?.(false);
          }}
        />
        );
      })()}

      {errorNote && (
        <p role="status" className="text-xs leading-relaxed text-neutral-400">
          {errorNote}
        </p>
      )}
      {showLegacyFallback && (
        <button
          type="button"
          data-testid="verify-legacy-fallback"
          data-tap-tight
          disabled={buttonState === 'pending'}
          onClick={() => void runVerify('legacy')}
          className="min-h-[40px] self-start rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 disabled:opacity-40"
        >
          Retry with World ID Compatibility Mode
        </button>
      )}
    </div>
  );
};

'use client';
import { IDKit, orbLegacy, proofOfHuman, type RpContext } from '@worldcoin/idkit';
import { Button, LiveFeedback } from '@worldcoin/mini-apps-ui-kit-react';
import { useState } from 'react';
import {
  SEAT_JOIN_ACTION,
  buildSeatVerifyProofBody,
  normalizeAddress,
  seatJoinSignal,
} from '@/lib/seatJoin';
import { PORTAL_APP_ID } from '@/lib/portalAnchors';

/** Seat context for the W2-F1 real join: the bill whose roster the wallet sits
 *  on. When present the proof is cryptographically bound to it via
 *  signal = `${bill}:${wallet}` and verify-proof can fire seat_grants. */
export type SeatContext = { bill: string; wallet: string };

// SR-F1KP (Harley kill-pass): SEAT_JOIN_ACTION is the SINGLE exported source
// in @/lib/seatJoin. ACTION-FLIP (t_7f0f9775): its default now resolves to the
// live portal name 'tanda_bill_settlement' (legacy 'bill:confirm' still dual-
// accepted server-side); whatever it resolves to rides BOTH legs below.
// The same constant pins BOTH the rp-signature body AND the IDKit.request
// action: the signed message and the proof must carry an identical action
// string or portal verification fails in production. The old local duplicate
// here drifted from the lib export and the golden never asserted
// requestCfgs[0].action, so the drift shipped. Do not re-add a local copy.

/**
 * World ID verification via IDKit (native World App and web). Server-side
 * verification is mandatory in IDKit 4.x: /api/rp-signature produces the RP
 * signature (nonce = single-use replay key) and /api/verify-proof forwards to
 * the Developer Portal v4 endpoint.
 *
 * W2-F1 (t_92a43849): with `seat` set this is the REAL JOIN leg —
 *   rp-signature -> proofOfHuman({ signal: bill:wallet }) ->
 *   verify-proof { rp_id, idkitResponse, bill, wallet } -> seat_grants.
 * Success requires granted === true: a portal-verified proof that never
 * landed a seat_grants row is NOT a join (Harley P0: the old demo POSTed
 * { rp_id, idkitResponse } with an empty signal, so no grant could ever fire).
 * Without `seat` the component keeps the template demo behavior unchanged.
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

  const runVerify = async (mode: 'default' | 'legacy') => {
    setButtonState('pending');
    setErrorNote(null);
    try {
      // Resolve the seat binding BEFORE touching IDKit: an invalid
      // bill:wallet pair can never be granted, so never start the proof.
      const billL = seat ? normalizeAddress(seat.bill) : null;
      const walletL = seat ? normalizeAddress(seat.wallet) : null;
      const signal = seat ? seatJoinSignal(seat.bill, seat.wallet) : '';
      if (seat && (signal === null || billL === null || walletL === null)) {
        setButtonState('failed');
        setErrorNote('Connect a valid wallet address first. Escrow actions stay available.');
        setTimeout(() => setButtonState(undefined), 2000);
        onVerified?.(false);
        return;
      }

      // Server-side RP signature (IDKit 4.x mandatory backend duty).
      const rpRes = await fetch('/api/rp-signature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: seat ? SEAT_JOIN_ACTION : action }),
      });

      if (!rpRes.ok) {
        throw new Error('Failed to get RP signature');
      }

      const rpSig = await rpRes.json();
      const rpContext: RpContext = {
        rp_id: rpSig.rp_id,
        nonce: rpSig.nonce,
        created_at: rpSig.created_at,
        expires_at: rpSig.expires_at,
        signature: rpSig.sig,
      };

      // Use IDKit request API. Seat join requests the World ID 4.0
      // proof-of-human credential (legacy Orb fallback built into the preset)
      // with the bill:wallet binding as signal; the demo keeps orbLegacy.
      // SR-F1KP: with a seat the request action MUST be SEAT_JOIN_ACTION —
      // identical to the rp-signature body action above, so the signed
      // message and the proof carry the same string (portal verify gate).
      // The caller-supplied action never rides the seat lane; non-seat keeps
      // it untouched.
      const request = await IDKit.request({
        app_id: (process.env.NEXT_PUBLIC_APP_ID ?? PORTAL_APP_ID) as `app_${string}`,
        action: seat ? SEAT_JOIN_ACTION : action,
        rp_context: rpContext,
        allow_legacy_proofs: true,
      }).preset(
        seat
          ? mode === 'legacy'
            ? orbLegacy({ signal: signal as string })
            : proofOfHuman({ signal: signal as string })
          : orbLegacy({ signal: '' }),
      );

      // U7A (owner 12-14): pollUntilCompletion has no timeout — a portal
      // that never completes pinned "Verifying..." forever. Bound it to 90s
      // and fail soft with a retry hint instead.
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const timeoutGuard = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(
          () =>
            reject(
              new Error(
                "The World App portal took too long to respond — tap Try Again. Nothing was charged.",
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

      // Verify the proof on the server — seat join carries the bill+wallet
      // legs so verify-proof can enforce signal_hash binding
      // and write the seat_grants row through the indexer.
      const response = await fetch('/api/verify-proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          seat
            ? buildSeatVerifyProofBody({
                rp_id: rpSig.rp_id,
                idkitResponse: completion.result,
                bill: billL as string,
                wallet: walletL as string,
              })
            : { rp_id: rpSig.rp_id, idkitResponse: completion.result },
        ),
      });

      const data = await response.json();
      // Seat join: verified AND granted. Demo: verified is enough.
      const granted = seat
        ? data.success === true && data.granted === true
        : data.success === true;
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

  const onClickVerify = () => runVerify('default');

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
      {errorNote && (
        <p role="status" className="text-xs leading-relaxed text-neutral-400">
          {errorNote}
        </p>
      )}
      {showLegacyFallback && seat && (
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

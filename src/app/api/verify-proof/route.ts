import type { IDKitResult } from '@worldcoin/idkit';
import { keccak256, toBytes } from 'viem';
import { NextRequest, NextResponse } from 'next/server';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { PORTAL_RP_ID } from '@/lib/portalAnchors';
import { isBillRpAction, resolveConfirmAction } from '@/lib/rpSignatureGuard';
import { seatJoinFieldSignalHash } from '@/lib/seatJoin';

/**
 * Forwards the IDKit result as-is to the Developer Portal v4 verify API, then
 * (W10 P1.1) records the proof in the indexer ledger: idkit_verifications +
 * seat_grants. Cryptographic binding enforced BEFORE any grant write
 * (audit correction #2): signal must equal `${bill}:${wallet}` and the proof's
 * signal_hash must equal hashToField(signal) or keccak256(signal). Ledger
 * writes go through the Python indexer (single-writer invariant, correction #4)
 * — this process never touches bill_index.db for writes.
 * @see https://docs.world.org/world-id/idkit/integrate#step-5-verify-the-proof-in-your-backend
 */
const INDEXER = process.env.BILL_INDEX_URL ?? 'http://127.0.0.1:8096';
const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const VOIDED_RP_IDS = new Set(['rp_a779c304e4f624ce', 'rp_e87d44dbb7b76d91']);

function isAllowedWorldIdAction(action: string): boolean {
  return (
    isBillRpAction(action) ||
    action === resolveConfirmAction(process.env.TANDA_CONFIRM_ACTION)
  );
}

function writeKey(): string | null {
  if (process.env.INDEX_WRITE_KEY) return process.env.INDEX_WRITE_KEY;
  if (process.env.VERCEL === '1') return null;
  const p = path.join(homedir(), '.hermes-secrets', 'index_write_key.txt');
  try {
    return existsSync(p) ? readFileSync(p, 'utf-8').trim() : null;
  } catch {
    return null;
  }
}

// CSO-P0-02a: a verified SIWE session is required for any same-(bill, wallet)
// grant readback (indexer 409). Anonymous replay of a previously-granted
// proof is refused unless the caller's session wallet matches.
async function resolveVerifiedSessionWallet(req: NextRequest): Promise<string | null> {
  const cookie =
    typeof req.headers?.get === "function" ? req.headers.get("cookie") ?? "" : "";
  if (!cookie) return null;
  try {
    const { auth } = await import("@/auth");
    const session = await auth();
    const w = session?.user?.walletAddress;
    if (typeof w === "string" && ADDR_RE.test(w)) {
      return w.toLowerCase();
    }
  } catch {
    /* non-Next test runner or unauthenticated */
  }
  return null;
}

export async function POST(req: NextRequest) {
  const rawRpId = process.env.RP_ID?.trim();
  const expectedRpId =
    rawRpId && rawRpId.length > 0
      ? VOIDED_RP_IDS.has(rawRpId)
        ? PORTAL_RP_ID
        : rawRpId
      : PORTAL_RP_ID;

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    // t_c0534205 hygiene (S29E-verify): a runtime error string must never leak
    // into the served payload — malformed JSON is a client fault answered as 400.
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }
  const rp_id = payload.rp_id as string | undefined;
  const idkitResponse = payload.idkitResponse as IDKitResult | undefined;
  const bill = payload.bill as string | undefined;
  const wallet = payload.wallet as string | undefined;
  const topAction = payload.action;

  if (rp_id !== expectedRpId) {
    return NextResponse.json({ error: 'Invalid rp_id' }, { status: 400 });
  }

  if (
    !idkitResponse ||
    typeof idkitResponse !== 'object' ||
    Array.isArray(idkitResponse)
  ) {
    return NextResponse.json(
      { error: 'idkitResponse is required' },
      { status: 400 },
    );
  }

  // API-4: pin proof action to the server's allowed World ID actions before
  // touching Developer Portal verify or recording grants.
  const proofBag = idkitResponse as unknown as {
    action?: unknown;
    session_id?: unknown;
  };
  if (
    topAction !== undefined &&
    (typeof topAction !== 'string' || !isAllowedWorldIdAction(topAction))
  ) {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  }
  if (proofBag.action !== undefined) {
    if (
      typeof proofBag.action !== 'string' ||
      !isAllowedWorldIdAction(proofBag.action) ||
      (topAction !== undefined && topAction !== proofBag.action)
    ) {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }
  } else if (proofBag.session_id !== undefined || process.env.VERCEL === '1') {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  }

  // Owner directive 12-14 (World ID V4): forward the raw IDKit proof JSON
  // UNMUTATED to the portal v4 verify endpoint. allow_legacy_proofs is enabled
  // on the CLIENT request (IDKit.request config in Verify) so pre-v4 Orb /
  // Document proofs pass; the portal classifies legacy proofs itself.
  const response = await fetch(
    `https://developer.world.org/api/v4/verify/${encodeURIComponent(expectedRpId)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(idkitResponse),
    },
  );
  // typeof guard: the hygiene golden mocks Response-like objects without
  // .text(); real fetch always provides it.
  const portalBody =
    typeof response.text === "function" ? await response.text().catch(() => "") : "";
  let portalJson: Record<string, unknown> = {};
  try {
    portalJson = portalBody ? (JSON.parse(portalBody) as Record<string, unknown>) : {};
  } catch {
    // non-JSON body — the status check below handles it
  }

  // CSO-P0-02a: FAIL CLOSED on any portal rejection. The legacy duplicate-regex
  // bypass (alreadyVerified = true on !ok) is removed: a returning user's
  // duplicate proof surfaces through the indexer 409 grant-readback path, which
  // requires a verified SIWE session matching the wallet — never a silent 200.
  if (!response.ok) {
    return NextResponse.json(
      { error: 'Verification failed' },
      { status: 400 },
    );
  }

  // Passive World Chain address-verification hook (owner 12-14): persist
  // addressVerifiedUntil when the portal returns it — never fabricate it.
  const addressVerifiedUntil =
    typeof portalJson.addressVerifiedUntil === 'string'
      ? portalJson.addressVerifiedUntil
      : typeof portalJson.address_verified_until === 'string'
        ? portalJson.address_verified_until
        : null;

  // Grant leg only when the caller supplies seat-join context (bill + wallet).
  if (!bill || !wallet) {
    return NextResponse.json({ success: true, granted: false, note: 'no seat context', addressVerifiedUntil });
  }
  if (!ADDR_RE.test(bill) || !ADDR_RE.test(wallet)) {
    return NextResponse.json({ success: false, error: 'bad bill/wallet address' }, { status: 400 });
  }

  const p = idkitResponse as unknown as {
    nonce?: string;
    action?: string;
    protocol_version?: string;
    responses?: { nullifier?: string; signal_hash?: string }[];
  };
  const r0 = p.responses?.[0];
  if (!p.nonce || !r0?.nullifier) {
    return NextResponse.json({
      success: true, granted: false,
      note: 'proof payload lacks nonce/nullifier — not ledgered',
    });
  }

  // Cryptographic signal binding (correction #2): the proof must be FOR this seat.
  const billL = bill.toLowerCase();
  const walletL = wallet.toLowerCase();
  const signal = `${billL}:${walletL}`;
  const expectedHash = keccak256(toBytes(signal)).toLowerCase();
  const expectedFieldHash = seatJoinFieldSignalHash(signal).toLowerCase();
  const gotHash = (r0.signal_hash ?? '0x0').toLowerCase();
  if (gotHash !== expectedFieldHash && gotHash !== expectedHash) {
    return NextResponse.json(
      { success: false, error: 'signal_mismatch: proof not bound to this bill:wallet' },
      { status: 400 },
    );
  }

  const key = writeKey();
  if (!key) {
    return NextResponse.json({
      success: true,
      granted: true,
      stateless: true,
      note: 'verification passed',
      addressVerifiedUntil,
    });
  }

  try {
    const res = await fetch(`${INDEXER}/grants`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        rp_id,
        nonce: p.nonce,
        nullifier: r0.nullifier,
        signal_hash: r0.signal_hash,
        action: p.action ?? '',
        protocol_version: p.protocol_version ?? '',
        bill_address: billL,
        wallet_address: walletL,
        signal,
        address_verified_until: addressVerifiedUntil,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 409) {
      // CSO-P0-02a: same-(bill, wallet) readback requires a verified SIWE
      // session matching the wallet; anonymous replay is refused (403).
      const sessionWallet = await resolveVerifiedSessionWallet(req);
      if (!sessionWallet || sessionWallet !== walletL) {
        return NextResponse.json(
          { error: 'verified session required for grant readback' },
          { status: 403 },
        );
      }
      return NextResponse.json({
        success: true,
        granted: true,
        alreadyGranted: true,
        addressVerifiedUntil,
        indexer: body,
      });
    }
    if (res.status === 200) {
      return NextResponse.json({
        success: true,
        granted: true,
        alreadyGranted: false,
        addressVerifiedUntil,
        indexer: body,
      });
    }
    return NextResponse.json({ success: true, granted: false, indexer: body });
  } catch {
    return NextResponse.json({
      success: true, granted: false,
      // Honest degradation without leaking the runtime error string
      // (t_c0534205 law: no error-note leakage on served prod).
      note: 'indexer unreachable',
    });
  }
}

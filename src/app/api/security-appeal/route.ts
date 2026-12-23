import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getAddress, isAddress, verifyMessage } from "viem";
import {
  adjudicateInbound,
  getTrademarkQuarantineCount,
  sanitize,
  trademarkSweep,
  type AirlockVerdict,
} from "@/lib/inboundAirlock";

// /api/security-appeal: Wave U5-P0e + tanda-miniapp#427 fix-forward.
// Wallet-signed EIP-191 appeal against a sender block or quarantine.
// ALWAYS ends APPEAL_PENDING_OWNER_REVIEW: the airlock never self-clears a ban.
// Only the owner can unban. Zero plaintext stored: only SHA-256 hashes and
// bounded verdicts enter the in-memory review queue.

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8_192;
const MAX_QUEUE_ENTRIES = 256;

interface AppealQueueEntry {
  appeal_sha256: string;
  wallet_sha256: string;
  status: "APPEAL_PENDING_OWNER_REVIEW";
  airlock_verdict: AirlockVerdict;
  trademark_flagged: boolean;
  received_at: string;
}

const APPEAL_QUEUE: AppealQueueEntry[] = [];

function sha256Hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function enqueueHashOnlyAppeal(entry: AppealQueueEntry): void {
  if (APPEAL_QUEUE.length >= MAX_QUEUE_ENTRIES) {
    APPEAL_QUEUE.shift();
  }
  APPEAL_QUEUE.push(entry);
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      queue_depth: APPEAL_QUEUE.length,
      max_queue_entries: MAX_QUEUE_ENTRIES,
      trademark_quarantine_count: getTrademarkQuarantineCount(),
      pending_entries: APPEAL_QUEUE.map((entry) => ({
        appeal_sha256: entry.appeal_sha256,
        wallet_sha256: entry.wallet_sha256,
        status: entry.status,
        airlock_verdict: entry.airlock_verdict,
        trademark_flagged: entry.trademark_flagged,
        received_at: entry.received_at,
      })),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function POST(req: NextRequest) {
  const contentLen = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLen) && contentLen > MAX_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, code: "INVALID_APPEAL", error: "Appeal exceeds 8 KB limit." },
      { status: 413 },
    );
  }

  let body: { wallet?: string; signature?: string; message?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_APPEAL", error: "Malformed JSON." },
      { status: 400 },
    );
  }

  const rawWallet = typeof body.wallet === "string" ? body.wallet.trim() : "";
  const rawSignature = typeof body.signature === "string" ? body.signature.trim() : "";
  const rawMessage = typeof body.message === "string" ? body.message : "";

  if (!rawWallet || !rawSignature || !rawMessage) {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_APPEAL",
        error: "Wallet-signed appeal requires wallet, signature, and message.",
      },
      { status: 400 },
    );
  }

  if (!isAddress(rawWallet) || !/^0x[0-9a-fA-F]{130}$/.test(rawSignature)) {
    return NextResponse.json(
      { ok: false, code: "INVALID_APPEAL_SIGNATURE", error: "Invalid wallet or EIP-191 signature format." },
      { status: 401 },
    );
  }

  const wallet = getAddress(rawWallet);
  let validSig = false;
  try {
    validSig = await verifyMessage({
      address: wallet,
      message: rawMessage,
      signature: rawSignature as `0x${string}`,
    });
  } catch {
    validSig = false;
  }

  if (!validSig) {
    // Still screen unsigned/spoofed attempt through inboundAirlock without penalizing the typed wallet.
    const spoofCheck = adjudicateInbound({
      text: rawMessage,
      walletTyped: wallet,
      source: "security-appeal-invalid-sig",
    });
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_APPEAL_SIGNATURE",
        airlock_verdict: spoofCheck.verdict,
        trademark_flagged: spoofCheck.trademarks.length > 0,
        error: "EIP-191 signature verification failed.",
      },
      { status: 401 },
    );
  }

  const cleanedMessage = sanitize(rawMessage);
  const trademarks = trademarkSweep(rawMessage);
  const airlock = adjudicateInbound({
    text: rawMessage,
    walletSigned: wallet,
    source: "security-appeal",
  });
  const appealHash = sha256Hex(`${wallet}:${cleanedMessage}`);
  const walletHash = sha256Hex(wallet.toLowerCase());

  enqueueHashOnlyAppeal({
    appeal_sha256: appealHash,
    wallet_sha256: walletHash,
    status: "APPEAL_PENDING_OWNER_REVIEW",
    airlock_verdict: airlock.verdict,
    trademark_flagged: trademarks.length > 0 || airlock.trademarks.length > 0,
    received_at: new Date().toISOString(),
  });

  return NextResponse.json(
    {
      ok: true,
      status: "APPEAL_PENDING_OWNER_REVIEW",
      appeal_sha256: appealHash,
      airlock_verdict: airlock.verdict,
      trademark_flagged: trademarks.length > 0 || airlock.trademarks.length > 0,
      note: "Only the owner can unban. No automated clearance.",
    },
    { status: 202 },
  );
}
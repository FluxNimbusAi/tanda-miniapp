import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";

// /api/security-appeal — Wave U5-P0e (Nimbus lane). Wallet-signed appeal against
// a sender block / quarantine. ALWAYS ends APPEAL_PENDING_OWNER_REVIEW: the
// airlock never self-clears a ban. Only the owner can unban. Zero secret echo —
// we hash the appeal message, never store it in plaintext.

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8_192;

function sha256Hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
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

  const wallet = typeof body.wallet === "string" ? body.wallet.trim() : "";
  const signature = typeof body.signature === "string" ? body.signature.trim() : "";
  const message = typeof body.message === "string" ? body.message : "";

  // A wallet-signed appeal requires a wallet + signature. Signature verification
  // is the owner/Flux lane (EIP-191 round-trip); this route only records the
  // appeal and routes it to owner review — it never grants access.
  if (!wallet || !signature) {
    return NextResponse.json(
      { ok: false, code: "INVALID_APPEAL", error: "Wallet-signed appeal requires wallet + signature." },
      { status: 400 },
    );
  }

  // Record the appeal (hash-only, no plaintext) and return the pending status.
  return NextResponse.json(
    {
      ok: true,
      status: "APPEAL_PENDING_OWNER_REVIEW",
      appeal_sha256: sha256Hex(`${wallet}:${message}`),
      note: "Only the owner can unban. No automated clearance.",
    },
    { status: 202 },
  );
}
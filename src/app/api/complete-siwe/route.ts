export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { authorizeWallet } from "@/auth/authorize";

/**
 * Verifies a MiniKit / EIP-191 SIWE payload via the shared fail-closed
 * authorizeWallet oracle (HMAC server nonce, replay protection, expiration
 * and domain bounds, optional requestId correlation).
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { status: "error", isValid: false, error: "invalid_json_body" },
        { status: 400 },
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { status: "error", isValid: false, error: "invalid_json_body" },
      { status: 400 },
    );
  }

  const finalPayloadJson =
    typeof body.finalPayloadJson === "string"
      ? body.finalPayloadJson
      : body.payload && typeof body.payload === "object"
        ? JSON.stringify(body.payload)
        : undefined;

  const user = await authorizeWallet({
    nonce: body.nonce,
    signedNonce: body.signedNonce,
    finalPayloadJson,
    requestId: body.requestId,
  });

  if (!user) {
    return NextResponse.json(
      { status: "error", isValid: false, error: "siwe_verification_failed" },
      { status: 401 },
    );
  }

  return NextResponse.json(
    {
      status: "success",
      isValid: true,
      address: user.walletAddress,
      username: user.username,
    },
    { status: 200 },
  );
}

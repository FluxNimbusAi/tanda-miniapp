/* M6 P1 browser-auth lane: signed nonce pair minted SERVER-SIDE (HMAC secret
   never leaves the server). Mirrors exactly the triplet shape authorizeWallet
   already verifies (nonce + signedNonce + finalPayloadJson{message,signature}
   via vendored verifySiweMessage). Same lifetime/replay posture as the MiniKit
   path — this endpoint adds no new authority: a signed pair still only yields
   a session when the CLIENT proves key ownership by signing the SIWE message. */
import { NextResponse } from "next/server";
import { getNewNonces } from "@/auth/wallet/server-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { nonce, signedNonce } = await getNewNonces();
    return NextResponse.json({ nonce, signedNonce });
  } catch {
    return NextResponse.json(
      { error: "auth nonce oracle unavailable" },
      { status: 503 },
    );
  }
}

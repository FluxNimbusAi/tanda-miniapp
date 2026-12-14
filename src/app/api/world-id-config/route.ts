import { NextResponse } from "next/server";

import { CONFIRM_ACTION_DEFAULT } from "@/lib/rpSignatureGuard";
import { PORTAL_APP_ID, PORTAL_RP_ID } from "@/lib/portalAnchors";

export const runtime = "nodejs";

// Owner directive 12-14 (World ID V4 / TFH Block-9 runtime check): zero-secret
// public config. Exposes ONLY portal-recorded anchors — never RP_SIGNING_KEY,
// never the internal bearer key — so clients and Block-9 checks can verify the
// wiring without touching secret lanes. All values ride SSOT constants
// (portalAnchors + rpSignatureGuard); nothing is re-literalized here.
export async function GET() {
  return NextResponse.json({
    appId: PORTAL_APP_ID,
    rpId: PORTAL_RP_ID,
    action: CONFIRM_ACTION_DEFAULT,
    verifierUrl: `https://developer.world.org/api/v4/verify/${PORTAL_RP_ID}`,
    allowLegacyProofs: true,
  });
}

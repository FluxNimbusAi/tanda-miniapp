// World ID config route suite (owner directive 12-14, TFH Block-9 runtime check).
// Zero-secret contract: the public GET must expose portal anchors ONLY —
// never RP_SIGNING_KEY or any internal key — and must mirror SSOT values.
import { describe, expect, it } from "vitest";

import { CONFIRM_ACTION_DEFAULT } from "@/lib/rpSignatureGuard";
import { PORTAL_APP_ID, PORTAL_RP_ID } from "@/lib/portalAnchors";

import { GET } from "../route";

describe("GET /api/world-id-config", () => {
  it("returns the portal-recorded anchors + verifier endpoint from SSOT", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      appId: PORTAL_APP_ID,
      rpId: PORTAL_RP_ID,
      action: CONFIRM_ACTION_DEFAULT,
      verifierUrl: `https://developer.world.org/api/v4/verify/${PORTAL_RP_ID}`,
      allowLegacyProofs: true,
    });
  });

  it("pins the live team app + RP ids exactly (no retired anchors)", async () => {
    const body = await (await GET()).json();
    expect(body.appId).toBe("app_e691f66620f3537878f639160a0e31f7");
    expect(body.rpId).toBe("rp_4fbd445435612f67");
    expect(body.action).toBe("tanda_bill_settlement");
    expect(body.verifierUrl).toBe(
      "https://developer.world.org/api/v4/verify/rp_4fbd445435612f67",
    );
    expect(body.allowLegacyProofs).toBe(true);
  });

  it("never leaks secret material (zero-secret contract)", async () => {
    const body = await (await GET()).json();
    const keys = Object.keys(body).join(",").toLowerCase();
    expect(keys).not.toMatch(/key|secret|signing|internal|bearer/);
    const raw = JSON.stringify(body).toLowerCase();
    expect(raw).not.toContain("rp_signing_key");
    expect(raw).not.toContain("rp_internal_key");
    expect(raw).not.toContain("signing_key");
  });
});

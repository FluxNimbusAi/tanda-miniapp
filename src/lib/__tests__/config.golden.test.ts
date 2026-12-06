// CONFIG SSOT golden (t_e2e1f9a1-1, owner 2026-12-01): every value in
// src/lib/config.ts is a pinned contract. A silently mutated app_id, chain id,
// router pin, token address or social handle must fail CI, not ship.
import { CONFIG } from "@/lib/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("config SSOT [t_e2e1f9a1]", () => {
  it("pins the ratified identity + chains", () => {
    expect(CONFIG.miniApp.appId).toBe("app_d3f03e8bce15b7c4580069bf4ea882c2");
    // #247 BUNDLE-CLEAN: chains.testnetId and the worldId router/verifier block
    // are DELETED from the SSOT (dead config whose 4801 literals shipped in
    // every env=480 chunk) — the anchors live, folded, in config/worldChainAnchors.ts.
    expect(CONFIG.chains.mainnetId).toBe(480);
    expect(CONFIG.chains).not.toHaveProperty("testnetId");
    expect(CONFIG).not.toHaveProperty("worldId");
    expect(CONFIG.chains.explorerTxBase).toBe("https://sepolia.worldscan.org/tx/");
    // RETIRED 12-06 (TOKEN_REBUILD_GATE M1-M7): Fusion token 0x41037758... and
    // app_037888545... are do-not-cite until the rebuilt token ships. The SSOT must
    // carry NO retired reference; symbol stays for loyalty copy only.
    expect(CONFIG.tanda).not.toHaveProperty("token");
    expect(CONFIG.tanda).not.toHaveProperty("fusionUrl");
    expect(CONFIG.tanda).not.toHaveProperty("launchpadAppId");
    expect(CONFIG.tanda.symbol).toBe("$TANDA");
  });
  it("pins the official social assets", () => {
    expect(CONFIG.social.x).toBe("https://x.com/TandaBill");
    expect(CONFIG.social.telegram).toBe("https://t.me/TandaBill");
    expect(CONFIG.social.email).toBe("support@fluxnimbusai.com");
  });
  it("PRODUCT LAW: $TANDA never enters the settlement code path", () => {
    // config.ts itself is the only file allowed to name the token; the settle
    // libs (snapshot-view, settlementVector, chainBill, claims) must not.
    for (const f of [
      "src/lib/snapshot-view.ts", "src/lib/settlementVector.ts",
      "src/lib/chainBill.ts", "src/app/api/claims/route.ts",
      "src/components/CreateBillForm/index.tsx",
    ]) {
      const t = readFileSync(resolve(process.cwd(), f), "utf8");
      expect(t, f + " must not reference the $TANDA token").not.toMatch(/\$TANDA|41037758|CONFIG\.tanda/i);
    }
  });
});

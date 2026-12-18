// CONFIG SSOT golden (t_e2e1f9a1-1, owner 2026-12-01): every value in
// src/lib/config.ts is a pinned contract. A silently mutated app_id, chain id,
// router pin, token address or social handle must fail CI, not ship.
import { CONFIG } from "@/lib/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

export function stripCodeComments(src: string): string {
  let out = "";
  let i = 0;
  const n = src.length;

  function prevNonWsChar(): string {
    for (let k = out.length - 1; k >= 0; k--) {
      if (!/\s/.test(out[k])) return out[k];
    }
    return "";
  }

  function skipQuoted(quote: string): void {
    out += src[i++];
    while (i < n) {
      const ch = src[i];
      if (ch === "\\" && i + 1 < n) {
        out += ch + src[i + 1];
        i += 2;
        continue;
      }
      out += ch;
      i++;
      if (ch === quote) break;
    }
  }

  function skipRegex(): void {
    out += src[i++];
    let inClass = false;
    while (i < n) {
      const ch = src[i];
      if (ch === "\\" && i + 1 < n) {
        out += ch + src[i + 1];
        i += 2;
        continue;
      }
      if (ch === "[") inClass = true;
      else if (ch === "]") inClass = false;
      out += ch;
      i++;
      if (ch === "/" && !inClass) break;
      if (ch === "\n") break;
    }
  }

  function skipTemplate(): void {
    out += src[i++];
    while (i < n) {
      const ch = src[i];
      if (ch === "\\" && i + 1 < n) {
        out += ch + src[i + 1];
        i += 2;
        continue;
      }
      if (ch === "$" && src[i + 1] === "{") {
        out += "${";
        i += 2;
        scanUntilBraceClose();
        continue;
      }
      out += ch;
      i++;
      if (ch === "`") break;
    }
  }

  function scanUntilBraceClose(): void {
    let depth = 1;
    while (i < n && depth > 0) {
      const ch = src[i];
      if (ch === "'" || ch === '"') {
        skipQuoted(ch);
      } else if (ch === "`") {
        skipTemplate();
      } else if (ch === "/" && src[i + 1] === "/") {
        i += 2;
        while (i < n && src[i] !== "\n") i++;
      } else if (ch === "/" && src[i + 1] === "*") {
        i += 2;
        while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
        if (i < n) i += 2;
        out += " ";
      } else {
        if (ch === "{") depth++;
        else if (ch === "}") depth--;
        out += ch;
        i++;
      }
    }
  }

  while (i < n) {
    const ch = src[i];
    if (ch === "'" || ch === '"') {
      skipQuoted(ch);
    } else if (ch === "`") {
      skipTemplate();
    } else if (ch === "/" && src[i + 1] === "/") {
      i += 2;
      while (i < n && src[i] !== "\n") i++;
    } else if (ch === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
      if (i < n) i += 2;
      out += " ";
    } else if (ch === "/" && "=([,:;!?&|+-~^%<>{}".includes(prevNonWsChar() || "=")) {
      skipRegex();
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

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
    expect(CONFIG.social.email).toBe("tandabill-support@agentmail.to");
  });
  it("stripCodeComments strips comments while keeping string URLs and real references", () => {
    const sample = [
      'const u = "https://tandabill.world";',
      "// Sacred Checkout forbids $TANDA and 41037758",
      "{/* zero $TANDA / stake vocabulary here */}",
      'const live = "$TANDA";',
    ].join("\n");
    const cleaned = stripCodeComments(sample);
    expect(cleaned).toContain("https://tandabill.world");
    expect(cleaned).not.toContain("41037758");
    expect(cleaned).not.toContain("stake vocabulary");
    expect(cleaned).toContain('"$TANDA"');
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
      const codeOnly = stripCodeComments(t);
      expect(codeOnly, f + " must not reference the $TANDA token").not.toMatch(/\$TANDA|41037758|CONFIG\.tanda/i);
    }
  });
});

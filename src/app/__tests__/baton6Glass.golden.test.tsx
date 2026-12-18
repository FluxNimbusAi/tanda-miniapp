// BATON-6 (t_b6000001) glass-catch goldens. Law 1: rendered pixels outrank
// code — the resize grabber still rendered on glass at /create despite
// resize-none existing in source, so the CSS TEXT CONTRACT here pins the
// unlayered rule that actually wins the cascade (BATON-C-5 law), plus the
// shell clearance and the worldscan tx anchor.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
const src = (rel: string) =>
  readFileSync(resolve(process.cwd(), "src", rel), "utf8");

describe("BATON-6 glass law [t_b6000001]", () => {
  it("textarea resize:none rule exists UNLAYERED (outside @layer base)", () => {
    const ruleAt = css.search(/^textarea\s*\{/m);
    expect(ruleAt, "unlayered textarea rule must exist").toBeGreaterThan(-1);
    const layerAt = css.indexOf("@layer base");
    expect(ruleAt, "rule must sit outside the @layer base block").toBeLessThan(layerAt);
    const block = css.slice(ruleAt, css.indexOf("}", ruleAt));
    expect(block).toContain("resize: none");
  });

  it("shell clearance: unlayered main scroller rule with calc(7rem + safe-area + kb-inset)", () => {
    // M6B (t_9d4e6a12): clearance calc now absorbs the iOS keyboard inset var.
    // glass-physics law (2nd owner mirror): fixed-nav descendants cannot add
    // scroll space; the ONLY legitimate clearance target is main (measured scroller).
    const m = css.match(/main\s*\{[^}]*padding-bottom:\s*calc\(7rem \+ env\(safe-area-inset-bottom\) \+ var\(--kb-inset, 0px\)\)/);
    expect(m, "7rem + inset clearance rule must exist").not.toBeNull();
  });

  it("footer/community links get active sky styling", () => {
    const m = css.match(/footer a\s*\{[^}]*color: var\(--color-sky-500\)/);
    expect(m, "footer a must use the sky accent").not.toBeNull();
  });

  it("settlement tx rows anchor through CONFIG.chains.explorerTxBase", () => {
    const explorer = src("components/Explorer/index.tsx");
    expect(explorer).toContain("CONFIG.chains.explorerTxBase");
    // #241 cutover (2026-12-03): the base is SINGLE-SOURCED through
    // chainProfile, never a per-file URL literal — rehearsal URL by default,
    // mainnet URL on 480-profile builds (config.golden pins the resolved
    // value; this pin keeps the resolution law).
    expect(src("lib/config.ts")).toContain("explorerTxBase: CHAIN.explorerTxBase");
    expect(src("config/chainProfile.ts")).toContain("sepolia.worldscan.org/tx/");
  });

  it("Transaction comment resolves through the profile explorer base, never mainnet worldscan", () => {
    const tx = src("components/Transaction/index.tsx");
    expect(tx).toContain("explorerTxBase");
    expect(tx).not.toMatch(/https:\/\/worldscan\.org\/address/);
  });

  it("/create split label is honest total, not 'per seat'", () => {
    const form = src("components/CreateBillForm/index.tsx");
    expect(form).toContain("Total: $");
    expect(form).not.toContain("per seat");
  });

  it("/profile: visible Save-standard h1; owner-ordered WA deep link mounted (Wave V-CONTINUITY)", () => {
    const page = src("app/(protected)/profile/page.tsx");
    expect(page).toMatch(/<h1[^>]*data-testid="profile-heading"/);
    expect(page).toMatch(/Passport &(?:amp;)? Standing/);
    expect(page).toContain("<AuthButton />");
    // U6-A (owner directive 2026-12-14, gm_20261214_flux_0256 item 3)
    // SUPERSEDES the OG-POLISH 12-04 absence pin: the owner now orders the
    // "Open TandaBill in World App →" deep link on /profile (fix4Cta carries
    // the full mount law; the retired bare worldapp-cta literal stays dead).
    expect(page).toMatch(/<OpenInWorldApp\b[^>]*path=["']\/profile["']/);
    expect(page).not.toMatch(/worldapp-cta/);
  });
});

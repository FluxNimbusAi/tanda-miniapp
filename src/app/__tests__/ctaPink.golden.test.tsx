// BATON-C-10 (t_f61e9e2d) CTA-pink golden. Regression class pinned here:
// the ui-kit bundle ships UNLAYERED styles (preflight button{background:
// transparent} + light utilities), and an unlayered rule beats every layered
// Tailwind utility regardless of specificity (BATON-C-5 law). FIX-1's global
// slate fill (`button:not([data-tap-tight])`) therefore silently clobbered
// the authored bg-rose-500 on every primary CTA — run755/756 prod census:
// ZERO #FF3B9A pixels on all 7 app routes. Contract: (1) rose-500 maps to the
// C-Polish neon pink, (2) the slate fill EXCLUDES [data-cta], (3) the pink
// rule for [data-cta] exists UNLAYERED (outside the @layer base block) and
// derives from the @theme token — no raw hex — (4) every create/fund/claim
// CTA carries the data-cta escape hatch. CSS text presence is the contract;
// render proof lives in the CDP sweep lane.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
const src = (rel: string) =>
  readFileSync(resolve(process.cwd(), "src", rel), "utf8");

describe("C-10 primary-CTA pink law [t_f61e9e2d]", () => {
  it("rose-500 @theme stop is the v3.0 Barbie Pink #EC4899", () => {
    const m = css.match(/--color-rose-500:\s*(#[0-9a-fA-F]{6})/);
    expect(m, "rose-500 must be mapped in @theme").not.toBeNull();
    expect(m![1].toUpperCase()).toBe("#EC4899");
  });

  it("slate global button fill excludes [data-cta]", () => {
    expect(
      css,
      "FIX-1 slate rule must scope out data-cta buttons"
    ).toMatch(/button:not\(\[data-tap-tight\]\):not\(\[data-cta\]\)\s*\{/);
  });

  it("pink [data-cta] rule exists unlayered and derives from the token", () => {
    const ruleAt = css.search(/button\[data-cta\]\s*\{/);
    expect(ruleAt, "button[data-cta] pink rule must exist").toBeGreaterThan(-1);
    const block = css.slice(ruleAt, css.indexOf("}", ruleAt));
    expect(block).toContain("var(--color-rose-500)");
    // Must sit OUTSIDE the @layer base block (unlayered beats the bundle's
    // unlayered preflight by specificity; inside a layer it would lose).
    const layerAt = css.indexOf("@layer base");
    expect(layerAt).toBeGreaterThan(-1);
    const openAt = css.indexOf("{", layerAt);
    let depth = 0;
    let layerEnd = -1;
    for (let i = openAt; i < css.length; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") {
        depth--;
        if (depth === 0) {
          layerEnd = i;
          break;
        }
      }
    }
    expect(ruleAt, "[data-cta] rule must stay unlayered").toBeGreaterThan(
      layerEnd
    );
  });

  it("every create/fund/claim CTA carries data-cta", () => {
    const ctaSites: Array<[string, string]> = [
      ["components/CreateBillForm/index.tsx", 'data-testid="create-submit"'],
      ["components/ClaimSweep/index.tsx", 'data-testid="claim-sweep-cta"'],
      ["components/ConfirmPreview/index.tsx", 'data-testid="confirm-sign"'],
      ["components/EmptyState/index.tsx", 'data-testid="empty-cta-create"'],
    ];
    for (const [file, testid] of ctaSites) {
      const body = src(file);
      const at = body.indexOf(testid);
      expect(at, `${file} must keep its ${testid}`).toBeGreaterThan(-1);
      // data-cta must sit on the same element — scan the tag opening around it.
      const tag = body.slice(Math.max(0, at - 400), at + 400);
      expect(tag, `${file}: CTA must carry data-cta`).toContain("data-cta");
    }
    // BillScreen action-verb Sign buttons render per-action rows.
    expect(src("components/BillScreen/index.tsx")).toContain("data-cta");
  });

  it("no CTA still ships the old bg-white/text-black markup", () => {
    for (const file of [
      "components/CreateBillForm/index.tsx",
      "components/BillScreen/index.tsx",
    ]) {
      expect(src(file), `${file}: no bg-white CTA markup`).not.toContain(
        "bg-white"
      );
      expect(src(file), `${file}: no text-black CTA markup`).not.toContain(
        "text-black"
      );
    }
  });
});

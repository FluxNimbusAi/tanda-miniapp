// BATON-C-16 (t_c30bea3f) geist-font golden: body must render on the shipped
// Geist variable font, never on the ui-kit's remote TWK stack.
// Regression class pinned here: the vendored @worldcoin/mini-apps-ui-kit-react
// stylesheet (dist/globals.css, imported in layout.tsx) declares --font-sans =
// "TWK Lausanne" with @font-face src on mini-apps-ui-kit.world.org. That font
// never loads in prod (run774: document.fonts.check false 14/14 app probes —
// remote, commercial, never vendored), and the old body rule
// `font-family: var(--font-sans), …` computed to a TWK/Arial stack: the whole
// app rendered Arial while src/fonts/Geist-Variable.woff2 sat unused.
// If either guard below drifts (body back onto var(--font-sans), or the
// :root redirect removed), the Arial regression returns — this fails.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
const layout = readFileSync(resolve(process.cwd(), "src/app/layout.tsx"), "utf8");

/** All @layer block index ranges [start, end] — rules outside every range are
 *  unlayered and therefore beat layered output regardless of specificity
 *  (BATON-C-5 lesson). */
function layerRanges(src: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const re = /@layer\s+[\w-\s]+\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 0;
    for (let i = src.indexOf("{", m.index); i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") {
        depth--;
        if (depth === 0) {
          ranges.push([m.index, i]);
          break;
        }
      }
    }
  }
  return ranges;
}

describe("BATON-C-16 Geist brand font [t_c30bea3f]", () => {
  it("body rule resolves on --font-geist-sans directly, not kit --font-sans", () => {
    const m = css.match(/(^|\n)\s*body\s*\{[^}]*font-family:\s*([^;]+);/);
    expect(m, "body must carry an explicit font-family rule").not.toBeNull();
    expect(m![2]).toContain("var(--font-geist-sans)");
    expect(m![2]).not.toMatch(/var\(--font-sans\)/);
  });

  it(":root redirects --font-sans onto the Geist stack (kit components follow)", () => {
    const redirect = css.match(/--font-sans:\s*([^;]+);/);
    expect(redirect, "app must ship a --font-sans redirect").not.toBeNull();
    expect(redirect![1]).toContain("var(--font-geist-sans)");
    // The redirect must NEVER resolve back to the never-shipped kit font.
    expect(css).not.toMatch(/--font-sans:[^;]*TWK/);
  });

  it("the redirect is unlayered so it beats kit + theme-layer output", () => {
    const at = css.indexOf("--font-sans: var(--font-geist-sans)");
    expect(at).toBeGreaterThan(-1);
    for (const [s, e] of layerRanges(css)) {
      expect(
        at < s || at > e,
        `--font-sans redirect must sit outside @layer block ${s}..${e}`
      ).toBe(true);
    }
  });

  it("layout.tsx still defines the --font-geist-sans variable the CSS depends on", () => {
    expect(layout).toMatch(/variable:\s*['"]--font-geist-sans['"]/);
    expect(layout).toMatch(/src:\s*['"]\.\.\/fonts\/Geist-Variable\.woff2['"]/);
  });
});

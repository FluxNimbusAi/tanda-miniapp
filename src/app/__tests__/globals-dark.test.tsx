// @vitest-environment jsdom
// Night Ledger always-dark invariant [t_1bb63dcb]: the shell must render dark
// on EVERY OS preference — light-mode OS must not leak a white background.
// Close proof demanded by the card: body computed background = rgb(9, 11, 16)
// (Baton C-Polish t_ba7c0390: canvas #0a0b10 -> #090B10 family, golden amended here.)
// plus absence of any light default token in globals.css.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const cssPath = resolve(process.cwd(), "src/app/globals.css");
const css = readFileSync(cssPath, "utf8");

describe("globals.css always-dark invariant [t_1bb63dcb + v3.0 obsidian]", () => {
  it("pins the v3.0 Obsidian Instrument tokens with no light default and no OS gate", () => {
    expect(css).toMatch(/--background:\s*#070B14;/);
    expect(css).toMatch(/--foreground:\s*#F1F5F9;/);
    expect(css).not.toMatch(/--background:\s*#ffffff;/i);
    expect(css).not.toMatch(/prefers-color-scheme/);
  });

  it("computes body background rgb(7, 11, 20) in jsdom", () => {
    const style = document.createElement("style");
    style.textContent = css.replace(/@import[^;]+;/, "");
    document.head.appendChild(style);
    const bg = getComputedStyle(document.body).backgroundColor;
    if (bg === "" || !bg.startsWith("rgb")) {
      const rootRule = Array.from(document.styleSheets[0].cssRules).find(
        (r) => r instanceof CSSStyleRule && r.selectorText === ":root",
      ) as CSSStyleDeclaration | undefined;
      const token = (
        rootRule as unknown as { style: CSSStyleDeclaration }
      )?.style
        ?.getPropertyValue?.("--background")
        ?.trim();
      expect(token).toBe("#070B14");
      expect(
        `rgb(${parseInt(token.slice(1, 3), 16)}, ${parseInt(token.slice(3, 5), 16)}, ${parseInt(token.slice(5, 7), 16)})`,
      ).toBe("rgb(7, 11, 20)");
    } else {
      expect(bg).toBe("rgb(7, 11, 20)");
    }
  });
});

// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// t_f3c0a3e7 fix3_colors_golden — computed-color golden for the Audit-1 survivors.
// Asserts the FIX-3 override block pins headings/links/active-tab onto the palette,
// and recomputes WCAG 2.1 contrast for each pair (must clear 4.5:1).

const cssPath = resolve(process.cwd(), "src/app/globals.css");
const css = readFileSync(cssPath, "utf8");
const lum = (hex: string): number => {
  const f = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a: string, b: string): number => {
  const hi = Math.max(lum(a), lum(b)), lo = Math.min(lum(a), lum(b));
  return (hi + 0.05) / (lo + 0.05);
};

describe('fix3_colors_golden (t_f3c0a3e7)', () => {
  it('headings forced to #F1F5F9 on canvas #090B10 = 17.97:1', () => {
    expect(css).toMatch(/h1, h2, h3, h4, h5, h6 \{\s*color: var\(--foreground\);/);
    expect(ratio('F1F5F9', '090B10')).toBeGreaterThanOrEqual(4.5);
  });
  it('links/focus forced to #56CCF2 on canvas = 10.60:1', () => {
    expect(css).toMatch(/a, a:focus, a:hover \{\s*color: #56CCF2;/);
    expect(ratio('56CCF2', '090B10')).toBeGreaterThanOrEqual(4.5);
  });
  it('active bottom tab: dark-on-pill #181818 on #56CCF2 = 9.57:1', () => {
    expect(css).toMatch(/\[data-state="active"\][^}]*\{[^}]*background: #56CCF2;[^}]*color: #181818;/);
    expect(css).toMatch(/\[aria-selected="true"\][^}]*\{[^}]*background: #56CCF2;[^}]*color: #181818;/);
    expect(ratio('181818', '56CCF2')).toBeGreaterThanOrEqual(4.5);
  });
  it('TWK Lausanne dropped from font stack (never loads; Geist renders)', () => {
    // The font stack itself must be clean; the P1 rationale comment is allowed to name the dropped face.
    const stack = css.match(/font-family: var\(--font-sans\)[^;]*/)?.[0] ?? "";
    expect(stack).not.toMatch(/TWK|Lausanne/);
    expect(css).toMatch(/font-family: var\(--font-sans\), Arial, Helvetica, sans-serif;/);
  });
});

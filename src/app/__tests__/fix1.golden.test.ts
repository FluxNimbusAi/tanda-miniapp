// BATON FIX-1 goldens (Flux, t_f1x000a1) — pin the four proven legs.
// Leg 1: font-var mount must live on <html> (root cause: bare <html> made
// --font-geist-sans unresolvable at html -> UA serif on all routes).
// Leg 2: ui-kit dark token inversion in globals.css.
// Leg 3: shield brand mark reaches TopBars — every shipped TopBar route renders
import { describe, expect, it } from "vitest";
// the pinned navbar-mark (byte receipt lives in batonBNavbar.golden.test.ts).
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (p: string) => readFileSync(path.join(process.cwd(), p), 'utf8');

describe('FIX-1 leg 1: font variable mount on <html>', () => {
  const layout = read('src/app/layout.tsx');

  it('html carries the geist variable classes; body no longer mounts them', () => {
    expect(layout).toMatch(/<html[^>]*className=\{`\$\{geistSans\.variable\} \$\{geistMono\.variable\}`\}/);
    expect(layout).not.toMatch(/<body[^>]*geist/);
  });

  it('font-family fallback stack pinned in globals.css (defect class #1)', () => {
    const css = read('src/app/globals.css');
    expect(css).toMatch(/html, body \{[\s\S]*?var\(--font-geist-sans\), Arial, Helvetica, sans-serif/);
  });
});

describe('FIX-1 leg 2: ui-kit dark token inversion', () => {
  const css = read('src/app/globals.css');

  it('neutral ramp inverted: text token light, surface token dark', () => {
    expect(css).toMatch(/--gray-900:\s*248 250 252;/);   // #F8FAFC primary text
    expect(css).toMatch(/--gray-0:\s*10 12 16;/);        // #0A0C10 surface (was white)
    expect(css).toMatch(/--gray-350:\s*148 163 184;/);   // #94A3B8 muted text
  });

  it('inversion block is unlayered and after the kit import order (source-order win)', () => {
    const layout = read('src/app/layout.tsx');
    expect(layout).toMatch(/import '@worldcoin\/mini-apps-ui-kit-react\/styles\.css';/);
    expect(layout).toMatch(/import '\.\/globals\.css';/); // kit first, override second
  });
});

describe('FIX-1 leg 3: shield mark on TopBars', () => {
  const routes = [
    'src/app/(protected)/home/page.tsx',
    'src/app/(protected)/bills/page.tsx',
    'src/app/(protected)/create/page.tsx',
    'src/app/(protected)/profile/page.tsx',
  ];

  it('every shipped TopBar route renders the brand mark', () => {
    for (const r of routes) {
      const src = read(r);
      expect(src, `TopBar route ${r} must render shield mark`).toContain('/brand/navbar-mark.png');
    }
  });

  it('pinned bytes receipt stays intact', () => {
    const buf = readFileSync(path.join(process.cwd(), 'public/brand/navbar-mark.png'));
    expect(buf.length).toBe(9480); // pinned in batonBNavbar.golden.test.ts
  });
});

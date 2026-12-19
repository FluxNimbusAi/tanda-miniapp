// BATON B golden (Flux, #159): compact brand mark wired into the Home TopBar +
// pinned bytes at measured geometry. Geometry law: tight-crop source is a full-frame
// dark field (bbox = whole image); the mark is cut from Nimbus's measured shield
// geometry (90,108,1206,1224 in 1295^2 scaled to source), NOT a no-op center-square.
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const MARK_PIN = '6e23114d76b88810a0c61336f4ef3f35729113bde63d6a3e9359e40c13240933';
const MARK_BYTES = 31164 // owner shield_official.jpg regen 2026-12-02: 144px tight-cropped, edge-keyed transparent;

describe('batonB navbar brand mark', () => {
  it('navbar-mark.png bytes match pinned receipt', () => {
    const buf = readFileSync(path.join(process.cwd(), 'public/brand/navbar-mark.png'));
    expect(buf.length).toBe(MARK_BYTES);
    expect(createHash('sha256').update(buf).digest('hex')).toBe(MARK_PIN);
  });

  it('Home TopBar renders the brand mark; bottom Navigation carries none', () => {
    const home = readFileSync(path.join(process.cwd(), 'src/app/page.tsx'), 'utf8');
    const prim = readFileSync(path.join(process.cwd(), 'src/components/v3/V3Primitives.tsx'), 'utf8');
    expect(home).toMatch(/<(?:V3TopBar|AppTabShell)/);
    expect(prim).toContain('/brand/navbar-mark.png');
    expect(prim).toContain('data-testid="navbar-brand-mark"');
    const legacyHome = readFileSync(path.join(process.cwd(), 'src/app/(protected)/home/page.tsx'), 'utf8');
    expect(legacyHome).toContain('redirect("/")');
    // FIX-1 (t_f1x000a1): shield mark lives in TopBars only — never in the bottom tab bar.
    const nav = readFileSync(path.join(process.cwd(), 'src/components/Navigation/index.tsx'), 'utf8');
    expect(nav).not.toContain('navbar-brand-mark');
    expect(nav).not.toContain('next/image');
  });

  it('layout metadata wires brand icons, invalid appleTouchIcon key absent', () => {
    const src = readFileSync(path.join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    expect(src).toContain("icons: { icon: '/brand/favicon-32.png', apple: '/brand/apple-touch-icon.png' }");
    expect(src).not.toContain('appleTouchIcon');
  });
});

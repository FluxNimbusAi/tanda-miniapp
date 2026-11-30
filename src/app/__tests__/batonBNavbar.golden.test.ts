// BATON B golden (Flux, #159): compact brand mark wired into the Home TopBar +
// pinned bytes at measured geometry. Geometry law: tight-crop source is a full-frame
// dark field (bbox = whole image); the mark is cut from Nimbus's measured shield
// geometry (90,108,1206,1224 in 1295^2 scaled to source), NOT a no-op center-square.
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const MARK_PIN = '21008931c9d8e562354710bd4d6796081b1bf6d41531e15ea6df8e55ef2f85d7';
const MARK_BYTES = 9480;

describe('batonB navbar brand mark', () => {
  it('navbar-mark.png bytes match pinned receipt', () => {
    const buf = readFileSync(path.join(process.cwd(), 'public/brand/navbar-mark.png'));
    expect(buf.length).toBe(MARK_BYTES);
    expect(createHash('sha256').update(buf).digest('hex')).toBe(MARK_PIN);
  });

  it('Home TopBar renders the brand mark', () => {
    const src = readFileSync(path.join(process.cwd(), 'src/app/(protected)/home/page.tsx'), 'utf8');
    expect(src).toContain('/brand/navbar-mark.png');
    expect(src).toContain('data-testid="navbar-brand-mark"');
  });

  it('layout metadata wires brand icons, invalid appleTouchIcon key absent', () => {
    const src = readFileSync(path.join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    expect(src).toContain("icons: { icon: '/brand/favicon-32.png', apple: '/brand/apple-touch-icon.png' }");
    expect(src).not.toContain('appleTouchIcon');
  });
});

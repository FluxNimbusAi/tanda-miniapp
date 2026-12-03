import { describe, it, expect } from "vitest";
// BATON-6 (t_mshl0001) golden guard: OG share-card hexes must equal the
// Night Ledger canon tokens in globals.css. Hex literals in ImageResponse are
// the accepted token-law exception, but they must be pinned to the source of
// truth — this test fails if either side drifts.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = readFileSync(
  path.join(process.cwd(), 'src/app/(protected)/bills/[id]/opengraph-image.tsx'),
  'utf8',
);
const CSS = readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');

function hexes(text: string): string[] {
  return [...text.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase());
}

describe('OG card palette golden', () => {
  const og = hexes(SRC);
  it('every OG hex exists in globals.css (pinned to canon tokens)', () => {
    const css = new Set(hexes(CSS));
    for (const h of og) expect(css.has(h)).toBe(true);
  });
  it('core brand hexes present', () => {
    expect(og).toContain('#FF3B9A'); // rose-500 CTA
    expect(og).toContain('#56CCF2'); // blue-500 info
    expect(og).toContain('#090B10'); // dark canvas
  });
});

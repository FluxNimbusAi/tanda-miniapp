import { describe, expect, it } from 'vitest';
import { qrSvg } from '../qrSvg';

describe('qrSvg pure-TS ISO-18004 matrix encoder', () => {
  it.each([
    ['DF1', 'https://worldscan.org/address/0xc0901cfd785c31dcb7c4f93620f46ead11910222'],
    ['D1', 'https://worldscan.org/address/0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe'],
  ])('encodes %s 72-byte Worldscan URL cleanly as v4 matrix', (_label, url) => {
    const out = qrSvg(url, { modulePx: 4 });
    expect(out.version).toBe(4);
    expect(out.modules).toBe(33);
    expect(out.size).toBe(132);
    expect(out.d.startsWith('M0 0h4v4h-4z')).toBe(true);
    expect(out.d.length).toBeGreaterThan(1500);
  });

  it('encodes 120-byte Open Table claim URL cleanly as v6 matrix', () => {
    const url = 'https://app.tandabill.world/bills/0x7bA9a0e4D5F3BeF62B656904DF7d51fa1e21dd49?openTable=1&seats=3&amount=100.00&token=WLD';
    const out = qrSvg(url, { modulePx: 3 });
    expect(out.version).toBe(6);
    expect(out.modules).toBe(41);
    expect(out.size).toBe(123);
    expect(out.d.length).toBeGreaterThan(2000);
  });

  it('rejects oversized payloads (> 134 bytes)', () => {
    expect(() => qrSvg('https://worldscan.org/address/' + 'a'.repeat(110))).toThrow(/too long/i);
  });
});

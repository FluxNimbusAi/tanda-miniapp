// Pure-TypeScript ISO/IEC 18004 matrix encoder (byte mode, ECC level L,
// versions 1-5 single RS block and version 6 two interleaved RS blocks,
// mask pattern 0). Used both server-side in Night Ledger /api/og cards and
// client-side in closed receipt cards and Open Table invite QR cards.
// Byte budget: covers 120-byte Open Table claim URLs cleanly inside v6 (134B).

const EC_BYTES: Record<number, number> = { 1: 7, 2: 10, 3: 15, 4: 20, 5: 26, 6: 18 };
const BLOCKS: Record<number, number> = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 2 };
const DATA_CW: Record<number, number> = { 1: 19, 2: 34, 3: 55, 4: 80, 5: 108, 6: 136 };
const BYTE_CAP: Record<number, number> = { 1: 17, 2: 32, 3: 53, 4: 78, 5: 106, 6: 134 };
const ALIGN_CENTERS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
};
const FMT_L0 = '111011111000100';

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gmul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGenerator(deg: number): number[] {
  let g = [1];
  for (let i = 0; i < deg; i++) {
    const a = EXP[i];
    const next = new Array<number>(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) {
      next[j + 1] ^= g[j];
      next[j] ^= gmul(g[j], a);
    }
    g = next;
  }
  return g;
}

function rsEncode(data: number[], ecLen: number): number[] {
  const g = rsGenerator(ecLen);
  const taps = g.slice(0, ecLen).reverse();
  const res = new Array<number>(ecLen).fill(0);
  for (const b of data) {
    const factor = b ^ res[0];
    res.shift();
    res.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i++) res[i] ^= gmul(factor, taps[i]);
    }
  }
  return res;
}

function encodeBytes(text: string): { v: number; cw: number[] } {
  const bytes = Array.from(new TextEncoder().encode(text));
  const v = Object.keys(BYTE_CAP)
    .map(Number)
    .find((k) => bytes.length <= BYTE_CAP[k]);
  if (!v) throw new Error('qr payload too long for v1-6 L');

  const bits: number[] = [];
  const push = (val: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const capBits = DATA_CW[v] * 8;
  push(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8) bits.push(0);

  const cw: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let x = 0;
    for (let j = 0; j < 8; j++) x = (x << 1) | bits[i + j];
    cw.push(x);
  }
  const pads = [0xec, 0x11];
  while (cw.length < DATA_CW[v]) cw.push(pads[(cw.length - bits.length / 8) % 2]);
  return { v, cw: cw.slice(0, DATA_CW[v]) };
}

function buildCodewords(v: number, cw: number[]): number[] {
  const numBlocks = BLOCKS[v] ?? 1;
  const ecLen = EC_BYTES[v];
  if (numBlocks === 1) {
    return cw.concat(rsEncode(cw, ecLen));
  }
  const perBlock = cw.length / numBlocks;
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  for (let b = 0; b < numBlocks; b++) {
    const slice = cw.slice(b * perBlock, (b + 1) * perBlock);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, ecLen));
  }
  const out: number[] = [];
  for (let i = 0; i < perBlock; i++) {
    for (let b = 0; b < numBlocks; b++) out.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < ecLen; i++) {
    for (let b = 0; b < numBlocks; b++) out.push(ecBlocks[b][i]);
  }
  return out;
}

export function qrSvg(
  text: string,
  { modulePx = 3 }: { modulePx?: number } = {},
): { d: string; size: number; modules: number; version: number } {
  const { v, cw } = encodeBytes(text);
  const all = buildCodewords(v, cw);
  const n = 4 * v + 17;
  const m = Array.from({ length: n }, () => new Int8Array(n).fill(-1));

  const finder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const inner = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const on =
          inner &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        m[rr][cc] = on ? 1 : 0;
      }
    }
  };
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);

  for (let i = 8; i < n - 8; i++) {
    m[6][i] = i % 2 === 0 ? 1 : 0;
    m[i][6] = i % 2 === 0 ? 1 : 0;
  }
  const centers = ALIGN_CENTERS[v] ?? [];
  for (const ar of centers) {
    for (const ac of centers) {
      if (m[ar][ac] !== -1) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          m[ar + r][ac + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1 ? 1 : 0;
        }
      }
    }
  }

  const setReserve = (r: number, c: number) => {
    if (m[r][c] === -1) m[r][c] = 2;
  };
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setReserve(8, i);
      setReserve(i, 8);
    }
  }
  for (let i = 0; i < 8; i++) setReserve(8, n - 1 - i);
  for (let i = 0; i < 7; i++) setReserve(n - 1 - i, 8);
  m[n - 8][8] = 1;

  const stream: number[] = [];
  for (const b of all) {
    for (let i = 7; i >= 0; i--) stream.push((b >> i) & 1);
  }
  let idx = 0;
  let up = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < n; step++) {
      const row = up ? n - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (m[row][c] !== -1) continue;
        const bit = idx < stream.length ? stream[idx++] : 0;
        m[row][c] = (row + c) % 2 === 0 ? bit ^ 1 : bit;
      }
    }
    up = !up;
  }

  const fb = (i: number) => (FMT_L0[i] === '1' ? 1 : 0);
  const tl: Array<[number, number]> = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = tl[i];
    m[r][c] = fb(i);
  }
  for (let k = 0; k <= 7; k++) m[8][n - 8 + k] = fb(7 + k);
  for (let j = 0; j <= 6; j++) m[n - 7 + j][8] = fb(6 - j);

  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (m[r][c] === 1) d += `M${c * modulePx} ${r * modulePx}h${modulePx}v${modulePx}h-${modulePx}z`;
    }
  }
  return { d, size: n * modulePx, modules: n, version: v };
}

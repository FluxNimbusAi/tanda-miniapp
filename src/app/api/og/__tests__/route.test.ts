import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { GET } from '../route';

function makeReq(query = ''): NextRequest {
  const suffix = query ? `?${query}` : '';
  return new NextRequest(`https://app.tandabill.world/api/og${suffix}`);
}

async function readPngInfo(res: Response): Promise<{ width: number; height: number; magic: string }> {
  const buf = Buffer.from(await res.arrayBuffer());
  const magic = buf.subarray(0, 8).toString('hex');
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height, magic };
}

describe('GET /api/og — Night Ledger 1200x630 PNG', () => {
  it.each([
    ['default omitted', ''],
    ['DF1', 'bill=DF1'],
    ['DF-1 alias', 'bill=DF-1'],
    ['Bill B', 'bill=B'],
    ['Bill C', 'bill=C'],
    ['Bill D1', 'bill=D1'],
    ['DF1 0x address', 'bill=0xc0901cfd785c31dcb7c4f93620f46ead11910222'],
    ['arbitrary 0x address', 'bill=0x1111111111111111111111111111111111111111'],
  ])('renders 1200x630 PNG for %s', async (_label, query) => {
    const res = await GET(makeReq(query));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toContain('image/png');
    const info = await readPngInfo(res);
    expect(info.magic).toBe('89504e470d0a1a0a');
    expect(info.width).toBe(1200);
    expect(info.height).toBe(630);
  });

  it('returns 404 JSON on unknown bill id', async () => {
    const res = await GET(makeReq('bill=UNKNOWN'));
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain('no settled bill');
  });
});

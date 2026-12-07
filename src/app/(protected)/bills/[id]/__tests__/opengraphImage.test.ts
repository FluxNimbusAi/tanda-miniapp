import { describe, expect, it } from 'vitest';
import OgImage from '../opengraph-image';

describe('/bills/[id]/opengraph-image Satori PNG render', () => {
  it('renders 1200x630 PNG at 200 without Satori layout errors for DF1 and unknown addresses', async () => {
    for (const id of [
      '0xc0901cfd785c31dcb7c4f93620f46ead11910222',
      '0xC0901CFD785C31DCB7C4F93620F46EAD11910222',
      '0x1111111111111111111111111111111111111111',
    ]) {
      const res = await OgImage({ params: Promise.resolve({ id }) });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type') ?? '').toContain('image/png');
      const buf = Buffer.from(await res.arrayBuffer());
      expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(buf.readUInt32BE(16)).toBe(1200);
      expect(buf.readUInt32BE(20)).toBe(630);
    }
  });
});

import { NextResponse } from 'next/server';
import { extractTrustedClientIpKey } from '@/lib/csoHbsShield';

export const dynamic = 'force-dynamic';

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const MAX_IPS = 2048;
const hits = new Map<string, number[]>();

function isPaymentInitRateLimited(ipKey: string): boolean {
  const now = Date.now();
  for (const [k, tsList] of hits) {
    const active = tsList.filter((t) => now - t < WINDOW_MS);
    if (active.length === 0) hits.delete(k);
    else if (active.length !== tsList.length) hits.set(k, active);
  }
  const active = hits.get(ipKey) ?? [];
  if (active.length >= MAX_PER_WINDOW) return true;
  if (!hits.has(ipKey) && hits.size >= MAX_IPS) {
    const oldest = hits.keys().next().value;
    if (oldest !== undefined) hits.delete(oldest);
  }
  active.push(now);
  hits.set(ipKey, active);
  return false;
}

export async function POST() {
  try {
    const { headers } = await import('next/headers');
    const reqHeaders = await headers();
    const ipKey = extractTrustedClientIpKey(reqHeaders);
    if (isPaymentInitRateLimited(ipKey)) {
      return NextResponse.json(
        { error: 'rate limit exceeded' },
        { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } },
      );
    }
  } catch {
    /* non-Next unit test runner */
  }
  const uuid = crypto.randomUUID().replace(/-/g, '');
  return NextResponse.json(
    { id: uuid },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

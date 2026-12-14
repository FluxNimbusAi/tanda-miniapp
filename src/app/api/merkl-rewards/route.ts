import { NextRequest, NextResponse } from 'next/server';
import {
  fetchMerklRewards480,
  isNonZeroAddress,
  WORLD_CHAIN_ID,
} from '@/lib/morphoSaveWrite';

export const dynamic = 'force-dynamic';

/** Server-side proxy for Chain-480 Merkl v4 user rewards so client UI keeps
 *  strict same-origin CSP ('self') with zero external connect-src changes. */
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get('address') ?? '';
  if (!isNonZeroAddress(address)) {
    return NextResponse.json(
      { ok: false, error: 'Valid non-zero wallet address required' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const res = await fetchMerklRewards480(address);
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, error: res.error },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      chainId: WORLD_CHAIN_ID,
      rewards: res.rewards.map((r) => ({
        chainId: r.chainId,
        token: r.token,
        symbol: r.symbol,
        decimals: r.decimals,
        cumulativeAmount: r.cumulativeAmount.toString(),
        claimedAmount: r.claimedAmount.toString(),
        claimableAmount: r.claimableAmount.toString(),
        proofs: r.proofs,
      })),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}

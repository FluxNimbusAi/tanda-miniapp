import { NextRequest, NextResponse } from 'next/server';
import { getAddress, isAddress, type Address } from 'viem';
import { lookupUsernamesForWallets } from '@/lib/worldUsernames';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Batch GET wrapper around usernames.worldcoin.org/api/v1/query so client
 * explorer/proof pages resolve rosters in 1 GET call with zero 404 console
 * errors for wallets that have not registered a World username.
 */
export async function GET(req: NextRequest) {
  const raw =
    req.nextUrl.searchParams.get('addresses') ??
    req.nextUrl.searchParams.get('address') ??
    '';
  const tokens = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 40);

  const valid: Address[] = [];
  const seen = new Set<string>();
  for (const tok of tokens) {
    if (!isAddress(tok)) continue;
    const chk = getAddress(tok);
    const low = chk.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      valid.push(chk);
    }
  }

  if (valid.length === 0) {
    return NextResponse.json({ usernames: {} }, { status: 200 });
  }

  try {
    const map = await lookupUsernamesForWallets(valid);
    const usernames: Record<string, string> = {};
    for (const [walletLower, rec] of map.entries()) {
      usernames[walletLower.toLowerCase()] = rec.username;
    }
    return NextResponse.json(
      { usernames },
      {
        status: 200,
        headers: { 'Cache-Control': 'public, max-age=60, s-maxage=60' },
      },
    );
  } catch {
    return NextResponse.json({ usernames: {} }, { status: 200 });
  }
}

import { NextResponse } from 'next/server';

// G1-F (owner decree t_9d121222): Farcaster / Base mini-app webhook receiver.
// Always answers 200 { ok: true } — verification events are acknowledged,
// never acted on server-side (zero writes, zero secrets touched).
export async function GET() {
  return NextResponse.json({ ok: true });
}

export async function POST() {
  return NextResponse.json({ ok: true });
}
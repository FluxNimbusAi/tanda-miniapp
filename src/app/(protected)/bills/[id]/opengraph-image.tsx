import { ImageResponse } from 'next/og';

// VIRAL SPRINT-1 (owner ruling 2026-12-01): Dynamic OG share card for the bill
// deep link /bills/[id]. Share is the loop: every bill page open hands the group
// a 1200x630 card with the deal facts baked in — title, total USDC, seat count,
// "Pay with World App" — in the brand palette (neon pink #FF3B9A primary CTA,
// blue info accent, dark canvas; globals.css Baton-C tokens).
// Read-only data lane: same snapshot source as /api/bills-for (lib/snapshot),
// no chain RPC, no writes. Degradation = generic brand card at 200, never an
// error state (house posture, route.ts precedent).

import { loadSnapshot, type Snapshot } from '@/lib/snapshot';

type BillRow = Snapshot['bills'][number];

// t_77fd2d28 review fix (Nimbus #191): Night Ledger palette, golden-pinned.
// ImageResponse can't read CSS vars (accepted token-law exception), so the
// values must equal globals.css: --background #090B10, --color-blue-500
// #56CCF2, --color-rose-500 #FF3B9A.
const OG_COLORS = {
  pink: '#FF3B9A',   // == --color-rose-500 (primary CTA / nav accent)
  blue: '#56CCF2',   // == --color-blue-500 (baby blue info accent)
  canvas: '#090B10', // == --background (Night Ledger dark canvas)
} as const;
const MUTED = '#9CA3AF';

export const runtime = 'nodejs';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

function fmtUsdc(units: number | null): string {
  if (units === null || units === undefined) return '—';
  const v = units / 1_000_000;
  return Number.isInteger(v) ? `$${v}` : `$${v.toFixed(2)}`;
}

// Snapshot schema has no note field — the deal title comes from the first leg
// (the creator's intent line), else the brand fallback.
function dealTitle(bill: BillRow): string {
  const created = bill.legs?.find((l) => l.what === 'created');
  return created ? `Bill for ${bill.seat_count} seat${bill.seat_count > 1 ? 's' : ''}` : 'TandaBill split';
}

// Total funded amount: sum of leg amounts (null legs = unfunded bill).
function totalUnitsOf(bill: BillRow): number | null {
  const sum = (bill.legs ?? []).reduce((s, l) => s + (l.amount_units ?? 0), 0);
  return sum > 0 ? sum : null;
}

export default async function OgImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let bill: BillRow | null = null;
  try {
    const snap = await loadSnapshot();
    bill = snap?.bills?.find((b) => b.bill_address === id) ?? null;
  } catch {
    bill = null; // degradation law: card still renders, brand-only
  }

  const title = bill ? dealTitle(bill) : 'TandaBill split';
  const totalUnits = bill ? totalUnitsOf(bill) : null;
  const seats = bill?.seat_count ?? null;
  const perSeat = seats && seats > 0 && totalUnits != null
    ? fmtUsdc(Math.round(totalUnits / seats))
    : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
          background: OG_COLORS.canvas, color: '#FFFFFF', padding: '64px',
          fontFamily: 'Geist, sans-serif', justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 20, height: 20, borderRadius: 6, background: OG_COLORS.pink }} />
          <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: '0.04em' }}>TandaBill</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1.15, maxWidth: '90%' }}>{title}</div>
          <div style={{ display: 'flex', gap: 32, fontSize: 34, color: MUTED }}>
            <div style={{ color: OG_COLORS.pink, fontWeight: 700 }}>{fmtUsdc(totalUnits)} USDC total</div>
            {seats ? <div>{seats} seat{seats > 1 ? 's' : ''}</div> : null}
            {perSeat ? <div style={{ color: OG_COLORS.blue }}>{perSeat} per seat</div> : null}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 30, fontWeight: 700, color: OG_COLORS.pink }}>Pay with World App</div>
          <div style={{ fontSize: 22, color: MUTED, fontFamily: 'monospace' }}>{id.slice(0, 10)}…{id.slice(-6)}</div>
        </div>
      </div>
    ),
    { ...size },
  );
}

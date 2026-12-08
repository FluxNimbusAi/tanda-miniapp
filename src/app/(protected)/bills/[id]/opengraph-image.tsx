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
import { resolveCanonicalBillAlias } from '@/lib/canonicalBills';
// PHASE 2A §3.5: ONE canonical formatter — formatUnits at bill.decimals, no
// hardcoded /1e6 anywhere (USDC 6 stays byte-identical, WLD 18 now exact).
import { billDecimals, billTokenLabel, tokenValue } from '@/lib/tokenFormat';

type BillRow = Snapshot['bills'][number];

const PINK = '#FF3B9A';
const BLUE = '#56CCF2';
const DARK = '#090B10';
const FG = '#F1F5F9';
const MUTED = '#A7ADC0';

export const runtime = 'nodejs';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

function fmtAmount(units: number | null, decimals: number): string {
  const v = tokenValue(units, decimals);
  if (v === null) return '—';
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
  const targetId = (resolveCanonicalBillAlias(id) ?? id).toLowerCase();
  let bill: BillRow | null = null;
  try {
    const snap = await loadSnapshot();
    bill = snap?.bills?.find((b) => b.bill_address.toLowerCase() === targetId) ?? null;
  } catch {
    bill = null; // degradation law: card still renders, brand-only
  }

  const title = bill ? dealTitle(bill) : 'TandaBill split';
  const totalUnits = bill ? totalUnitsOf(bill) : null;
  const seats = bill?.seat_count ?? null;
  const dec = billDecimals(bill);
  const sym = billTokenLabel(bill);
  const perSeat = seats && seats > 0 && totalUnits != null
    ? fmtAmount(Math.round(totalUnits / seats), dec)
    : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
          background: DARK, color: FG, padding: '64px',
          fontFamily: 'system-ui, -apple-system, sans-serif', justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', width: 20, height: 20, borderRadius: 6, background: PINK }} />
          <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, letterSpacing: '0.04em' }}>TandaBill</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', fontSize: 52, fontWeight: 800, lineHeight: 1.15, maxWidth: '90%' }}>{title}</div>
          <div style={{ display: 'flex', gap: 32, fontSize: 34, color: MUTED }}>
            <div style={{ display: 'flex', color: PINK, fontWeight: 700 }}>{`${fmtAmount(totalUnits, dec)} ${sym} total`}</div>
            {seats ? <div style={{ display: 'flex' }}>{`${seats} seat${seats === 1 ? '' : 's'}`}</div> : null}
            {perSeat ? <div style={{ display: 'flex', color: BLUE }}>{`${perSeat} per seat`}</div> : null}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', fontSize: 30, fontWeight: 700, color: PINK }}>Pay with World App</div>
          <div style={{ display: 'flex', fontSize: 22, color: MUTED }}>{`${id.slice(0, 10)}…${id.slice(-6)}`}</div>
        </div>
      </div>
    ),
    { ...size },
  );
}

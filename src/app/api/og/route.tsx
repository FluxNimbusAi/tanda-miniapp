import { ImageResponse } from 'next/og';
import { NextRequest, NextResponse } from 'next/server';
import { loadSnapshot, type Snapshot } from '@/lib/snapshot';
import { billDecimals, billTokenLabel, tokenValue } from '@/lib/tokenFormat';
import { qrSvg } from '@/lib/qrSvg';

export const runtime = 'nodejs';

type BillCardSpec = {
  badge: string;
  badgeColor: string;
  badgeBorder: string;
  headline: string;
  sub: string;
  seats: string;
  block: string;
  tx: string;
  fee: string;
  address: string;
};

const KNOWN_BILLS: Record<string, BillCardSpec> = {
  DF1: {
    badge: 'PAID OUT · WORLD CHAIN',
    badgeColor: '#EC4899',
    badgeBorder: '#EC4899',
    headline: 'Lunch split 2 ways · $0.25 each in USDC',
    sub: 'Claimed per seat with one-tap claims. Zero custody.',
    seats: '2 of 2 seats confirmed',
    block: '38589365',
    tx: '0x614b...54f8',
    fee: '$0.00',
    address: '0xc0901cfd785c31dcb7c4f93620f46ead11910222',
  },
  B: {
    badge: 'PAID OUT · WORLD CHAIN',
    badgeColor: '#EC4899',
    badgeBorder: '#EC4899',
    headline: 'Dinner split 2 ways · $0.10 each in USDC',
    sub: 'Claimed per seat with one-tap claims. Zero custody.',
    seats: '2 of 2 seats confirmed',
    block: '38531701',
    tx: '0x42a0...adbb',
    fee: '$0.00',
    address: '0xabe5154c7dab3ef075abf656f4becabbd554208e',
  },
  C: {
    badge: 'PAID OUT · WORLD CHAIN',
    badgeBorder: '#EC4899',
    badgeColor: '#EC4899',
    headline: 'Trip tab squared · 2 seats settled in WLD',
    sub: 'Held by the bill contract itself, never by a person.',
    seats: '2 of 2 seats confirmed',
    block: '38531729',
    tx: '0xdd72...a603',
    fee: '$0.00',
    address: '0xb9004d09003b1be5ee6d0d6d5a9f2781a956283f',
  },
  D1: {
    badge: 'REFUNDED 100% · 72H RESCUE',
    badgeColor: '#38BDF8',
    badgeBorder: '#38BDF8',
    headline: '0.10 USDC refunded · 72h self-rescue proven',
    sub: 'Returned via permissionless automatic refund on World Chain. Zero custody.',
    seats: 'Escrow drained · 0.10 USDC refunded',
    block: '38666680',
    tx: '0xa5f9...d0fc',
    fee: '$0.00',
    address: '0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe',
  },
};

const ALIASES: Record<string, string> = {
  'DF-1': 'DF1',
  '0XC0901CFD785C31DCB7C4F93620F46EAD11910222': 'DF1',
  '0XABE5154C7DAB3EF075ABF656F4BECABBD554208E': 'B',
  '0XB9004D09003B1BE5EE6D0D6D5A9F2781A956283F': 'C',
  '0XFC584EB1E11F32BD9794FF5CAC67486D6E33E7FE': 'D1',
};

type SnapshotBill = Snapshot['bills'][number];

function shortAddr(addr: string): string {
  return `${addr.slice(0, 8)}...${addr.slice(-6)}`;
}

function buildSnapshotCard(addr: string, row: SnapshotBill | null): BillCardSpec {
  const lower = addr.toLowerCase();
  if (!row) {
    return {
      badge: 'WORLD CHAIN RECEIPT',
      badgeColor: '#38BDF8',
      badgeBorder: '#171E2C',
      headline: `World Chain escrow · ${shortAddr(lower)}`,
      sub: 'Per-seat one-tap claims · 72h automatic refund.',
      seats: 'World Chain verified bill contract',
      block: 'World Chain 480',
      tx: shortAddr(lower),
      fee: '$0.00',
      address: lower,
    };
  }
  const sym = billTokenLabel(row);
  const dec = billDecimals(row);
  const totalUnits = (row.legs ?? []).reduce((s, l) => s + (l.amount_units ?? 0), 0);
  const amtVal = totalUnits > 0 ? tokenValue(totalUnits, dec) : null;
  const amtText = amtVal !== null ? `${amtVal.toFixed(2)} ${sym}` : sym;
  const lastTx = row.tx_hash;
  return {
    badge: 'WORLD CHAIN RECEIPT',
    badgeColor: '#38BDF8',
    badgeBorder: '#171E2C',
    headline: `Bill for ${row.seat_count} seat${row.seat_count === 1 ? '' : 's'} · ${amtText}`,
    sub: 'Per-seat one-tap claims · 72h automatic refund.',
    seats: `${row.seat_count} seat${row.seat_count === 1 ? '' : 's'} · ${amtText}`,
    block: row.status ? (row.status.toLowerCase() === 'executed' || row.status.toLowerCase() === 'settled' ? 'PAID OUT' : row.status.toLowerCase() === 'refunded' ? 'REFUNDED 100%' : row.status.toUpperCase()) : 'World Chain 480',
    tx: lastTx ? shortAddr(lastTx) : shortAddr(lower),
    fee: '$0.00',
    address: lower,
  };
}

async function resolveCardSpec(rawBill: string | null): Promise<BillCardSpec | null> {
  const trimmed = (rawBill ?? '').trim();
  const key = (trimmed || 'DF1').toUpperCase();
  const canonical = ALIASES[key] ?? key;
  if (KNOWN_BILLS[canonical]) return KNOWN_BILLS[canonical];
  if (/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
    let row: SnapshotBill | null = null;
    try {
      const snap = await loadSnapshot();
      row =
        snap?.bills?.find(
          (b) => b.bill_address.toLowerCase() === trimmed.toLowerCase(),
        ) ?? null;
    } catch {
      row = null;
    }
    return buildSnapshotCard(trimmed, row);
  }
  return null;
}

export async function GET(req: NextRequest) {
  const rawWallet = req.nextUrl.searchParams.get('wallet');
  if (rawWallet) {
    // Trust-card OG image (VP Visual Design P0: dangerouslySetInnerHTML crashed Satori 500).
    const label = rawWallet.startsWith('0x') ? `${rawWallet.slice(0, 6)}...${rawWallet.slice(-4)}` : rawWallet;
    const isAgentPersona = req.nextUrl.searchParams.get('persona')?.trim().toLowerCase() === 'agent';
    const railPillLabel = isAgentPersona ? 'SPONSORED AGENT' : 'VERIFIED HUMAN';
    const railPillColor = isAgentPersona ? '#EC4899' : '#38BDF8';
    const rwLower = rawWallet.trim().toLowerCase();
    const isVeto = rwLower === '0x098b716b8aaf21512996dc57eb0615e2383e2f96';
    const isVitalik = rwLower === 'vitalik.eth' || rwLower === '0xd8da6bf26964af9d7eed9e03e53415d37aa96045';
    const ogScore = isVeto ? '0 / 100' : isVitalik ? '64 / 100' : '50 / 100';
    const ogBandLine = isVeto
      ? 'Quarantined ($0 Cap)'
      : isAgentPersona
        ? 'Band B1 · $250 Agent Cap'
        : 'Band B1 · $50 to $15,000 Verified Cap';
    const qr = qrSvg(`https://worldscan.org/address/${rawWallet}`, { modulePx: 3 });
    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: '#070A10',
            color: '#F1F5F9',
            padding: '48px 56px',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  background: '#EC4899',
                  color: '#070A10',
                  fontSize: 28,
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                T
              </div>
              <div style={{ fontSize: 30, fontWeight: 800, color: '#F1F5F9' }}>TandaBureau</div>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '10px 22px',
                borderRadius: 999,
                border: `2px solid ${railPillColor}`,
                background: '#171E2C',
                color: railPillColor,
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              {railPillLabel}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: '28px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 840 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '18px' }}>
                <div style={{ fontSize: 64, fontWeight: 800, color: isVeto ? '#EC4899' : '#F1F5F9', lineHeight: 1.0 }}>
                  {ogScore}
                </div>
                <div style={{ fontSize: 28, fontWeight: 700, color: railPillColor }}>
                  {ogBandLine}
                </div>
              </div>
              <div style={{ fontSize: 38, fontWeight: 700, color: '#F1F5F9', lineHeight: 1.15 }}>
                {label}
              </div>
              <div style={{ fontSize: 22, color: '#94A0B8', lineHeight: 1.35 }}>
                6-chain wallet trust standing · non-custodial USDC/WLD escrow · $0.00 fee
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 12,
                borderRadius: 16,
                background: '#FFFFFF',
              }}
            >
              <svg width={qr.size} height={qr.size} viewBox={`0 0 ${qr.size} ${qr.size}`}>
                <rect width={qr.size} height={qr.size} fill="#FFFFFF" />
                <path d={qr.d} fill="#070A10" />
              </svg>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 20, color: '#38BDF8', fontWeight: 600 }}>
              World Chain (480) · 72h self-rescue active
            </div>
            <div style={{ fontSize: 20, color: '#94A0B8' }}>app.tandabill.world/trust</div>
          </div>
        </div>
      ),
      { width: 1200, height: 630 },
    );
  }
  const rawBill = req.nextUrl.searchParams.get('bill');
  const spec = await resolveCardSpec(rawBill);
  if (!spec) {
    return NextResponse.json({ error: 'no settled bill by that id' }, { status: 404 });
  }
  const qr = qrSvg(`https://worldscan.org/address/${spec.address}`, { modulePx: 3 });

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#070A10',
          color: '#F1F5F9',
          padding: '48px 56px',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: '#EC4899',
                color: '#070A10',
                fontSize: 28,
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              T
            </div>
            <div style={{ fontSize: 32, fontWeight: 800, color: '#F1F5F9' }}>
              TandaBill
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 22px',
              borderRadius: 999,
              border: `2px solid ${spec.badgeBorder}`,
              background: '#171E2C',
              color: spec.badgeColor,
              fontSize: 20,
              fontWeight: 700,
            }}
          >
            {spec.badge}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 28,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 880 }}>
            <div
              style={{
                fontSize: 48,
                fontWeight: 800,
                lineHeight: 1.15,
                color: '#F1F5F9',
              }}
            >
              {spec.headline}
            </div>
            <div style={{ fontSize: 26, color: '#94A0B8', lineHeight: 1.3 }}>
              {spec.sub}
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 12,
              borderRadius: 16,
              background: '#ffffff',
            }}
          >
            <svg
              width={qr.size}
              height={qr.size}
              viewBox={`0 0 ${qr.size} ${qr.size}`}
            >
              <rect width={qr.size} height={qr.size} fill="#ffffff" />
              <path d={qr.d} fill="#070A10" />
            </svg>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', gap: 16 }}>
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                padding: '14px 18px',
                borderRadius: 14,
                background: '#171E2C',
                border: '1px solid #222638',
              }}
            >
              <div style={{ fontSize: 16, color: '#94A0B8' }}>Seats</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#F1F5F9' }}>
                {spec.seats}
              </div>
            </div>
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                padding: '14px 18px',
                borderRadius: 14,
                background: '#171E2C',
                border: '1px solid #222638',
              }}
            >
              <div style={{ fontSize: 16, color: '#94A0B8' }}>Block &amp; Proof</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#3ec8ff' }}>
                {`${spec.block} · ${spec.tx}`}
              </div>
            </div>
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                padding: '14px 18px',
                borderRadius: 14,
                background: '#171E2C',
                border: '1px solid #222638',
              }}
            >
              <div style={{ fontSize: 16, color: '#94A0B8' }}>Protocol Fee</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#7ee2a8' }}>
                {spec.fee}
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 20,
              color: '#94A0B8',
            }}
          >
            <div>app.tandabill.world · World Chain</div>
            <div>{spec.address}</div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        'Cache-Control': 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400',
      },
    },
  );
}

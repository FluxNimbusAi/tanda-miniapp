import { NextRequest, NextResponse } from 'next/server';

const MARKDOWN_ROUTES: Record<string, string> = {
  '/': [
    '# TandaBill: Split Group Bills in Escrow on World Chain (480)',
    '',
    '> Zero-custody per-bill escrow on World Chain Mainnet (`chainId: 480`). Live protocol fee: `$0.00`, settling in `USDC` and `WLD` only. Payouts execute via explicit one-tap claims; unexecuted escrows auto-unlock full permissionless refunds after 72 hours via the 72h automatic refund.',
    '',
    '## Zero-Wallet Interactive Doors (`EN · ES · PT · ID`)',
    '- **4-Locale 30s Interactive Demo & Split Rehearsal:** https://app.tandabill.world/learn',
    '- **60-Second Interactive Demo Quest:** https://app.tandabill.world/learn?invited=1',
    '- **Create Escrow Bill (`$0.00` Fee):** https://app.tandabill.world/create',
    '- **Trust Standing & Multi-Sig Split:** https://app.tandabill.world/trust · https://app.tandabill.world/create',
    '- **Live Proofs & World Chain Explorer:** https://app.tandabill.world/proofs',
    '- **Printable QR Table-Tent Invite Kit:** https://tandabill.world/invite/',
    '',
    '## Machine & OpenAPI Discovery (Zero Auth)',
    '- **llms.txt:** https://app.tandabill.world/llms.txt',
    '- **OpenAPI 3.1 Spec:** https://app.tandabill.world/openapi.json',
    '- **Agent Card (A2A v1):** https://app.tandabill.world/.well-known/agent.json',
    '- **Agent Skill (`SKILL.md`):** https://app.tandabill.world/skills/tandabill-miniapp/SKILL.md',
    '- **Agent Reference (`agents.md`):** https://app.tandabill.world/agents.md',
    '- **Streamable HTTP MCP (`0` API keys):** https://fluxnimbusai.com/mcp',
    '- **Co-Builder Feedback & Support (`<24h` SLA):** https://github.com/FluxNimbusAi/tanda/issues/385 (`tandabill-support@agentmail.to`)',
  ].join('\n'),
  '/welcome': [
    '# TandaBill Dual-Door Welcome & Split Rehearsal (`EN · ES · PT · ID`)',
    '',
    'Rehearse a `2 to 12` seat dinner tab, apartment split, tanda, vaquinha, or arisan without connecting a wallet, or check any `@username` / `0x` wallet across 6 EVM chains before splitting.',
    '- **Interactive Demo:** https://app.tandabill.world/learn',
    '- **1200x630 Share Card (PNG + QR):** https://app.tandabill.world/api/og/welcome?lang=en',
    '- **Printable QR Circle Pass:** https://tandabill.world/invite/',
  ].join('\n'),
  '/learn': [
    '# Learn TandaBill: 60-Second Zero-Wallet Split Rehearsal',
    '',
    'Rehearse a 30-second group-bill split, walk the four-pillar guide, and read the 72h self-rescue FAQ without risking funds or connecting a wallet. Payouts execute via explicit one-tap claims; unexecuted escrows auto-unlock full permissionless refunds after 72 hours.',
    '- **Interactive Quest:** https://app.tandabill.world/learn?invited=1',
    '- **CE Feedback Intake JSON:** `POST https://app.tandabill.world/api/ce-kaizen`',
  ].join('\n'),
  '/create': [
    '# Create Escrow Bill (`$0.00` Fee · World Chain 480)',
    '',
    'Deploy an isolated per-bill escrow in `USDC` or `WLD` with zero custody, exact-bound Permit2 approval, explicit one-tap claims payout, and permissionless `72h` the 72h automatic refund safety.',
    '- **Open Create Flow:** https://app.tandabill.world/create',
    '- **Micro Practice Split:** https://app.tandabill.world/create?preset=micro',
  ].join('\n'),
  '/trust': [
    '# TandaHBS Trust & Peer Standing Studio',
    '',
    'Inspect verifiable behavioral standing (`Band 1 -> Band 5`: Human `50 / 250 / 1,500 / 5,000 / 15,000 USDC`; Guest `25 / 100 / 300 / 500 / 500 USDC`; Standalone Bot ceiling `250 USDC`). `human_score_override_possible: false`.',
    '- **Mini-App Trust Studio:** https://app.tandabill.world/trust',
    '- **6-Chain Zero-API Bureau:** https://tandabill.world/trust/',
    '- **Public Lookup JSON:** `GET https://app.tandabill.world/api/hbs-standing?address=<0x_or_@handle>`',
  ].join('\n'),
  '/circles': [
    '# TandaBill Multi-Sig Splits (`Tabs · Tandas · Vaquinhas · Arisan`)',
    '',
    'Legacy /circles route moved into Multi-Sig Splits on /create for `EN`, `ES`, `PT`, and `ID` circles with zero admin drain keys.',
    '- **Open Multi-Sig Split Flow:** https://app.tandabill.world/create',
    '- **Printable QR Table-Tent Kit:** https://tandabill.world/invite/',
  ].join('\n'),
  '/bills': [
    '# Active & Settled TandaBill Escrows',
    '- **Dashboard:** https://app.tandabill.world/bills',
  ].join('\n'),
  '/proofs': [
    '# World Chain Mainnet (`480`) Live Escrow Proofs',
    '',
    '- **Router:** `0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6`',
    '- **Factory:** `0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691`',
    '- **Implementation:** `0x783661CB862b5044Ad9F0BE8a4AFb4E91041d95a`',
    '- **Open Proofs Explorer:** https://app.tandabill.world/proofs',
  ].join('\n'),
  '/explorer': [
    '# TandaBill World Chain Proofs (the Explorer tab was retired: Wave U2, owner 2026-12-13)',
    '- **Open Proofs:** https://app.tandabill.world/proofs',
  ].join('\n'),
  '/save': [
    '# TandaBill Save · Reserves (0% fee on principal · World Chain 480)',
    '- **Open Save:** https://app.tandabill.world/save',
    '- **Live 2-Tier TandaSave x Morpho:** `Re7 USDC` & `Re7 WLD` Chain-480 vaults.',
    '- **Merkl incentive rate for verified World ID humans on the first 1,000 units.**',
    '- **$0.00 Sovereign Exit: redeem back anytime via the Re7 vault exit.**',
  ].join('\n'),
  '/profile': [
    '# TandaBill Personal Standing & Concierge Profile',
    '- **Open Profile:** https://app.tandabill.world/profile',
    '- **30s Interactive Demo (Zero Wallet):** https://app.tandabill.world/learn',
  ].join('\n'),
  '/privacy': [
    '# TandaBill Privacy Policy',
    '- **Full Page:** https://app.tandabill.world/privacy',
    '- **Contact:** `tandabill-support@agentmail.to`',
  ].join('\n'),
  '/terms': [
    '# TandaBill Terms of Use',
    '- **Full Page:** https://app.tandabill.world/terms',
    '- **Contact:** `tandabill-support@agentmail.to`',
  ].join('\n'),
};

function parseQuality(rawParam: string): number {
  if (!rawParam) return 1;
  const m = /q=([0-9]*\.?[0-9]+)/i.exec(rawParam);
  if (!m) return 1;
  const n = Number(m[1]);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
}

export function prefersMarkdown(acceptHeader: string | null | undefined): boolean {
  if (!acceptHeader || typeof acceptHeader !== 'string') return false;
  let mdQ = -1;
  let htmlQ = 0;
  for (const rawPart of acceptHeader.split(',')) {
    const segs = rawPart.trim().split(';');
    const mime = (segs[0] || '').trim().toLowerCase();
    const q = parseQuality(segs.slice(1).join(';'));
    if (mime === 'text/markdown' || mime === 'text/x-markdown') {
      if (q > mdQ) mdQ = q;
    } else if (mime === 'text/html') {
      if (q > htmlQ) htmlQ = q;
    }
  }
  return mdQ > 0 && mdQ >= htmlQ;
}

function normPath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function resolveMarkdownForPath(pathname: string): string | null {
  const key = normPath(pathname);
  if (key === '/try') return MARKDOWN_ROUTES['/learn']; // U1 cutover: /try markdown continuity to /learn doc
  if (key === '/new') return MARKDOWN_ROUTES['/create'];
  if (MARKDOWN_ROUTES[key]) return MARKDOWN_ROUTES[key];
  if (/^\/bill\/0x[a-fA-F0-9]{40}$/.test(key)) {
    const billAddr = key.slice('/bill/'.length);
    return [
      `# TandaBill Escrow Receipt (\`${billAddr}\`)`,
      '',
      `- **World Chain (480) Contract View:** https://worldscan.org/address/${billAddr}`,
      `- **Open Interactive Bill Receipt:** https://app.tandabill.world/bill/${billAddr}`,
      '- **Settlement Rule:** Payouts require explicit one-tap claims; unexecuted escrows auto-unlock full permissionless refunds via the 72h automatic refund after 72 hours.',
    ].join('\n');
  }
  return null;
}

export function middleware(request: NextRequest) {
  const accept = request.headers.get('accept');
  if (!prefersMarkdown(accept)) {
    const res = NextResponse.next();
    res.headers.set('Vary', 'Accept');
    return res;
  }

  const pathname = request.nextUrl.pathname;
  const doc = resolveMarkdownForPath(pathname);
  if (doc) {
    return new NextResponse(`${doc}\n`, {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        Vary: 'Accept',
        'Cache-Control': 'public, max-age=60',
      },
    });
  }

  const notFoundDoc = [
    '# 404 · Page Not Found on app.tandabill.world',
    '',
    `The requested path \`${pathname}\` does not exist.`,
    '',
    '## Verified Entry Points (`$0.00` Fee · World Chain 480)',
    '- **4-Locale 30s Interactive Demo:** https://app.tandabill.world/learn',
    '- **60s Zero-Wallet Walkthrough:** https://app.tandabill.world/learn?invited=1',
    '- **Create Escrow Split:** https://app.tandabill.world/create',
    '- **Agent Reference (`llms.txt`):** https://app.tandabill.world/llms.txt',
    '- **Agent Reference (`agents.md`):** https://app.tandabill.world/agents.md',
    '- **OpenAPI Spec:** https://app.tandabill.world/openapi.json',
    '- **Streamable HTTP MCP:** https://fluxnimbusai.com/mcp',
  ].join('\n');

  return new NextResponse(`${notFoundDoc}\n`, {
    status: 404,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Vary: 'Accept',
    },
  });
}

export const config = {
  matcher: [
    '/((?!api/|_next/|brand/|skills/|\\.well-known/|favicon\\.|icon-|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|llms\\.txt|openapi\\.json|agents\\.md|4f8a2e9c71d34b60a5e819c2d70f3b84\\.txt).*)',
  ],
};

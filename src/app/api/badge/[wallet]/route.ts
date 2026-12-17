import { NextRequest, NextResponse } from "next/server";
import { getAddress } from "viem";
import { deriveHbsProfile } from "@/lib/hbsBand";
import {
  evaluateMultichainAndTwoPart,
  evaluateWtsTerm,
  isQuarantinedAddress,
} from "@/lib/multichainTrustEngine";
import { FOUNDER_EXCLUDED_WALLET } from "@/lib/tandaRiverUtility";
import { resolveBenchmarkHandle } from "@/lib/benchmarkHandles";
import { resolveHandle } from "@/lib/worldUsernames";
import {
  renderTandaShieldInnerPaths,
  resolveShieldColors,
  type ShieldActorKind,
} from "@/components/TandaShieldCrest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function shortAddress(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

async function resolveSubjectWallet(rawParam: string): Promise<{
  address: string | null;
  displayLabel: string;
}> {
  const trimmed = decodeURIComponent(rawParam || "").trim();
  if (!trimmed) return { address: null, displayLabel: "Invalid Wallet" };

  if (ADDR_RE.test(trimmed)) {
    const checksummed = getAddress(trimmed);
    return { address: checksummed.toLowerCase(), displayLabel: shortAddress(checksummed) };
  }

  const benchmark = resolveBenchmarkHandle(trimmed);
  if (benchmark) {
    return {
      address: benchmark.lower,
      displayLabel: benchmark.token,
    };
  }

  const cleanHandle = trimmed.replace(/^@+/, "");
  if (/^[a-zA-Z0-9][a-zA-Z0-9_.\-]{1,31}$/.test(cleanHandle)) {
    try {
      const rec = await Promise.race([
        resolveHandle(cleanHandle),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      if (rec?.address && ADDR_RE.test(rec.address)) {
        return {
          address: rec.address.toLowerCase(),
          displayLabel: `@${rec.username || cleanHandle}`,
        };
      }
    } catch {
      /* fail soft below */
    }
  }

  return { address: null, displayLabel: trimmed.slice(0, 24) };
}

function buildSvgBadge({
  subjectLabel,
  bandId,
  score100,
  statusText,
  actorKind,
  pocActive,
  quarantined,
}: {
  subjectLabel: string;
  bandId: string;
  score100: number;
  statusText: string;
  actorKind: ShieldActorKind;
  pocActive: boolean;
  quarantined: boolean;
}): string {
  const safeSubject = escapeXml(subjectLabel);
  const safeStatus = escapeXml(statusText);
  const safeBand = escapeXml(bandId);
  const { rim } = resolveShieldColors({ bandId, actorKind, pocActive, quarantined });
  const crestPaths = renderTandaShieldInnerPaths({
    bandId,
    actorKind,
    pocActive,
    quarantined,
  });
  const scoreColor = quarantined ? "#FB7185" : "#38BDF8";
  const statusColor = quarantined ? "#FDA4AF" : "#10B981";
  const aria = escapeXml(
    `TandaHBS Portable Badge for ${subjectLabel}: ${score100} of 100, ${statusText}`,
  );

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="88" viewBox="0 0 340 88" role="img" aria-label="${aria}">`,
    `<rect width="340" height="88" rx="14" fill="#070B14"/>`,
    `<rect x="1.5" y="1.5" width="337" height="85" rx="12.5" fill="#0D1526" stroke="${rim}" stroke-opacity="0.45" stroke-width="1"/>`,
    `<line x1="18" y1="2" x2="322" y2="2" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="1"/>`,
    `<g transform="translate(14 22)">${crestPaths}</g>`,
    `<text x="62" y="27" fill="#38BDF8" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10" font-weight="700" letter-spacing="1">TANDAHBS STANDING</text>`,
    `<text x="62" y="47" fill="#F8FAFC" font-family="system-ui,-apple-system,sans-serif" font-size="14" font-weight="700">${safeSubject}</text>`,
    `<text x="62" y="67" fill="${statusColor}" font-family="system-ui,-apple-system,sans-serif" font-size="11" font-weight="600">${safeStatus}</text>`,
    `<rect x="250" y="16" width="76" height="56" rx="10" fill="#070B14" stroke="${rim}" stroke-opacity="0.5"/>`,
    `<text x="288" y="44" text-anchor="middle" fill="${scoreColor}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="22" font-weight="700">${score100}</text>`,
    `<text x="288" y="62" text-anchor="middle" fill="#94A3B8" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10" font-weight="700">${quarantined ? "VETO" : `BAND ${safeBand}`}</text>`,
    `</svg>`,
  ].join("");
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ wallet: string }> },
) {
  const { wallet } = await context.params;
  const resolved = await resolveSubjectWallet(wallet);

  if (!resolved.address) {
    const svg = buildSvgBadge({
      subjectLabel: resolved.displayLabel,
      bandId: "B1",
      score100: 50,
      statusText: "Calm Band B1 Prior ($50 Cap)",
      actorKind: "newcomer",
      pocActive: false,
      quarantined: false,
    });
    return new NextResponse(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=60, s-maxage=120",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const lower = resolved.address;
  const founderExcluded = lower === FOUNDER_EXCLUDED_WALLET;
  const wtsTerm = evaluateWtsTerm(lower);
  const quarantined = !founderExcluded && (isQuarantinedAddress(lower) || wtsTerm.quarantined);

  if (quarantined) {
    const svg = buildSvgBadge({
      subjectLabel: resolved.displayLabel,
      bandId: "B1",
      score100: 0,
      statusText: "Blocked ($0 Cap) · Quarantined",
      actorKind: "quarantined",
      pocActive: false,
      quarantined: true,
    });
    return new NextResponse(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  let score100 = 50;
  let bandId = "B1";
  let capUsdc = 50;
  try {
    const derived = deriveHbsProfile({
      actorClass: "guest_bistander",
      settledBills: 0,
      cleanEpochs: 0,
      distinctCounterparties: 0,
      earnedStandingUsdc: 0,
      victimSelfRescueRefunds: 0,
    });
    bandId = derived.band.id;
    capUsdc = founderExcluded ? 50 : derived.band.humanCapUsdc;

    const twoPart = await Promise.race([
      evaluateMultichainAndTwoPart({
        address: lower,
        verified: false,
        founderExcluded,
        bandId: derived.band.id,
        settledBills: 0,
        refundedSelfRescues: 0,
        openBills: 0,
        distinctCounterparties: 0,
        billsTotal: 0,
        worldUsername: resolved.displayLabel.startsWith("@")
          ? resolved.displayLabel.slice(1)
          : null,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2200)),
    ]);
    if (twoPart) {
      score100 = twoPart.trustScore.score100;
    }
  } catch {
    score100 = 50;
  }

  const svg = buildSvgBadge({
    subjectLabel: resolved.displayLabel,
    bandId,
    score100,
    statusText: founderExcluded
      ? "Founder Neutrality ($50 Cap)"
      : `Band ${bandId} · $${capUsdc.toLocaleString("en-US")} Comfort Cap`,
    actorKind: resolved.displayLabel.startsWith("@") ? "poh" : "newcomer",
    pocActive: false,
    quarantined: false,
  });

  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

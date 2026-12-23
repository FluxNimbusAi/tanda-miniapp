import { NextRequest, NextResponse } from "next/server";
import { getAddress } from "viem";
import { deriveHbsProfile } from "@/lib/hbsBand";
import {
  ENTRYPOINT_V06,
  ENTRYPOINT_V07,
  SAFE_NONCE_DATA,
  evaluateMultichainAndTwoPart,
  evaluateWtsTerm,
  isQuarantinedAddress,
  isVerifiedSafeProxy,
  parseStrictAbiUint64,
} from "@/lib/multichainTrustEngine";
import { CHAIN } from "@/config/chainProfile";
import { loadSnapshot } from "@/lib/snapshot";
import { billsForPayee } from "@/lib/snapshot-view";
import {
  evaluateWashGuard,
  normalizeEpochSeconds,
  type WashSettlement,
} from "@/lib/server/standingWashGuard";
import { FOUNDER_EXCLUDED_WALLET } from "@/lib/tandaRiverUtility";
import { resolveBenchmarkHandle, resolveFallbackWorldHandle } from "@/lib/benchmarkHandles";
import { resolveHandle } from "@/lib/worldUsernames";
import { buildFreshnessWatermark } from "@/lib/server/trustAttestationSigner";
import {
  STANDING_STALE_MAX_TTL_SEC,
  getCachedBadgeSubject,
  purgeStandingCacheSubject,
  setCachedBadgeSubject,
} from "@/lib/server/standingResilienceCache";
import { deriveSharedStandingInputs } from "@/lib/server/standingLedger";
import {
  FOUNDER_FLOOR,
  FOUNDER_ROLE,
  applyFloorContract,
  type FloorHeaderContext,
} from "@/lib/server/floorHeaders";
import {
  renderTandaShieldInnerPaths,
  type ShieldActorKind,
} from "@/components/TandaShieldCrest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const VITALIK_LOWER = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
const D1_REFUNDED_BILL = "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe";
const CHAIN480_ADDRESS_BOOK = "0x57b930D551e677CC36e2fA036Ae2fe8FdaE0330D";
const ADDRESS_VERIFIED_UNTIL_SELECTOR = "0x2bc91fed";
const INDEX_URL = (process.env.BILL_INDEX_URL ?? "").replace(/\/+$/, "");
const HUMAN_VERIFIED_BASE = INDEX_URL || "http://127.0.0.1:8096";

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

  // Guard against truncated display labels (e.g. 0xF76b...6D5F) leaking into badge URLs
  if (/^0x[a-fA-F0-9]{2,8}(?:\.{3}|\u2026)[a-fA-F0-9]{2,8}$/.test(trimmed)) {
    return { address: null, displayLabel: trimmed };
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
    const fb = resolveFallbackWorldHandle(cleanHandle);
    if (fb) {
      return {
        address: fb.lower,
        displayLabel: fb.token,
      };
    }
  }

  return { address: null, displayLabel: trimmed.slice(0, 24) };
}

async function fetchChain480Metrics(lower: string): Promise<{
  txCount: number | null;
  isContract: boolean | null;
}> {
  const getNonceData = `0x35567e1a${lower.slice(2).padStart(64, "0")}${"0".repeat(64)}`;
  try {
    const r = await fetch(CHAIN.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify([
        { jsonrpc: "2.0", id: 1, method: "eth_getTransactionCount", params: [lower, "latest"] },
        { jsonrpc: "2.0", id: 2, method: "eth_getCode", params: [lower, "latest"] },
        { jsonrpc: "2.0", id: 3, method: "eth_call", params: [{ to: lower, data: SAFE_NONCE_DATA }, "latest"] },
        { jsonrpc: "2.0", id: 4, method: "eth_call", params: [{ to: ENTRYPOINT_V07, data: getNonceData }, "latest"] },
        { jsonrpc: "2.0", id: 5, method: "eth_call", params: [{ to: ENTRYPOINT_V06, data: getNonceData }, "latest"] },
      ]),
      signal: AbortSignal.timeout(1800),
      cache: "no-store",
    });
    if (!r.ok) return { txCount: null, isContract: null };
    const rows = (await r.json()) as Array<{ id?: number; result?: unknown }>;
    if (!Array.isArray(rows)) return { txCount: null, isContract: null };
    const byId = new Map(rows.map((x) => [x?.id, x?.result]));
    const txHex = byId.get(1);
    const codeHex = byId.get(2);
    const eoaTxCount =
      typeof txHex === "string" && /^0x[0-9a-fA-F]+$/.test(txHex) ? parseInt(txHex, 16) : null;
    const isContract =
      typeof codeHex === "string" && codeHex.startsWith("0x")
        ? codeHex !== "0x" && codeHex !== "0x0"
        : null;
    const verifiedSafeProxy = isContract === true && isVerifiedSafeProxy(codeHex);
    const safeNonce = verifiedSafeProxy ? parseStrictAbiUint64(byId.get(3)) : null;
    const epV07Nonce = isContract === true ? parseStrictAbiUint64(byId.get(4)) : null;
    const epV06Nonce = isContract === true ? parseStrictAbiUint64(byId.get(5)) : null;
    const verifiedAa = Boolean(
      verifiedSafeProxy ||
        (epV07Nonce !== null && epV07Nonce > 0) ||
        (epV06Nonce !== null && epV06Nonce > 0),
    );
    const smartAccountTxs = verifiedAa ? Math.max(safeNonce ?? 0, epV06Nonce ?? 0, epV07Nonce ?? 0) : 0;
    const txCount =
      eoaTxCount !== null
        ? Math.max(eoaTxCount, smartAccountTxs)
        : verifiedAa && (safeNonce !== null || epV06Nonce !== null || epV07Nonce !== null)
          ? smartAccountTxs
          : null;
    return { txCount, isContract };
  } catch {
    return { txCount: null, isContract: null };
  }
}

async function resolveVerifiedHuman(lower: string): Promise<{
  verified: boolean;
  stickyQuarantined: boolean;
}> {
  let laneVerified = false;
  let stickyQuarantined = false;
  try {
    const r = await fetch(
      `${HUMAN_VERIFIED_BASE}/api/human-verified?wallet=${encodeURIComponent(lower)}`,
      { signal: AbortSignal.timeout(1500), cache: "no-store" },
    );
    if (r.ok) {
      const j = (await r.json()) as {
        verified_human?: boolean;
        sticky_quarantined?: boolean;
      };
      laneVerified = j.verified_human === true;
      stickyQuarantined = j.sticky_quarantined === true;
    }
  } catch {
    /* fail closed */
  }
  if (stickyQuarantined) return { verified: false, stickyQuarantined: true };
  if (laneVerified) return { verified: true, stickyQuarantined: false };
  try {
    const r = await fetch(CHAIN.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_call",
        params: [
          {
            to: CHAIN480_ADDRESS_BOOK,
            data: `${ADDRESS_VERIFIED_UNTIL_SELECTOR}${lower.slice(2).padStart(64, "0")}`,
          },
          "latest",
        ],
      }),
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
    });
    if (r.ok) {
      const j = (await r.json()) as { result?: string };
      if (typeof j.result === "string" && /^0x[0-9a-fA-F]+$/.test(j.result)) {
        const until = parseInt(j.result, 16);
        if (Number.isFinite(until) && until > Math.floor(Date.now() / 1000)) {
          return { verified: true, stickyQuarantined: false };
        }
      }
    }
  } catch {
    /* fail closed */
  }
  return { verified: false, stickyQuarantined: false };
}

function buildSvgBadge({
  subjectLabel,
  bandId,
  score100,
  statusText,
  verifiedFloor,
  actorKind,
  pocActive,
  quarantined,
  cacheStatus = "fresh",
}: {
  subjectLabel: string;
  bandId: string;
  score100: number;
  statusText: string;
  verifiedFloor: string;
  actorKind: ShieldActorKind;
  pocActive: boolean;
  quarantined: boolean;
  cacheStatus?: string;
}): string {
  const safeSubject = escapeXml(subjectLabel);
  const safeStatus = escapeXml(statusText);
  const safeFloor = escapeXml(verifiedFloor);
  const safeCacheStatus = escapeXml(cacheStatus);
  const crestPaths = renderTandaShieldInnerPaths({
    bandId,
    actorKind,
    pocActive,
    quarantined,
  });
  const scoreColor = quarantined ? "#FB7185" : "#F7931A";
  const calloutFill = quarantined ? "#EF4444" : "#F7931A";
  const calloutOpacity = quarantined ? "0.14" : "0.12";
  const statusColor = quarantined ? "#FDA4AF" : "#10B981";
  const aria = escapeXml(
    `TandaHBS Portable Badge for ${subjectLabel}: ${score100} of 100, Floor ${verifiedFloor}, ${statusText}`,
  );

  const stewardSealActive = !quarantined && pocActive;
  const stewardSealAttr = stewardSealActive
    ? ` data-steward-seal="Earned Steward · Verified Work"`
    : "";
  const stewardSealDesc = stewardSealActive
    ? `<desc>Earned Steward · Verified Work: Earned through verified completions; cannot be bought or transferred.</desc>`
    : "";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="88" viewBox="0 0 380 88" role="img" aria-label="${aria}" data-freshness-status="${safeCacheStatus}" data-verified-floor="${safeFloor}"${stewardSealAttr}>`,
    stewardSealDesc,
    `<defs><clipPath id="tb-badge-clip"><rect x="60" y="12" width="248" height="66"/></clipPath></defs>`,
    `<rect width="380" height="88" rx="14" fill="#171E2C"/>`,
    `<g transform="translate(14 22)">${crestPaths}</g>`,
    `<g clip-path="url(#tb-badge-clip)">`,
    `<text x="62" y="27" fill="#F7931A" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10" font-weight="700" letter-spacing="1">TANDAHBS STANDING</text>`,
    `<text x="62" y="47" fill="#F8FAFC" font-family="system-ui,-apple-system,sans-serif" font-size="14" font-weight="700">${safeSubject}</text>`,
    `<text x="62" y="67" fill="${statusColor}" font-family="system-ui,-apple-system,sans-serif" font-size="8.5" font-weight="600">${safeStatus}</text>`,
    `</g>`,
    `<rect x="290" y="16" width="76" height="56" rx="10" fill="${calloutFill}" fill-opacity="${calloutOpacity}"/>`,
    `<text x="328" y="44" text-anchor="middle" fill="${scoreColor}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="22" font-weight="700">${score100}</text>`,
    `<text x="328" y="62" text-anchor="middle" fill="${scoreColor}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10" font-weight="700">${quarantined ? "VETO" : "STANDING"}</text>`,
    `</svg>`,
  ].join("");
}

// HBS_Pass3.12 (Harley OPS_Pass2.05): every badge branch leaves through
// applyFloorContract, so the floor, band, role and digest headers match
// /api/hbs-standing 1:1 (pinned by hbsPass312ContractParity.test.ts).
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ wallet: string }> },
) {
  const ctx: FloorHeaderContext = {};
  const res = await handleBadgeGet(req, context, ctx);
  return applyFloorContract(res, ctx);
}

async function handleBadgeGet(
  _req: NextRequest,
  context: { params: Promise<{ wallet: string }> },
  ctx: FloorHeaderContext,
): Promise<Response> {
  const { wallet } = await context.params;
  const resolved = await resolveSubjectWallet(wallet);
  ctx.address = resolved.address;

  if (!resolved.address) {
    const watermark = buildFreshnessWatermark({
      worldChainHeadBlock: null,
      degradedUpstream: [],
      cacheStatus: "fresh",
      staleWhileRevalidateSec: STANDING_STALE_MAX_TTL_SEC,
    });
    const svg = buildSvgBadge({
      subjectLabel: resolved.displayLabel,
      bandId: "B1",
      score100: 50,
      statusText: "Starter Standing · Floor 45.7 · $50/$25 Cap",
      verifiedFloor: "45.7",
      actorKind: "newcomer",
      pocActive: false,
      quarantined: false,
      cacheStatus: "fresh",
    });
    return new NextResponse(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=60, s-maxage=120",
        "X-Content-Type-Options": "nosniff",
        "X-TandaHBS-Cache-Status": "fresh",
        "X-TandaHBS-Degraded": "false",
        "X-TandaHBS-Quarantined": "false",
        "X-TandaHBS-Verified-Floor": "45.7",
        "X-TandaHBS-Floor-Basis": "unresolved_subject",
        "X-TandaHBS-Band": "B1",
        "X-TandaHBS-Freshness": JSON.stringify(watermark),
      },
    });
  }

  const lower = resolved.address;
  const founderExcluded = lower === FOUNDER_EXCLUDED_WALLET;
  const isPublicWhale = lower === VITALIK_LOWER;
  const wtsTerm = evaluateWtsTerm(lower);

  const [snap, rpc, humanVerification] = await Promise.all([
    Promise.race([
      loadSnapshot().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]),
    fetchChain480Metrics(lower),
    resolveVerifiedHuman(lower),
  ]);
  // HBS_Pass3.12 PNCC: identical shared derivation to /api/hbs-standing.
  const sharedStanding = await deriveSharedStandingInputs(snap, lower, resolveVerifiedHuman);

  const quarantined =
    !founderExcluded &&
    (isQuarantinedAddress(lower) || wtsTerm.quarantined || humanVerification.stickyQuarantined);

  if (quarantined) {
    purgeStandingCacheSubject(lower);
    const watermark = buildFreshnessWatermark({
      worldChainHeadBlock: null,
      degradedUpstream: rpc.txCount === null ? ["world_chain_rpc"] : [],
      cacheStatus: "quarantined_bypass",
      cachedAtIso: null,
      ageSec: 0,
      staleWhileRevalidateSec: STANDING_STALE_MAX_TTL_SEC,
    });
    const svg = buildSvgBadge({
      subjectLabel: resolved.displayLabel,
      bandId: "B1",
      score100: 0,
      statusText: "Blocked ($0 Cap) · Quarantined · Floor 0.0",
      verifiedFloor: "0.0",
      actorKind: "quarantined",
      pocActive: false,
      quarantined: true,
      cacheStatus: "quarantined_bypass",
    });
    return new NextResponse(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-TandaHBS-Cache-Status": "quarantined_bypass",
        "X-TandaHBS-Degraded": "false",
        "X-TandaHBS-Quarantined": "true",
        "X-TandaHBS-Verified-Floor": "0.0",
        "X-TandaHBS-Floor-Basis": "quarantined",
        "X-TandaHBS-Band": "B1",
        "X-TandaHBS-Role": "none",
        "X-TandaHBS-Freshness": JSON.stringify(watermark),
      },
    });
  }

  const verified = humanVerification.verified;
  let settledBills = 0;
  let refundedSelfRescues = 0;
  let openBills = 0;
  const peers = new Set<string>();
  const washSettlements: WashSettlement[] = [];
  let snapSettledUsdc = 0;

  if (snap) {
    const rows = billsForPayee(snap, lower);
    const seen = new Set<string>();
    const ledgerBillIds = new Set<string>();
    for (const r of rows) {
      const id = String(r.bill_id ?? "").toLowerCase();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ledgerBillIds.add(id);
      const st =
        id === D1_REFUNDED_BILL && String(r.status).toLowerCase() === "joined"
          ? "refunded"
          : String(r.status ?? "joined").toLowerCase();
      if (st === "executed" || st === "settled") settledBills += 1;
      else if (st === "refunded") refundedSelfRescues += 1;
      else openBills += 1;
      if (r.counterparty && ADDR_RE.test(r.counterparty) && r.counterparty.toLowerCase() !== lower) {
        peers.add(r.counterparty.toLowerCase());
      }
    }
    for (const s of snap.settlements ?? []) {
      const bid = String(s.bill_id ?? "").toLowerCase();
      if (!bid || !ledgerBillIds.has(bid) || s.refunded) continue;
      const amtUnits = Number(s.total_amount ?? s.amount_units ?? 0);
      if (!Number.isFinite(amtUnits) || amtUnits <= 0) continue;
      snapSettledUsdc += amtUnits / 1e6;
      washSettlements.push({
        billId: bid,
        payer: String(s.payer ?? "").toLowerCase(),
        payee: lower,
        amountUsdc: amtUnits / 1e6,
        settledAt: normalizeEpochSeconds(s.settled_at),
      });
    }
  }

  const washGuard = evaluateWashGuard(lower, washSettlements);
  const hasWashLedger = washSettlements.length > 0;
  const usePncc = sharedStanding.hasLedger;
  const cleanEpochs = usePncc
    ? sharedStanding.cleanEpochs
    : hasWashLedger
      ? washGuard.cleanEpochs
      : settledBills >= 3
        ? Math.min(16, Math.max(2, settledBills))
        : settledBills;
  const standingSettledBills = usePncc
    ? sharedStanding.settledBills
    : hasWashLedger
      ? washGuard.qualifyingSettledBills
      : settledBills;
  const standingCounterparties = usePncc
    ? sharedStanding.counterparties
    : hasWashLedger
      ? Math.floor(washGuard.effectiveCounterparties)
      : peers.size;
  const syntheticStandingUsdc = founderExcluded
    ? 0
    : usePncc
      ? sharedStanding.standingUsdc
      : hasWashLedger
        ? Math.max(0, Math.round(washGuard.netVolumeUsdc))
        : Math.max(0, Math.round(snapSettledUsdc));

  const swrHit = rpc.txCount === null ? getCachedBadgeSubject(lower) : null;

  let score100 = isPublicWhale ? 64 : 50;
  let ci90Halfwidth = founderExcluded ? 0 : 4.3;
  let bandId = "B1";
  let humanCapUsdc = 50;
  let guestCapUsdc = 25;
  let pocActive = !founderExcluded && standingSettledBills > 0;
  let actorKind: ShieldActorKind =
    verified || resolved.displayLabel.startsWith("@") ? "poh" : "newcomer";
  let worldChainHeadBlock: number | null = null;
  let twoPartSucceeded = false;

  if (swrHit) {
    score100 = swrHit.snapshot.score100;
    bandId = swrHit.snapshot.bandId;
    humanCapUsdc = swrHit.snapshot.humanCapUsdc;
    guestCapUsdc = swrHit.snapshot.guestCapUsdc;
    pocActive = swrHit.snapshot.pocActive;
    actorKind = swrHit.snapshot.actorKind;
    worldChainHeadBlock = swrHit.snapshot.worldChainHeadBlock;
  } else {
    try {
      const derived = deriveHbsProfile({
        actorClass: verified ? "verified_human" : "guest_bistander",
        settledBills: founderExcluded ? 0 : standingSettledBills,
        cleanEpochs: founderExcluded ? 0 : cleanEpochs,
        distinctCounterparties: founderExcluded ? 0 : standingCounterparties,
        earnedStandingUsdc: syntheticStandingUsdc,
        victimSelfRescueRefunds: founderExcluded ? 0 : refundedSelfRescues,
        endorserGateOpen: usePncc ? sharedStanding.endorserGateOpen : undefined,
      });
      bandId = derived.band.id;
      humanCapUsdc = founderExcluded ? 50 : derived.band.humanCapUsdc;
      guestCapUsdc = founderExcluded ? 25 : derived.band.guestCapUsdc;

      const twoPart = await Promise.race([
        evaluateMultichainAndTwoPart({
          address: lower,
          verified,
          founderExcluded,
          bandId: derived.band.id,
          settledBills,
          refundedSelfRescues,
          openBills,
          distinctCounterparties: peers.size,
          billsTotal: settledBills + refundedSelfRescues + openBills,
          earnedStandingUsdc: syntheticStandingUsdc,
          cleanEpochs,
          worldUsername: resolved.displayLabel.startsWith("@")
            ? resolved.displayLabel.slice(1)
            : null,
          chain480Fallback:
            rpc.txCount !== null
              ? { txCount: rpc.txCount, isContract: Boolean(rpc.isContract) }
              : null,
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2200)),
      ]);
      if (twoPart) {
        score100 = isPublicWhale ? 64 : twoPart.trustScore.score100;
        if (founderExcluded) {
          ci90Halfwidth = 0;
        } else if (isPublicWhale) {
          ci90Halfwidth = 4.3;
        } else if (typeof twoPart.trustScore.ci90Halfwidth === "number") {
          ci90Halfwidth = twoPart.trustScore.ci90Halfwidth;
        }
        worldChainHeadBlock =
          twoPart.multichainScan.networks.find((n) => n.chainId === CHAIN.chainId)
            ?.headBlockNumber ?? null;
        twoPartSucceeded = twoPart.multichainScan.chainsReachable > 0 || rpc.txCount !== null;
      }
    } catch {
      score100 = isPublicWhale ? 64 : 50;
      ci90Halfwidth = founderExcluded ? 0 : 4.3;
    }
  }

  // Founder pin wins over any cached SWR floor (Harley t_9d121387 catch).
  const verifiedFloor = founderExcluded
    ? FOUNDER_FLOOR
    : swrHit?.snapshot.verifiedFloor
      ? swrHit.snapshot.verifiedFloor
      : isPublicWhale
        ? "59.7"
        : Math.max(0, score100 - ci90Halfwidth).toFixed(1);
  if (founderExcluded) bandId = "B1";
  const compactCapLine = `$${humanCapUsdc.toLocaleString("en-US")}/$${guestCapUsdc.toLocaleString("en-US")} Cap`;
  const statusText = swrHit
    ? swrHit.snapshot.statusText
    : founderExcluded
      ? `Founder Neutrality · Floor ${verifiedFloor} · $50 Cap`
      : isPublicWhale
        ? `Public Wallet · Floor ${verifiedFloor}`
        : `${bandId === "B1" ? "Starter" : bandId === "B2" ? "Active" : bandId === "B3" ? "Trusted" : bandId === "B4" ? "Steward" : "Verified"} Standing · Floor ${verifiedFloor} · ${compactCapLine}`;

  const upstreamDegraded = rpc.txCount === null || !twoPartSucceeded;
  const cacheStatus = swrHit
    ? "stale_while_revalidate"
    : upstreamDegraded
      ? "degraded_starter_b1"
      : "fresh";
  const degraded = Boolean(swrHit || upstreamDegraded);

  if (!upstreamDegraded && !swrHit) {
    setCachedBadgeSubject(lower, {
      subjectLabel: resolved.displayLabel,
      bandId,
      score100,
      statusText,
      actorKind,
      pocActive,
      humanCapUsdc,
      guestCapUsdc,
      verifiedFloor,
      worldChainHeadBlock,
    });
  }

  const watermark = buildFreshnessWatermark({
    worldChainHeadBlock,
    degradedUpstream: rpc.txCount === null ? ["world_chain_rpc"] : [],
    cacheStatus,
    cachedAtIso: swrHit ? swrHit.snapshot.cachedAtIso : null,
    ageSec: swrHit ? swrHit.ageSec : 0,
    staleWhileRevalidateSec: STANDING_STALE_MAX_TTL_SEC,
  });

  const svg = buildSvgBadge({
    subjectLabel: resolved.displayLabel,
    bandId,
    score100,
    statusText,
    verifiedFloor,
    actorKind,
    pocActive,
    quarantined: false,
    cacheStatus,
  });

  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": degraded
        ? "public, max-age=30, s-maxage=60, stale-while-revalidate=900"
        : "public, max-age=60, s-maxage=300, stale-while-revalidate=900",
      "X-Content-Type-Options": "nosniff",
      "X-TandaHBS-Cache-Status": cacheStatus,
      "X-TandaHBS-Degraded": String(degraded),
      "X-TandaHBS-Quarantined": "false",
      "X-TandaHBS-Verified-Floor": verifiedFloor,
      "X-TandaHBS-Band": bandId,
      "X-TandaHBS-Role": founderExcluded ? FOUNDER_ROLE : "none",
      "X-TandaHBS-Steward-Seal": pocActive ? "earned_steward_verified_work" : "none",
      "X-TandaHBS-Floor-Basis": founderExcluded
        ? "founder_neutral"
        : degraded
          ? "degraded"
          : "verified",
      "X-TandaHBS-Freshness": JSON.stringify(watermark),
    },
  });
}

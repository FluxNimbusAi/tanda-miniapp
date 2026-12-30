// TandaHBS Personal Standing Statement API (World Chain read-only).
// Internal mathematical scoring weights remain 100% AI-adjudicated and
// proprietary under FluxNimbusAi stewardship to defeat gaming and unwarranted
// disputes. This route returns qualitative standing pillars, canonical safety
// ceilings, and positive next-step guidance without exposing internal weights.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { createHash, createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAddress } from "viem";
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
import { computeReasonCode, isCanaryHba, LCB90_Q } from "@/lib/u6Prb";
import { evaluateTandahbsV2 } from "@/lib/server/tandahbsV2Engine";
import {
  applyStandingGradientMasking,
  evaluateExtractionShield,
  extractTrustedClientIpKey,
  recordTargetActivityOutcome,
  resetCsoHbsShield,
} from "@/lib/csoHbsShield";
import { CHAIN } from "@/config/chainProfile";
import { loadSnapshot } from "@/lib/snapshot";
import { billsForPayee } from "@/lib/snapshot-view";
import {
  lookupUsernamesForWallets,
  normalizeHandle,
  resolveHandle,
  UsernameServiceError,
} from "@/lib/worldUsernames";
import { resolveBenchmarkHandle, resolveFallbackWorldHandle } from "@/lib/benchmarkHandles";
import {
  GUEST_BISTANDER_CEILING_USDC,
  HBS_BANDS,
  STANDALONE_BOT_CEILING_USDC,
  deriveHbsProfile,
  type HbsActorClass,
  type HbsBandId,
} from "@/lib/hbsBand";
import {
  claimUnverifiedRequesterForIp,
  evaluateStandingQuota,
  isGuestQuotaExhaustedForHandle,
  isHandleMissThrottled,
  recordHandleMiss,
  registerStandingQuotaResetHook,
  tagLastQuotaHitWithHandle,
  type StandingQuotaTier,
} from "@/lib/standingQuota";
import { buildRiverUtilityPassport } from "@/lib/tandaRiverUtility";
import type { FreshnessWatermark, UpstreamDegradationId } from "@/lib/multichainTrustEngine";
import {
  buildFreshnessWatermark,
  signTrustAttestationServer,
} from "@/lib/server/trustAttestationSigner";
import {
  evaluateWashGuard,
  normalizeEpochSeconds,
  type WashSettlement,
} from "@/lib/server/standingWashGuard";
import {
  STANDING_STALE_MAX_TTL_SEC,
  getCachedStandingSubject,
  purgeStandingCacheSubject,
  resetStandingResilienceCacheForTests,
  setCachedStandingSubject,
} from "@/lib/server/standingResilienceCache";
import { deriveSharedStandingInputs } from "@/lib/server/standingLedger";
import {
  FOUNDER_ROLE,
  applyFloorContract,
  floorDigest,
  type FloorHeaderContext,
} from "@/lib/server/floorHeaders";

registerStandingQuotaResetHook(() => {
  resetCsoHbsShield();
  resetStandingResilienceCacheForTests();
});

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const INDEX_URL = (process.env.BILL_INDEX_URL ?? "").replace(/\/+$/, "");
const D1_REFUNDED_BILL = "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe";
const FOUNDER_EXCLUDED = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

// CSO-P0-01: server-side verified_human lanes: the :8096 human-verified API
// (tanda#402) plus the Chain-480 AddressBook addressVerifiedUntil(address)
// fallback (selector 0x2bc91fed). The ?verified=*** URL query param is
// NEVER read for scoring or attestation signing.
const CHAIN480_ADDRESS_BOOK = "0x57b930D551e677CC36e2fA036Ae2fe8FdaE0330D";
const ADDRESS_VERIFIED_UNTIL_SELECTOR = "0x2bc91fed";
const HUMAN_VERIFIED_BASE = INDEX_URL || "http://127.0.0.1:8096";

export type StandingPillarTier = "Exemplary" | "Established" | "Building" | "Baseline";

export interface StandingPillar {
  id: string;
  label: string;
  tier: StandingPillarTier;
  fillPct: number;
  summary: string;
}

async function resolveVerifiedSessionWallet(req: NextRequest): Promise<string | null> {
  const cookie =
    typeof req.headers?.get === "function" ? req.headers.get("cookie") ?? "" : "";
  if (!cookie) return null;
  try {
    const { auth } = await import("@/auth");
    const session = await auth();
    const w = session?.user?.walletAddress;
    if (typeof w === "string" && ADDR_RE.test(w)) {
      return w.toLowerCase();
    }
  } catch {
    /* non-Next test runner or unauthenticated */
  }
  return null;
}

async function reverseLookupUsername(lower: string): Promise<{
  username: string | null;
  degraded: boolean;
}> {
  const TIMEOUT_SENTINEL = Symbol("username_timeout");
  try {
    const checksummed = getAddress(lower);
    const outcome = await Promise.race([
      lookupUsernamesForWallets([checksummed]),
      new Promise<typeof TIMEOUT_SENTINEL>((resolve) =>
        setTimeout(() => resolve(TIMEOUT_SENTINEL), 1800),
      ),
    ]);
    if (outcome === TIMEOUT_SENTINEL) {
      return { username: null, degraded: true };
    }
    const rec = outcome.get(lower);
    return {
      username: rec ? rec.username.replace(/^@+/, "") || null : null,
      degraded: false,
    };
  } catch {
    return { username: null, degraded: true };
  }
}

async function fetchChainMetrics(lower: string): Promise<{
  ok: boolean;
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
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!r.ok) return { ok: false, txCount: null, isContract: null };
    const rows = (await r.json()) as Array<{ id?: number; result?: unknown }>;
    if (!Array.isArray(rows)) return { ok: false, txCount: null, isContract: null };
    const byId = new Map(rows.map((x) => [x?.id, x?.result]));
    const txHex = byId.get(1);
    const codeHex = byId.get(2);
    const eoaTxCount =
      typeof txHex === "string" && /^0x[0-9a-fA-F]+$/.test(txHex) ? parseInt(txHex, 16) : null;
    const isContract =
      typeof codeHex === "string" && codeHex.startsWith("0x")
        ? codeHex !== "0x" && codeHex !== "0x0"
        : null;
    // RT-WEB-10: only trust self-reported Safe nonce() when bytecode matches a bounded proxy without self-implemented 0xaffed0e0
    const verifiedSafeProxy = isContract === true && isVerifiedSafeProxy(codeHex);
    const safeNonce = verifiedSafeProxy ? parseStrictAbiUint64(byId.get(3)) : null;
    const epV07Nonce = isContract === true ? parseStrictAbiUint64(byId.get(4)) : null;
    const epV06Nonce = isContract === true ? parseStrictAbiUint64(byId.get(5)) : null;
    const verifiedAa = Boolean(
      verifiedSafeProxy ||
        (epV07Nonce !== null && epV07Nonce > 0) ||
        (epV06Nonce !== null && epV06Nonce > 0),
    );
    const smartAccountTxs =
      verifiedAa ? Math.max(safeNonce ?? 0, epV06Nonce ?? 0, epV07Nonce ?? 0) : 0;
    const txCount =
      eoaTxCount !== null
        ? Math.max(eoaTxCount, smartAccountTxs)
        : verifiedAa && (safeNonce !== null || epV06Nonce !== null || epV07Nonce !== null)
          ? smartAccountTxs
          : null;
    return { ok: txCount !== null || isContract !== null, txCount, isContract };
  } catch {
    return { ok: false, txCount: null, isContract: null };
  }
}

// CSO-P0-01: verified_human derives STRICTLY server-side, never from any URL
// query param. Lane 1: :8096 /api/human-verified?wallet= (tanda#402). Lane 2
// (fallback): Chain-480 AddressBook addressVerifiedUntil(address), a live,
// unexpired verification record verifies server-side. sticky_quarantined=true
// forces verified_human=false and the $0 human cap. Outages fail closed.
async function resolveVerifiedHuman(lower: string): Promise<{
  verified: boolean;
  stickyQuarantined: boolean;
}> {
  let laneVerified = false;
  let stickyQuarantined = false;
  try {
    const r = await fetch(
      `${HUMAN_VERIFIED_BASE}/api/human-verified?wallet=${encodeURIComponent(lower)}`,
      { signal: AbortSignal.timeout(2500), cache: "no-store" },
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
    /* fail closed; an outage never verifies */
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
      signal: AbortSignal.timeout(2500),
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

// HBS_Pass3.12 (Harley OPS_Pass2.05): every return branch, including 400,
// 404, 429 and 502, leaves through applyFloorContract so the verified floor,
// band, role, digest and safety headers are always present.
export async function GET(req: NextRequest) {
  const ctx: FloorHeaderContext = {};
  const res = await handleStandingGet(req, ctx);
  return applyFloorContract(res, ctx);
}

async function handleStandingGet(req: NextRequest, ctx: FloorHeaderContext): Promise<Response> {
  const raw = (
    req.nextUrl.searchParams.get("address") ??
    req.nextUrl.searchParams.get("wallet") ??
    req.nextUrl.searchParams.get("username") ??
    req.nextUrl.searchParams.get("handle") ??
    req.nextUrl.searchParams.get("q") ??
    req.nextUrl.searchParams.get("target") ??
    ""
  ).trim();

  const ipKey = extractTrustedClientIpKey(req.headers);
  let lower = "";
  let worldUsername: string | null = null;
  let resolvedHandleToken: string | null = null;

  if (ADDR_RE.test(raw)) {
    lower = raw.toLowerCase();
  } else {
    // U4 defect fix (Gate-B A · Harley verdict 2026-12-13): known benchmark
    // handles resolve locally because the World usernames service holds no record
    // for them (verified live 404), so a typed "vitalik.eth" must not 400 at
    // the normalizeHandle gate nor 404 at the service lookup.
    const bench = resolveBenchmarkHandle(raw);
    if (bench) {
      lower = bench.lower;
      worldUsername = bench.handle;
      resolvedHandleToken = bench.token;
    } else {
      const handle = /^0x[0-9a-f]{2,}$/i.test(raw) ? null : normalizeHandle(raw);
      if (!handle) {
        return NextResponse.json(
          { error: "address must be 0x + 40 hex or World @username" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      if (isHandleMissThrottled(ipKey)) {
        return NextResponse.json(
          {
            error: "Too many unrecognized @username lookups; try again shortly or query a 0x address.",
            code: "username_miss_throttled",
          },
          { status: 429, headers: NO_STORE_HEADERS },
        );
      }
      const handleToken = `@${handle}`;
      const guestHandlePrecheck = isGuestQuotaExhaustedForHandle(ipKey, handleToken);
      if (guestHandlePrecheck.exhausted) {
        return NextResponse.json(
          {
            error:
              "Daily fair-use lookup allowance reached: connect your wallet or build TandaHBS standing for 40-2,500 daily checks (zero paywalls).",
            code: "hbs_daily_quota_reached",
            quota: guestHandlePrecheck.quota,
          },
          { status: 429, headers: NO_STORE_HEADERS },
        );
      }
      try {
        const rec = await resolveHandle(handle);
        if (rec === null) {
          const fb = resolveFallbackWorldHandle(handle);
          if (fb) {
            lower = fb.lower;
            worldUsername = fb.handle;
            resolvedHandleToken = fb.token;
          } else {
            recordHandleMiss(ipKey);
            return NextResponse.json(
              { error: `No World @username matches @${handle}`, code: "username_not_found" },
              { status: 404, headers: NO_STORE_HEADERS },
            );
          }
        } else {
          lower = rec.address.toLowerCase();
          // Owner U3: strip any leading @ the service returns so worldHandle below
          // carries exactly one @ ("@vitalik.eth", never "@@vitalik.eth").
          worldUsername = rec.username.replace(/^@+/, "");
          resolvedHandleToken = handleToken;
        }
      } catch (err) {
        const fb = resolveFallbackWorldHandle(handle);
        if (fb) {
          lower = fb.lower;
          worldUsername = fb.handle;
          resolvedHandleToken = fb.token;
        } else {
          const msg =
            err instanceof UsernameServiceError
              ? "World username service unavailable; try a 0x address"
              : "World username lookup failed";
          return NextResponse.json(
            { error: msg, code: "username_service_unavailable" },
            { status: 502, headers: NO_STORE_HEADERS },
          );
        }
      }
    }
  }

  ctx.address = lower;
  // RT-WEB-01 + RT-WEB-04: evaluate quota & CSO HBS Behavioral Shield BEFORE upstream RPC/indexer work.
  const verifiedSessionWallet = await resolveVerifiedSessionWallet(req);
  const requesterRaw = (req.nextUrl.searchParams.get("requester") ?? "").trim().toLowerCase();
  const claimedRequester = ADDR_RE.test(requesterRaw)
    ? requesterRaw
    : verifiedSessionWallet && ADDR_RE.test(verifiedSessionWallet)
      ? verifiedSessionWallet.toLowerCase()
      : null;
  const sessionMatchesRequester = Boolean(
    verifiedSessionWallet && (!claimedRequester || verifiedSessionWallet === claimedRequester),
  );
  const effectiveRequester = verifiedSessionWallet
    ? verifiedSessionWallet
    : claimedRequester && claimUnverifiedRequesterForIp(ipKey, claimedRequester)
      ? claimedRequester
      : null;

  // Bind unauthenticated callers strictly to their IPv6 /64 or IPv4 ipKey bucket so rotating ?requester cannot mint new buckets.
  const callerKey = sessionMatchesRequester && verifiedSessionWallet ? `w:${verifiedSessionWallet}` : ipKey;
  const selfLookupExempt = Boolean(effectiveRequester && effectiveRequester === lower);

  const shieldPre = evaluateExtractionShield({
    ipKey,
    target: lower,
    operation: "check_wallet",
    source: "miniapp_hbs_standing",
    isAuthenticated: Boolean(verifiedSessionWallet),
  });
  if (shieldPre.blocked && !selfLookupExempt) {
    return NextResponse.json(
      {
        error:
          "Automated model-extraction or grid-sweep pattern throttled by TandaHBS Sovereign Shield.",
        code: "cso_shield_blocked",
      },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  // CSO-P0-01: the ?verified=*** URL query param is NEVER trusted: verified
  // derives strictly server-side via resolveVerifiedHuman() below.

  let billsList: Array<{
    bill_id: string;
    status: string;
    counterparty?: string | null;
    amount_units?: string | number | null;
  }> = [];
  let sourceOk = false;

  if (INDEX_URL) {
    try {
      const up = await fetch(`${INDEX_URL}/api/bills-for?address=${encodeURIComponent(lower)}`, {
        signal: AbortSignal.timeout(2500),
        cache: "no-store",
      });
      if (up.ok) {
        const j = (await up.json()) as { bills?: typeof billsList };
        if (Array.isArray(j.bills)) {
          billsList = j.bills;
          sourceOk = true;
        }
      }
    } catch {
      /* fall through to snapshot */
    }
  }

  let snapSettledUsdc = 0;
  let loadedSnap: Awaited<ReturnType<typeof loadSnapshot>> = null;
  try {
    const snap = await Promise.race([
      loadSnapshot(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    loadedSnap = snap;
    if (snap) {
      const rows = billsForPayee(snap, lower);
      if (!sourceOk || rows.length > billsList.length) {
        billsList = rows.map((r) => ({
          bill_id: r.bill_id,
          status: r.status,
          counterparty: r.counterparty ?? null,
        }));
      }
      sourceOk = true;
      const myBillIds = new Set(billsList.map((b) => b.bill_id.toLowerCase()));
      for (const s of snap.settlements ?? []) {
        if (myBillIds.has(String(s.bill_id ?? "").toLowerCase()) && !s.refunded) {
          const amt = Number(s.total_amount ?? s.amount_units ?? 0);
          if (Number.isFinite(amt) && amt > 0) snapSettledUsdc += amt / 1e6;
        }
      }
    }
  } catch {
    /* non-fatal */
  }

  // CSO-P0-03: wash-settlement ledger: snapshot settlements carry payer +
  // settled_at + amount; indexer bills contribute amounts with unknown
  // timestamps (the guard fails closed on unknown epochs).
  const washSettlements: WashSettlement[] = [];
  if (loadedSnap) {
    const ledgerBillIds = new Set(
      billsList.map((b) => String(b.bill_id ?? "").toLowerCase()),
    );
    for (const s of loadedSnap.settlements ?? []) {
      const bid = String(s.bill_id ?? "").toLowerCase();
      if (!bid || !ledgerBillIds.has(bid) || s.refunded) continue;
      const amtUnits = Number(s.total_amount ?? s.amount_units ?? 0);
      if (!Number.isFinite(amtUnits) || amtUnits <= 0) continue;
      washSettlements.push({
        billId: bid,
        payer: String(s.payer ?? "").toLowerCase(),
        payee: lower,
        amountUsdc: amtUnits / 1e6,
        settledAt: normalizeEpochSeconds(s.settled_at),
      });
    }
  }
  for (const b of billsList) {
    const id = String(b.bill_id ?? "").toLowerCase();
    const st = String(b.status ?? "").toLowerCase();
    if (st !== "executed" && st !== "settled") continue;
    if (washSettlements.some((w) => w.billId === id)) continue;
    const amtRaw = b.amount_units;
    const amt = typeof amtRaw === "number" ? amtRaw : Number(amtRaw ?? NaN);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    washSettlements.push({
      billId: id,
      payer:
        b.counterparty && ADDR_RE.test(b.counterparty)
          ? b.counterparty.toLowerCase()
          : "",
      payee: lower,
      amountUsdc: amt / 1e6,
      settledAt: null,
    });
  }

  const [rpc, reverseLookup, humanVerification, sharedStanding] = await Promise.all([
    fetchChainMetrics(lower),
    worldUsername === null
      ? reverseLookupUsername(lower)
      : Promise.resolve({ username: worldUsername, degraded: false }),
    resolveVerifiedHuman(lower),
    // HBS_Pass3.12 PNCC: the same both direction pair ledger the badge uses.
    deriveSharedStandingInputs(loadedSnap, lower, resolveVerifiedHuman),
  ]);
  if (!worldUsername && reverseLookup.username) worldUsername = reverseLookup.username;

  // CSO-P0-01: server-derived verification: NEVER from the URL query string.
  const verified = humanVerification.verified;
  const stickyQuarantined = humanVerification.stickyQuarantined;

  let settledBills = 0;
  let refundedSelfRescues = 0;
  let openBills = 0;
  const peers = new Set<string>();
  const seen = new Set<string>();

  for (const b of billsList) {
    const id = String(b.bill_id ?? "").toLowerCase();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const st =
      id === D1_REFUNDED_BILL && String(b.status).toLowerCase() === "joined"
        ? "refunded"
        : String(b.status ?? "joined").toLowerCase();
    if (st === "executed" || st === "settled") settledBills += 1;
    else if (st === "refunded") refundedSelfRescues += 1;
    else openBills += 1;
    if (b.counterparty && ADDR_RE.test(b.counterparty) && b.counterparty.toLowerCase() !== lower) {
      peers.add(b.counterparty.toLowerCase());
    }
  }

  const distinctCounterparties = peers.size;
  const founderExcluded = lower === FOUNDER_EXCLUDED;
  const wtsTermPre = evaluateWtsTerm(lower);
  // RT-WEB-05: clamp quarantined addresses to neutral Band 1 alongside FOUNDER_EXCLUDED.
  // CSO-P0-01: sticky_quarantined=true from the human-verified lane enforces the
  // same quarantine / $0 human cap.
  const quarantinedTarget =
    !founderExcluded &&
    (isQuarantinedAddress(lower) || stickyQuarantined || wtsTermPre.quarantined);
  if (quarantinedTarget) {
    purgeStandingCacheSubject(lower);
  }
  const clampBandToB1 = founderExcluded || quarantinedTarget;
  // CSO-P0-03: the wash guard is the authoritative PSTI accumulation input:
  // $10 qualifying floor (sub-$10 earns capped fractional credit only), TRUE
  // 7d UTC calendar epoch bucketing (the legacy Math.max(2, settledBills)
  // time-collapse is gone), 4-epoch directed cycle cancellation and PoH-weighted
  // Renyi-Hill N_eff,2 counterparties, so $0.20 dust and $160 5-wallet wash
  // rings can never promote to B3 ($1,500). A counts-only ledger (no settlement
  // records at all) keeps the legacy bill-count path.
  //
  // HBS_Pass3.12 (Section 3.1 PNCC): when the snapshot carries a settled pair
  // ledger, band inputs come from deriveSharedStandingInputs (PNCC concave
  // pair credit, dwell, guest caps, endorser gate, A1 rehab) taken as the
  // minimum against the wash guard over the same ledger. The badge route
  // calls the exact same function, so both surfaces always agree.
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
      : distinctCounterparties;
  const syntheticStandingUsdc = clampBandToB1
    ? 0
    : usePncc
      ? sharedStanding.standingUsdc
      : hasWashLedger
        ? Math.max(0, Math.round(washGuard.netVolumeUsdc))
        : Math.max(0, Math.round(snapSettledUsdc));

  const actorClass = verified ? "verified_human" : "guest_bistander";
  const derived = deriveHbsProfile({
    actorClass,
    settledBills: clampBandToB1 ? 0 : standingSettledBills,
    cleanEpochs: clampBandToB1 ? 0 : cleanEpochs,
    distinctCounterparties: clampBandToB1 ? 0 : standingCounterparties,
    earnedStandingUsdc: syntheticStandingUsdc,
    victimSelfRescueRefunds: clampBandToB1 ? 0 : refundedSelfRescues,
    endorserGateOpen: usePncc ? sharedStanding.endorserGateOpen : undefined,
  });

  const currentIdx = HBS_BANDS.findIndex((b) => b.id === derived.band.id);
  const nextBand = HBS_BANDS[Math.min(HBS_BANDS.length - 1, currentIdx + 1)];
  const isTopBand = derived.band.id === "B5";
  const nextReqBills = Math.max(1, nextBand.minSettledBills - derived.band.minSettledBills);
  const billDelta = Math.max(0, (clampBandToB1 ? 0 : settledBills) - derived.band.minSettledBills);
  const progressPct = clampBandToB1
    ? 8
    : isTopBand
      ? 100
      : Math.max(8, Math.min(95, Math.round((billDelta / nextReqBills) * 100)));

  const reliabilityTier: StandingPillarTier =
    settledBills >= 10 ? "Exemplary" : settledBills >= 3 ? "Established" : settledBills >= 1 ? "Building" : "Baseline";
  const diversityTier: StandingPillarTier =
    distinctCounterparties >= 5 ? "Exemplary" : distinctCounterparties >= 2 ? "Established" : distinctCounterparties >= 1 ? "Building" : "Baseline";
  const stewardshipTier: StandingPillarTier =
    refundedSelfRescues > 0 || settledBills >= 1 ? "Exemplary" : "Established";
  const identityTier: StandingPillarTier = verified ? "Exemplary" : "Established";
  const contribTier: StandingPillarTier =
    settledBills >= 3 || (rpc.txCount ?? 0) >= 10 ? "Building" : "Baseline";

  const pillars: StandingPillar[] = [
    {
      id: "reliability",
      label: "Settlement Reliability",
      tier: reliabilityTier,
      fillPct: Math.min(100, Math.max(12, settledBills * 18)),
      summary:
        settledBills > 0
          ? `${settledBills} verified circle settlement${settledBills === 1 ? "" : "s"} completed with one-tap claims.`
          : "Starts cleanly at Baseline: your first completed circle begins building trust.",
    },
    {
      id: "diversity",
      label: "Circle Diversity",
      tier: diversityTier,
      fillPct: Math.min(100, Math.max(12, distinctCounterparties * 24)),
      summary:
        distinctCounterparties >= 2
          ? `${distinctCounterparties} distinct counterparties indexed (circular A -> B -> A loops net to zero).`
          : "Settling with real, distinct counterparties builds weight faster than repeating one wallet.",
    },
    {
      id: "stewardship",
      label: "Escrow Integrity & A4 Protection",
      tier: stewardshipTier,
      fillPct: 92,
      summary:
        refundedSelfRescues > 0
          ? `${refundedSelfRescues} 72h self-rescue${refundedSelfRescues === 1 ? "" : "s"} recorded with strictly zero TandaHBS penalty.`
          : "Zero adverse events: 72h automatic refunds carry strictly zero penalty.",
    },
    {
      id: "identity",
      label: "Access & Verification Tier",
      tier: identityTier,
      fillPct: verified ? 95 : 55,
      summary: verified
        ? "Verified Human standing active ($50-$15,000 USDC progression & $TANDA River eligibility)."
        : "Guest splits enjoy equal escrow protection up to $500 USDC with zero judgment.",
    },
    {
      id: "contribution",
      label: "Community & Ecosystem Value",
      tier: contribTier,
      fillPct: Math.min(100, Math.max(15, (rpc.txCount ?? 0) * 3 + settledBills * 10)),
      summary:
        "Earned through real split volume, constructive feedback, code PRs, and bug reports reviewed by FluxNimbusAi.",
    },
  ];

  let requesterTier: StandingQuotaTier = "open_guest";
  if (effectiveRequester) {
    if (effectiveRequester === FOUNDER_EXCLUDED || isQuarantinedAddress(effectiveRequester)) {
      requesterTier = "B1";
    } else if (!sessionMatchesRequester) {
      // Unauthenticated ?requester claims are capped strictly at B1 (40/day) and pinned 1:1 to ipKey.
      requesterTier = selfLookupExempt ? derived.band.id : "B1";
    } else if (selfLookupExempt) {
      requesterTier = derived.band.id;
    } else if (loadedSnap) {
      const reqRows = billsForPayee(loadedSnap, effectiveRequester);
      let reqSettled = 0;
      const reqPeers = new Set<string>();
      for (const r of reqRows) {
        if (r.status === "executed" || r.status === "settled") reqSettled += 1;
        if (r.counterparty && ADDR_RE.test(r.counterparty) && r.counterparty.toLowerCase() !== effectiveRequester) {
          reqPeers.add(r.counterparty.toLowerCase());
        }
      }
      const reqDerived = deriveHbsProfile({
        actorClass: "verified_human",
        settledBills: reqSettled,
        cleanEpochs: reqSettled >= 3 ? Math.min(16, Math.max(2, reqSettled)) : reqSettled,
        distinctCounterparties: reqPeers.size,
        earnedStandingUsdc: 0, // N2b: synthetic inflation removed; real settled USDC aligns V9 / B1 PSTI
        victimSelfRescueRefunds: 0,
      });
      requesterTier = reqDerived.band.id;
    } else {
      requesterTier = "B1";
    }
  }

  const quotaEval = evaluateStandingQuota({
    callerKey,
    targetLower: lower,
    requesterTier,
    selfLookupExempt,
  });
  if (resolvedHandleToken && !quotaEval.blocked) {
    tagLastQuotaHitWithHandle(callerKey, resolvedHandleToken);
  }
  ctx.quota = {
    limit: quotaEval.quota?.dailyLimit,
    remaining: quotaEval.quota?.remaining24h,
  };
  if (quotaEval.blocked) {
    return NextResponse.json(
      {
        error:
          "Daily fair-use lookup allowance reached: connect your wallet or build TandaHBS standing for 40-2,500 daily checks (zero paywalls).",
        code: "hbs_daily_quota_reached",
        quota: quotaEval.quota,
      },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const entityType = founderExcluded
    ? "founder_neutral_wallet"
    : rpc.isContract === true
      ? "smart_contract"
      : worldUsername
        ? "world_named_wallet"
        : "personal_wallet";
  const entityLabel = founderExcluded
    ? "Founder Neutrality Baseline"
    : rpc.isContract === true
      ? "Smart Contract / AA Wallet"
      : worldUsername
        ? "World-Named Personal Wallet"
        : "Standard Wallet";
  const activityMaturity =
    rpc.txCount === null
      ? "World Chain tx count unavailable"
      : rpc.txCount >= 25
        ? `Seasoned World Chain history (${rpc.txCount} txs)`
        : rpc.txCount >= 1
          ? `Active World Chain history (${rpc.txCount} tx${rpc.txCount === 1 ? "" : "s"})`
          : "Fresh World Chain wallet (0 outbound txs)";

  const criticalUpstreamOutage = !rpc.ok || (Boolean(INDEX_URL) && !sourceOk);
  const swrPreHit =
    criticalUpstreamOutage && !quarantinedTarget ? getCachedStandingSubject(lower) : null;

  const twoPartBundleRaw = swrPreHit
    ? swrPreHit.snapshot.twoPartBundle
    : await evaluateMultichainAndTwoPart({
        address: lower,
        verified,
        founderExcluded,
        bandId: derived.band.id,
        settledBills,
        refundedSelfRescues,
        openBills,
        distinctCounterparties,
        billsTotal: settledBills + refundedSelfRescues + openBills,
        earnedStandingUsdc: syntheticStandingUsdc,
        cleanEpochs,
        worldUsername: worldUsername ?? null,
        chain480Fallback:
          rpc.txCount !== null
            ? { txCount: rpc.txCount, isContract: Boolean(rpc.isContract) }
            : null,
      });

  const degradedUpstream: UpstreamDegradationId[] = [];
  if (!rpc.ok) degradedUpstream.push("world_chain_rpc");
  if (Boolean(INDEX_URL) && !sourceOk) degradedUpstream.push("bill_indexer");
  if (reverseLookup.degraded) degradedUpstream.push("world_usernames");
  if (
    twoPartBundleRaw.multichainScan.chainsReachable <
    twoPartBundleRaw.multichainScan.chainsScanned
  ) {
    degradedUpstream.push("multichain_rpc");
  }

  let effWorldUsername = worldUsername;
  let effTxCount = rpc.txCount;
  let effIsContract = rpc.isContract;
  let effVerified = verified;
  let effSettledBills = settledBills;
  let effRefundedSelfRescues = refundedSelfRescues;
  let effOpenBills = openBills;
  let effDistinctCounterparties = distinctCounterparties;
  let effStandingSettledBills = standingSettledBills;
  let effStandingCounterparties = standingCounterparties;
  let effSyntheticStandingUsdc = syntheticStandingUsdc;
  let effCleanEpochs = cleanEpochs;
  let effActorClass: HbsActorClass = actorClass;
  let effDerived = derived;
  let effNextBand = nextBand;
  let effProgressPct = progressPct;
  let effPillars = pillars;
  let effTwoPartBundle = twoPartBundleRaw;
  let effEntityType = entityType;
  let effEntityLabel = entityLabel;
  let effActivityMaturity = activityMaturity;
  let effWorldChainHeadBlock =
    twoPartBundleRaw.multichainScan.networks.find((n) => n.chainId === CHAIN.chainId)
      ?.headBlockNumber ?? null;

  let cacheStatus: NonNullable<FreshnessWatermark["cacheStatus"]> = "fresh";
  let cachedAtIso: string | null = null;
  let cacheAgeSec = 0;
  let degradedResponse = false;

  if (quarantinedTarget) {
    purgeStandingCacheSubject(lower);
    cacheStatus = "quarantined_bypass";
    degradedResponse = false;
  } else if (criticalUpstreamOutage && swrPreHit) {
    const snapEntry = swrPreHit.snapshot;
    effWorldUsername = snapEntry.worldUsername;
    effTxCount = snapEntry.txCount480;
    effIsContract = snapEntry.isContract;
    effVerified = snapEntry.verified;
    effSettledBills = snapEntry.settledBills;
    effRefundedSelfRescues = snapEntry.refundedSelfRescues;
    effOpenBills = snapEntry.openBills;
    effDistinctCounterparties = snapEntry.distinctCounterparties;
    effStandingSettledBills = snapEntry.standingSettledBills;
    effStandingCounterparties = snapEntry.standingCounterparties;
    effSyntheticStandingUsdc = snapEntry.syntheticStandingUsdc;
    effCleanEpochs = snapEntry.cleanEpochs;
    effActorClass = snapEntry.actorClass;
    effDerived = snapEntry.derived;
    effNextBand = snapEntry.nextBand;
    effProgressPct = snapEntry.progressPct;
    effPillars = snapEntry.pillars;
    effTwoPartBundle = snapEntry.twoPartBundle;
    effEntityType = snapEntry.entityType;
    effEntityLabel = snapEntry.entityLabel;
    effActivityMaturity = snapEntry.activityMaturity;
    effWorldChainHeadBlock = snapEntry.worldChainHeadBlock;
    cacheStatus = "stale_while_revalidate";
    cachedAtIso = snapEntry.cachedAtIso;
    cacheAgeSec = swrPreHit.ageSec;
    degradedResponse = true;
  } else if (criticalUpstreamOutage) {
    cacheStatus = "degraded_starter_b1";
    degradedResponse = true;
    const starterScore = Math.max(50, effTwoPartBundle.trustScore.score100);
    if (effTwoPartBundle.trustScore.score100 < starterScore) {
      effTwoPartBundle = {
        ...effTwoPartBundle,
        trustScore: {
          ...effTwoPartBundle.trustScore,
          score100: starterScore,
        },
      };
    }
  }

  const shieldPreForOutcome = shieldPre;
  const shieldPost = recordTargetActivityOutcome({
    ipKey,
    target: lower,
    isZeroActivity: effTwoPartBundle.trustScore.classification === "new",
    preDecision: shieldPreForOutcome,
  });
  if (shieldPost?.blocked && !selfLookupExempt) {
    return NextResponse.json(
      {
        error:
          "Automated model-extraction or grid-sweep pattern throttled by TandaHBS Sovereign Shield.",
        code: "cso_shield_blocked",
      },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }
  const activeShield =
    shieldPost && shieldPost.anomalyScore >= shieldPreForOutcome.anomalyScore
      ? shieldPost
      : shieldPreForOutcome;

  const actorParam = (req.nextUrl.searchParams.get("actor") ?? "").trim().toLowerCase();
  const isUnnamedContractOrAgent =
    (effIsContract === true && !effWorldUsername) || actorParam === "agent";

  const effTopBand = effDerived.band.id === "B5";
  const nextSteps: string[] = [];
  if (founderExcluded) {
    nextSteps.push(
      "Founder wallets stay permanently pinned at neutral Band 1 with zero score advantage.",
    );
  } else {
    if (effTwoPartBundle.cautionIndicators.length > 0) {
      nextSteps.push(
        `Review flagged signal (${effTwoPartBundle.cautionIndicators[0].label}) before raising escrow amounts above starter bounds.`,
      );
    }
    if (effSettledBills < 3 || clampBandToB1) {
      nextSteps.push(
        `Complete ${Math.max(1, 3 - (clampBandToB1 ? 0 : effSettledBills))} more clean bill settlement${3 - (clampBandToB1 ? 0 : effSettledBills) === 1 ? "" : "s"} with real peers to advance toward Band 2 ($250 Human / $100 Guest).`,
      );
    } else if (!effTopBand) {
      nextSteps.push(
        `Continue settling across diverse circles toward ${effNextBand.id} (${effNextBand.label}: $${effNextBand.humanCapUsdc.toLocaleString("en-US")} Human / $${effNextBand.guestCapUsdc.toLocaleString("en-US")} Guest).`,
      );
    } else {
      nextSteps.push("Full Faith standing achieved: maintain clean settlements across healthy epochs.");
    }
    if (isUnnamedContractOrAgent) {
      nextSteps.push(
        "Smart Contract / Account-Abstraction or agent wallet detected: operate within bounded contract / agent caps (or pair an accountable Verified Human sponsor); standalone contract and agent wallets do not use biometric World ID.",
      );
    } else if (!effVerified) {
      nextSteps.push(
        "Verify once with World ID when ready to expand human reach beyond the $500 Guest ceiling and qualify for TANDA River standing.",
      );
    }
    nextSteps.push(
      "Submit product feedback, verified bug reports, or code PRs on the Contributions Portal to compound your TandaHBS standing.",
    );
  }

  // U4.5c item-2 (owner 12-13): a quarantined wallet must never advertise a
  // nonzero cap: band.id stays B1 (B1 is not a risk band) but caps zero with
  // the veto, so every surface reads "Quarantined ($0 Cap)".
  const bandOut = quarantinedTarget
    ? { ...effDerived.band, humanCapUsdc: 0, guestCapUsdc: 0 }
    : effDerived.band;

  const comfortVerdict = founderExcluded
    ? "Founder Neutrality baseline (50 USDC Human / 25 USDC Guest) inside non-custodial escrow ($0.00) with one-tap claims and 72h automatic refund."
    : swrPreHit && degradedResponse
      ? `Cached verified standing (${cacheAgeSec}s old while upstream reconnects): Band ${effDerived.band.id} up to $${effDerived.band.humanCapUsdc.toLocaleString("en-US")} USDC ($${effDerived.band.guestCapUsdc.toLocaleString("en-US")} Guest).`
      : effTwoPartBundle.cautionIndicators.length > 0
        ? `Caution risk signals detected (${effTwoPartBundle.cautionIndicators[0].label}): keep splits bounded inside non-custodial escrow with exact-amount approvals.`
        : effSettledBills >= 3
          ? `Verified history (${effSettledBills} settled across ${effDistinctCounterparties} peers): comfortable up to $${effDerived.band.humanCapUsdc.toLocaleString("en-US")} USDC ($${effDerived.band.guestCapUsdc.toLocaleString("en-US")} Guest, ceiling $${GUEST_BISTANDER_CEILING_USDC}) with one-tap claims & 72h automatic refund.`
          : effSettledBills >= 1
            ? `Building real World Chain receipts: safe for everyday splits up to $${effDerived.band.humanCapUsdc} USDC ($${effDerived.band.guestCapUsdc} Guest) inside non-custodial escrow.`
            : effTwoPartBundle.multichainScan.chainsActive > 0
              ? `6-chain Trust Score ${effTwoPartBundle.trustScore.score100}/100 across ${effTwoPartBundle.multichainScan.chainsActive} EVM networks; World Chain escrow starts calmly at Band 1 (50 USDC Human / 25 USDC Guest).`
              : "New or thin history: starts calmly at Band 1 (50 USDC Human / 25 USDC Guest, $0.00 fee) with zero lock-in.";

  if (!quarantinedTarget && !criticalUpstreamOutage) {
    setCachedStandingSubject(lower, {
      worldUsername: effWorldUsername,
      txCount480: effTxCount,
      isContract: effIsContract,
      verified: effVerified,
      founderExcluded,
      settledBills: effSettledBills,
      refundedSelfRescues: effRefundedSelfRescues,
      openBills: effOpenBills,
      distinctCounterparties: effDistinctCounterparties,
      standingSettledBills: effStandingSettledBills,
      standingCounterparties: effStandingCounterparties,
      syntheticStandingUsdc: effSyntheticStandingUsdc,
      cleanEpochs: effCleanEpochs,
      actorClass: effActorClass,
      derived: effDerived,
      nextBand: effNextBand,
      progressPct: effProgressPct,
      pillars: effPillars,
      twoPartBundle: effTwoPartBundle,
      comfortVerdict,
      entityType: effEntityType,
      entityLabel: effEntityLabel,
      activityMaturity: effActivityMaturity,
      worldChainHeadBlock: effWorldChainHeadBlock,
    });
  }

  const evidencePayloadStr = JSON.stringify({
    schema: "tandahbs-swarm-evidence/v2",
    chainId: CHAIN.chainId,
    address: lower,
    isContract: effIsContract,
    txCount480: effTxCount,
    trustScore100: effTwoPartBundle.trustScore.score100,
    part1Score100: effTwoPartBundle.twoPartScore.part1WalletUsage.score100,
    part2Score100: effTwoPartBundle.twoPartScore.part2TandaBillUsage.score100,
    internalComposite100: effTwoPartBundle.internalRewards.compositeScore100,
    chainsActive: effTwoPartBundle.multichainScan.chainsActive,
    cautionIds: effTwoPartBundle.cautionIndicators.map((c) => c.id),
    settledBills: effSettledBills,
    refundedSelfRescues: effRefundedSelfRescues,
    openBills: effOpenBills,
    distinctCounterparties: effDistinctCounterparties,
    bandId: effDerived.band.id,
  });

  const evidenceSha256 = createHash("sha256").update(evidencePayloadStr).digest("hex");
  const pepper = typeof process !== "undefined" ? process.env?.TANDAHBS_EVIDENCE_PEPPER : "";
  const sovereignIntegritySeal = pepper
    ? createHmac("sha256", pepper).update(evidencePayloadStr).digest("hex").slice(0, 32)
    : evidenceSha256.slice(0, 32);

  const queryToken = effWorldUsername ? `@${effWorldUsername}` : lower;
  const trustBureauUrl = `https://tandabill.world/trust/?q=${encodeURIComponent(queryToken)}`;

  const freshnessWatermark = buildFreshnessWatermark({
    worldChainHeadBlock: effWorldChainHeadBlock,
    degradedUpstream,
    cacheStatus,
    cachedAtIso,
    ageSec: cacheAgeSec,
    staleWhileRevalidateSec: STANDING_STALE_MAX_TTL_SEC,
  });

  const rawCi90Half =
    founderExcluded
      ? 0
      : typeof effTwoPartBundle.trustScore.ci90Halfwidth === "number" &&
          Number.isFinite(effTwoPartBundle.trustScore.ci90Halfwidth)
        ? effTwoPartBundle.trustScore.ci90Halfwidth
        : 4.3;
  const rawVerifiedFloorStr = quarantinedTarget
    ? "0.0"
    : founderExcluded
      ? "50.0"
      : Math.max(0, effTwoPartBundle.trustScore.score100 - rawCi90Half).toFixed(1);
  const rawVerifiedFloor = Number(rawVerifiedFloorStr);

  const rawPayload = {
    schema: "tanda-hbs-standing/v1",
    address: lower,
    worldUsername: effWorldUsername ?? null,
    worldHandle: effWorldUsername ? `@${effWorldUsername}` : null,
    chainId: CHAIN.chainId,
    txCount480: effTxCount,
    isContract: effIsContract,
    verified: effVerified,
    founderExcluded,
    quarantined: quarantinedTarget,
    degraded: !sourceOk && !rpc.ok || degradedResponse,
    verifiedFloor: rawVerifiedFloor,
    freshnessWatermark,
    metrics: {
      settledBills: effSettledBills,
      refundedSelfRescues: effRefundedSelfRescues,
      openBills: effOpenBills,
      distinctCounterparties: effDistinctCounterparties,
    },
    band: {
      id: effDerived.band.id as HbsBandId,
      label: effDerived.band.label,
      display_tier: quarantinedTarget ? "quarantined" : founderExcluded ? "founderExcluded" : "public_info",
      humanCapUsdc: bandOut.humanCapUsdc,
      guestCapUsdc: bandOut.guestCapUsdc,
      hbaCapUsdc: bandOut.hbaCapUsdc,
      effectiveCapUsdc: quarantinedTarget ? 0 : effDerived.effectiveCapUsdc,
      standaloneCapUsdc: STANDALONE_BOT_CEILING_USDC,
      nextBandId: effNextBand.id as HbsBandId,
      nextBandLabel: effNextBand.label,
      progressPct: effProgressPct,
    },
    trustScore: {
      ...effTwoPartBundle.trustScore,
      verifiedFloor: rawVerifiedFloor,
    },
    twoPartScore: effTwoPartBundle.twoPartScore,
    internalRewards: effTwoPartBundle.internalRewards,
    multichainScan: effTwoPartBundle.multichainScan,
    historicInsights: effTwoPartBundle.historicInsights,
    fairnessAudit: {
      ...effTwoPartBundle.fairnessAudit,
      verifiedFloor: rawVerifiedFloor,
    },
    trustAttestation: effTwoPartBundle.trustAttestation,
    cautionIndicators: effTwoPartBundle.cautionIndicators,
    fairEscrowGuideline: {
      verifiedHumanCapUsdc: bandOut.humanCapUsdc,
      guestBistanderCapUsdc: bandOut.guestCapUsdc,
      sponsoredAgentCapUsdc: effDerived.band.hbaCapUsdc,
      standaloneBotCeilingUsdc: STANDALONE_BOT_CEILING_USDC,
      firstSplitSuggestionUsdc: clampBandToB1
        ? 10
        : effSettledBills >= 3
          ? 100
          : effSettledBills >= 1
            ? 25
            : 10,
      verdict: comfortVerdict,
    },
    backgroundCheck: {
      entityType: effEntityType,
      entityLabel: effEntityLabel,
      isContract: effIsContract,
      activityMaturity: effActivityMaturity,
      washCycleNetted: true,
      adverseFlags: effTwoPartBundle.cautionIndicators.map((c) => c.label),
    },
    swarmEvaluation: {
      adjudicator: "FluxNimbusAi 6-Node Unbiased AI Swarm",
      paywall: false,
      evidenceSha256,
      sovereignIntegritySeal,
    },
    trustBureauUrl,
    quota: quotaEval.quota,
    riverUtility: buildRiverUtilityPassport({
      walletAddress: lower,
      actorClass: effActorClass,
      verified: effVerified,
      settledBills: clampBandToB1 ? 0 : effStandingSettledBills,
      cleanEpochs: clampBandToB1 ? 0 : effCleanEpochs,
      distinctCounterparties: clampBandToB1 ? 0 : effStandingCounterparties,
      earnedStandingUsdc: effSyntheticStandingUsdc,
      victimSelfRescueRefunds: clampBandToB1 ? 0 : effRefundedSelfRescues,
      isFounder: founderExcluded,
    }),
    pillars: effPillars,
    nextSteps,
    governanceNote:
      "Internal scoring weights are 100% AI-adjudicated and proprietary under FluxNimbusAi stewardship to prevent gaming and unwarranted disputes. Surgical Kaizen updates honor earned band standing with zero bait-and-switch.",
    // U6-D: server-private U6 PR-B reason code + Canary 0 $TANDA on the wire (0 raw math).
    trustEngine: {
      reason: computeReasonCode({
        score100: effTwoPartBundle.trustScore.score100,
        lcb90: LCB90_Q,
        velocity: [],
        standingStale: degradedResponse,
      }).reason,
      canaryZeroTanda: isCanaryHba(lower),
    },
    // U6-e: server-private TandaHBS v2 engine: wire emits ONLY calibrated score,
    // +/- uncertainty, USD-equivalent cap + 3 plain-English bullets (0 formulas).
    trustEngineV2: evaluateTandahbsV2(lower, {
      maxUintApprovalCount: 0,
      permit2ShortTtlRatio: 0,
      sanctionsHit: isQuarantinedAddress(lower),
      exploitHit: false,
      taintHops: [],
      firstFunderConcentration: 0,
      // HBS_Pass3.12: qualitative PNCC pair credits feed the diversity input
      // when a pair ledger exists; legacy counterparty count otherwise.
      peerDiversitySamples:
        usePncc && sharedStanding.pairCredits.length > 0 && !clampBandToB1
          ? sharedStanding.pairCredits
          : [effDistinctCounterparties],
      washRingNetFlowUsdc: 0,
      selfRescueWithin72h: false,
      score100: effTwoPartBundle.trustScore.score100,
      velocity7d: 0,
      velocity180d: 0,
    }).wire,
  };

  const maskedPayload = selfLookupExempt
    ? rawPayload
    : applyStandingGradientMasking(rawPayload, activeShield);

  const finalCi90Half =
    founderExcluded
      ? 0
      : typeof maskedPayload.trustScore.ci90Halfwidth === "number" &&
          Number.isFinite(maskedPayload.trustScore.ci90Halfwidth)
        ? maskedPayload.trustScore.ci90Halfwidth
        : 4.3;
  const finalVerifiedFloorStr = quarantinedTarget
    ? "0.0"
    : founderExcluded
      ? "50.0"
      : Math.max(0, maskedPayload.trustScore.score100 - finalCi90Half).toFixed(1);
  const finalVerifiedFloor = Number(finalVerifiedFloorStr);

  // Align attestation score100 with any gradient-masked wire score so fine-grained
  // unmasked scores never leak through trustAttestation, then sign EIP-712 v1-HARD on server.
  const attestationToSign =
    maskedPayload.trustScore.score100 !== maskedPayload.trustAttestation.typedData.message.score100
      ? {
          ...maskedPayload.trustAttestation,
          typedData: {
            ...maskedPayload.trustAttestation.typedData,
            message: {
              ...maskedPayload.trustAttestation.typedData.message,
              score100: maskedPayload.trustScore.score100,
            },
          },
        }
      : maskedPayload.trustAttestation;

  let signedTrustAttestation: Awaited<ReturnType<typeof signTrustAttestationServer>> | null = null;
  let attestationDegraded = false;
  try {
    signedTrustAttestation = await signTrustAttestationServer(attestationToSign, {
      worldChainHeadBlock: effWorldChainHeadBlock,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (process.env.VERCEL_ENV === "production" || !msg.includes("ERR_MISSING_PRODUCTION_ATTESTER_KEY")) {
      throw err;
    }
    attestationDegraded = true;
  }

  const finalBandId = clampBandToB1 ? "B1" : effDerived.band.id;
  const finalRole = founderExcluded ? FOUNDER_ROLE : "none";
  const v54FBp = Math.max(0, Math.min(10000, Math.round(maskedPayload.trustScore.score100 * 100)));
  const v54NEff = Math.max(1, Number(maskedPayload.multichainScan?.hillEffectiveChains ?? 1));
  const v54Surplus = Math.max(0, v54FBp - 6000) / 4000;
  const wArtMaxRatio = Number(((Math.pow(v54Surplus, 1.6) + 0.15) * (v54NEff / (v54NEff + 8))).toFixed(6));
  const hbsV54Parity = {
    hbsEngineVersion: "5.4.0",
    etaT: quarantinedTarget ? 0 : 1.0,
    dEtaDBand: 0,
    dPotDBalance: 0,
    epostUsdcCreditExtrapolation: 0,
    wArtMaxRatio,
    stream4EpochThresholdRatio: 0.25,
  };
  const finalPayload = {
    ...maskedPayload,
    role: founderExcluded ? FOUNDER_ROLE : null,
    floorDigest: floorDigest(lower, finalVerifiedFloorStr, finalBandId, finalRole),
    verifiedFloor: finalVerifiedFloor,
    hbsV54Parity,
    trustScore: {
      ...maskedPayload.trustScore,
      verifiedFloor: finalVerifiedFloor,
    },
    fairnessAudit: {
      ...maskedPayload.fairnessAudit,
      verifiedFloor: finalVerifiedFloor,
    },
    trustAttestation: signedTrustAttestation,
    ...(attestationDegraded ? { degraded: true } : {}),
  };

  return NextResponse.json(finalPayload, {
    headers: {
      ...NO_STORE_HEADERS,
      "Access-Control-Allow-Origin": "*",
      "X-TandaHBS-Verified-Floor": finalVerifiedFloorStr,
      "X-TandaHBS-Band": finalBandId,
      "X-TandaHBS-Role": finalRole,
      "X-TandaHBS-Degraded": String(Boolean((!sourceOk && !rpc.ok) || degradedResponse || attestationDegraded)),
      "X-TandaHBS-Quarantined": String(Boolean(quarantinedTarget)),
      "X-TandaHBS-Floor-Basis": quarantinedTarget
        ? "quarantined"
        : founderExcluded
          ? "founder_neutral"
          : degradedResponse || attestationDegraded
            ? "degraded"
            : "verified",
    },
  });
}

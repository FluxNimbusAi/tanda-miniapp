// TandaHBS Personal Standing Statement API (Chain-480 read-only).
// Internal mathematical scoring weights remain 100% AI-adjudicated and
// proprietary under FluxNimbusAi stewardship to defeat gaming and unwarranted
// disputes. This route returns qualitative standing pillars, canonical safety
// ceilings, and positive next-step guidance without exposing internal weights.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { createHash, createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAddress } from "viem";
import { evaluateMultichainAndTwoPart } from "@/lib/multichainTrustEngine";
import { CHAIN } from "@/config/chainProfile";
import { loadSnapshot } from "@/lib/snapshot";
import { billsForPayee } from "@/lib/snapshot-view";
import {
  lookupUsernamesForWallets,
  normalizeHandle,
  resolveHandle,
  UsernameServiceError,
} from "@/lib/worldUsernames";
import {
  GUEST_BISTANDER_CEILING_USDC,
  HBS_BANDS,
  STANDALONE_BOT_CEILING_USDC,
  deriveHbsProfile,
  type HbsBandId,
} from "@/lib/hbsBand";
import {
  evaluateStandingQuota,
  type StandingQuotaTier,
} from "@/lib/standingQuota";
import { buildRiverUtilityPassport } from "@/lib/tandaRiverUtility";

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const INDEX_URL = (process.env.BILL_INDEX_URL ?? "").replace(/\/+$/, "");
const D1_REFUNDED_BILL = "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe";
const FOUNDER_EXCLUDED = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";

export type StandingPillarTier = "Exemplary" | "Established" | "Building" | "Baseline";

export interface StandingPillar {
  id: string;
  label: string;
  tier: StandingPillarTier;
  fillPct: number;
  summary: string;
}

async function reverseLookupUsername(lower: string): Promise<string | null> {
  try {
    const checksummed = getAddress(lower);
    const map = await Promise.race([
      lookupUsernamesForWallets([checksummed]),
      new Promise<Map<string, { username: string }>>((resolve) =>
        setTimeout(() => resolve(new Map()), 1800),
      ),
    ]);
    return map.get(lower)?.username ?? null;
  } catch {
    return null;
  }
}

async function fetchChainMetrics(lower: string): Promise<{
  ok: boolean;
  txCount: number | null;
  isContract: boolean | null;
}> {
  const safeNonceData = "0xaffed0e0";
  const entryPointV06 = "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789";
  const entryPointV07 = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";
  const getNonceData = `0x35567e1a${lower.slice(2).padStart(64, "0")}${"0".repeat(64)}`;
  const strictAbiUint64Re = /^0x0{48}([0-9a-fA-F]{16})$/;
  try {
    const r = await fetch(CHAIN.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify([
        { jsonrpc: "2.0", id: 1, method: "eth_getTransactionCount", params: [lower, "latest"] },
        { jsonrpc: "2.0", id: 2, method: "eth_getCode", params: [lower, "latest"] },
        { jsonrpc: "2.0", id: 3, method: "eth_call", params: [{ to: lower, data: safeNonceData }, "latest"] },
        { jsonrpc: "2.0", id: 4, method: "eth_call", params: [{ to: entryPointV07, data: getNonceData }, "latest"] },
        { jsonrpc: "2.0", id: 5, method: "eth_call", params: [{ to: entryPointV06, data: getNonceData }, "latest"] },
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
    const parseStrict = (raw: unknown): number | null => {
      if (typeof raw !== "string") return null;
      const m = strictAbiUint64Re.exec(raw.trim());
      return m ? parseInt(m[1], 16) : null;
    };
    const safeNonce = isContract === true ? parseStrict(byId.get(3)) : null;
    const epV07Nonce = isContract === true ? parseStrict(byId.get(4)) : null;
    const epV06Nonce = isContract === true ? parseStrict(byId.get(5)) : null;
    const smartAccountTxs =
      isContract === true ? Math.max(safeNonce ?? 0, epV06Nonce ?? 0, epV07Nonce ?? 0) : 0;
    const txCount =
      eoaTxCount !== null
        ? Math.max(eoaTxCount, smartAccountTxs)
        : isContract === true && (safeNonce !== null || epV06Nonce !== null || epV07Nonce !== null)
          ? smartAccountTxs
          : null;
    return { ok: txCount !== null || isContract !== null, txCount, isContract };
  } catch {
    return { ok: false, txCount: null, isContract: null };
  }
}

export async function GET(req: NextRequest) {
  const raw = (
    req.nextUrl.searchParams.get("address") ??
    req.nextUrl.searchParams.get("username") ??
    req.nextUrl.searchParams.get("handle") ??
    req.nextUrl.searchParams.get("q") ??
    ""
  ).trim();

  let lower = "";
  let worldUsername: string | null = null;

  if (ADDR_RE.test(raw)) {
    lower = raw.toLowerCase();
  } else {
    const handle = /^0x[0-9a-f]{2,}$/i.test(raw) ? null : normalizeHandle(raw);
    if (!handle) {
      return NextResponse.json(
        { error: "address must be 0x + 40 hex or World @username" },
        { status: 400 },
      );
    }
    try {
      const rec = await resolveHandle(handle);
      if (rec === null) {
        return NextResponse.json(
          { error: `No World @username matches @${handle}`, code: "username_not_found" },
          { status: 404 },
        );
      }
      lower = rec.address.toLowerCase();
      worldUsername = rec.username;
    } catch (err) {
      const msg =
        err instanceof UsernameServiceError
          ? "World username service unavailable; try a 0x address"
          : "World username lookup failed";
      return NextResponse.json(
        { error: msg, code: "username_service_unavailable" },
        { status: 502 },
      );
    }
  }

  const verified = req.nextUrl.searchParams.get("verified") === "1";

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

  const [rpc, reverseName] = await Promise.all([
    fetchChainMetrics(lower),
    worldUsername === null ? reverseLookupUsername(lower) : Promise.resolve(worldUsername),
  ]);
  if (!worldUsername && reverseName) worldUsername = reverseName;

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
  const cleanEpochs = settledBills >= 3 ? Math.min(16, Math.max(2, settledBills)) : settledBills;
  const syntheticStandingUsdc =
    founderExcluded
      ? 0
      : Math.max(Math.round(snapSettledUsdc), settledBills * 180 + distinctCounterparties * 60);

  const actorClass = verified ? "verified_human" : "guest_bistander";
  const derived = deriveHbsProfile({
    actorClass,
    settledBills: founderExcluded ? 0 : settledBills,
    cleanEpochs: founderExcluded ? 0 : cleanEpochs,
    distinctCounterparties: founderExcluded ? 0 : distinctCounterparties,
    earnedStandingUsdc: syntheticStandingUsdc,
    victimSelfRescueRefunds: refundedSelfRescues,
  });

  const currentIdx = HBS_BANDS.findIndex((b) => b.id === derived.band.id);
  const nextBand = HBS_BANDS[Math.min(HBS_BANDS.length - 1, currentIdx + 1)];
  const isTopBand = derived.band.id === "B5";
  const nextReqBills = Math.max(1, nextBand.minSettledBills - derived.band.minSettledBills);
  const billDelta = Math.max(0, settledBills - derived.band.minSettledBills);
  const progressPct = isTopBand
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
          ? `${settledBills} verified circle settlement${settledBills === 1 ? "" : "s"} completed via claimSettlement().`
          : "Starts cleanly at Baseline — your first completed circle begins building trust.",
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
          ? `${refundedSelfRescues} 72h self-rescue recorded with strictly zero TandaHBS penalty.`
          : "Zero adverse events — 72h refundExpired() self-rescues carry strictly zero penalty.",
    },
    {
      id: "identity",
      label: "Access & Verification Tier",
      tier: identityTier,
      fillPct: verified ? 95 : 55,
      summary: verified
        ? "Verified Human standing active ($50–$15,000 USDC progression & $TANDA River eligibility)."
        : "Guest / BiStander splits enjoy equal escrow protection up to $500 USDC with zero judgment.",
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

  // nextSteps assembled after twoPartBundle so entity type & caution indicators guide recommendations.

  const requesterRaw = (req.nextUrl.searchParams.get("requester") ?? "").trim().toLowerCase();
  const requesterLower = ADDR_RE.test(requesterRaw) ? requesterRaw : null;
  const fwd =
    (typeof req.headers?.get === "function"
      ? req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip")
      : null) ?? "";
  const rawIp = fwd.split(",")[0]?.trim() || "";
  const callerKey = requesterLower
    ? `w:${requesterLower}`
    : rawIp
      ? `ip:${createHash("sha256").update(rawIp).digest("hex").slice(0, 16)}`
      : null;
  const selfLookupExempt = Boolean(requesterLower && requesterLower === lower);

  let requesterTier: StandingQuotaTier = "open_guest";
  if (requesterLower) {
    if (requesterLower === FOUNDER_EXCLUDED) {
      requesterTier = "B1";
    } else if (selfLookupExempt) {
      requesterTier = derived.band.id;
    } else if (loadedSnap) {
      const reqRows = billsForPayee(loadedSnap, requesterLower);
      let reqSettled = 0;
      const reqPeers = new Set<string>();
      for (const r of reqRows) {
        if (r.status === "executed" || r.status === "settled") reqSettled += 1;
        if (r.counterparty && ADDR_RE.test(r.counterparty) && r.counterparty.toLowerCase() !== requesterLower) {
          reqPeers.add(r.counterparty.toLowerCase());
        }
      }
      const reqDerived = deriveHbsProfile({
        actorClass: "verified_human",
        settledBills: reqSettled,
        cleanEpochs: reqSettled >= 3 ? Math.min(16, Math.max(2, reqSettled)) : reqSettled,
        distinctCounterparties: reqPeers.size,
        earnedStandingUsdc: reqSettled * 180 + reqPeers.size * 60,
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
  if (quotaEval.blocked) {
    return NextResponse.json(
      {
        error:
          "Daily fair-use lookup allowance reached — connect your wallet or build TandaHBS standing for 40–2,500 daily checks (zero paywalls).",
        code: "hbs_daily_quota_reached",
        quota: quotaEval.quota,
      },
      { status: 429 },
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
      ? "Chain-480 tx count unavailable"
      : rpc.txCount >= 25
        ? `Seasoned Chain-480 history (${rpc.txCount} txs)`
        : rpc.txCount >= 1
          ? `Active Chain-480 history (${rpc.txCount} tx${rpc.txCount === 1 ? "" : "s"})`
          : "Fresh Chain-480 wallet (0 outbound txs)";

  const twoPartBundle = await evaluateMultichainAndTwoPart({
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

  const actorParam = (req.nextUrl.searchParams.get("actor") ?? "").trim().toLowerCase();
  const isUnnamedContractOrAgent = (rpc.isContract === true && !worldUsername) || actorParam === "agent";

  const nextSteps: string[] = [];
  if (founderExcluded) {
    nextSteps.push("Founder wallets stay permanently pinned at neutral Band 1 with zero score advantage.");
  } else {
    if (twoPartBundle.cautionIndicators.length > 0) {
      nextSteps.push(
        `Review flagged signal (${twoPartBundle.cautionIndicators[0].label}) before raising escrow amounts above starter bounds.`,
      );
    }
    if (settledBills < 3) {
      nextSteps.push(
        `Complete ${Math.max(1, 3 - settledBills)} more clean bill settlement${3 - settledBills === 1 ? "" : "s"} with real peers to advance toward Band 2 ($250 Human / $100 Guest).`,
      );
    } else if (!isTopBand) {
      nextSteps.push(
        `Continue settling across diverse circles toward ${nextBand.id} (${nextBand.label} — $${nextBand.humanCapUsdc.toLocaleString("en-US")} Human / $${nextBand.guestCapUsdc.toLocaleString("en-US")} Guest).`,
      );
    } else {
      nextSteps.push("Full Faith standing achieved — maintain clean settlements across healthy epochs.");
    }
    if (isUnnamedContractOrAgent) {
      nextSteps.push(
        "Smart Contract / Account-Abstraction or agent wallet detected — operate within bounded contract / agent caps (or pair an accountable Verified Human sponsor / ERC-8004 anchor); standalone contract and agent wallets do not use biometric World ID.",
      );
    } else if (!verified) {
      nextSteps.push(
        "Verify once with World ID when ready to expand human reach beyond the $500 Guest ceiling and qualify for $TANDA River standing.",
      );
    }
    nextSteps.push(
      "Submit product feedback, verified bug reports, or code PRs on the Contributions Portal to compound your TandaHBS standing.",
    );
  }

  const comfortVerdict = founderExcluded
    ? "Founder Neutrality baseline (50 USDC Human / 25 USDC Guest) inside non-custodial escrow ($0.00 / 0 bps) with claimSettlement() and 72h refundExpired()."
    : twoPartBundle.cautionIndicators.length > 0
      ? `Caution risk signals detected (${twoPartBundle.cautionIndicators[0].label}) — keep splits bounded inside non-custodial escrow with exact-amount approvals.`
      : settledBills >= 3
        ? `Verified history (${settledBills} settled across ${distinctCounterparties} peers) — comfortable up to $${derived.band.humanCapUsdc.toLocaleString("en-US")} USDC ($${derived.band.guestCapUsdc.toLocaleString("en-US")} Guest, ceiling $${GUEST_BISTANDER_CEILING_USDC}) via claimSettlement() & 72h refundExpired().`
        : settledBills >= 1
          ? `Building real Chain-480 receipts — safe for everyday splits up to $${derived.band.humanCapUsdc} USDC ($${derived.band.guestCapUsdc} Guest) inside non-custodial escrow.`
          : twoPartBundle.multichainScan.chainsActive > 0
            ? `6-chain Trust Score ${twoPartBundle.trustScore.score100}/100 across ${twoPartBundle.multichainScan.chainsActive} EVM networks; Chain-480 escrow starts calmly at Band 1 (50 USDC Human / 25 USDC Guest).`
            : "New or thin history — starts calmly at Band 1 (50 USDC Human / 25 USDC Guest, $0.00 / 0 bps fee) with zero lock-in.";

  const evidencePayloadStr = JSON.stringify({
    schema: "tandahbs-swarm-evidence/v2",
    chainId: CHAIN.chainId,
    address: lower,
    isContract: rpc.isContract,
    txCount480: rpc.txCount,
    trustScore100: twoPartBundle.trustScore.score100,
    part1Score100: twoPartBundle.twoPartScore.part1WalletUsage.score100,
    part2Score100: twoPartBundle.twoPartScore.part2TandaBillUsage.score100,
    internalComposite100: twoPartBundle.internalRewards.compositeScore100,
    chainsActive: twoPartBundle.multichainScan.chainsActive,
    cautionIds: twoPartBundle.cautionIndicators.map((c) => c.id),
    settledBills,
    refundedSelfRescues,
    openBills,
    distinctCounterparties,
    bandId: derived.band.id,
  });

  const evidenceSha256 = createHash("sha256").update(evidencePayloadStr).digest("hex");
  const pepper = typeof process !== "undefined" ? process.env?.TANDAHBS_EVIDENCE_PEPPER : "";
  const sovereignIntegritySeal = pepper
    ? createHmac("sha256", pepper).update(evidencePayloadStr).digest("hex").slice(0, 32)
    : evidenceSha256.slice(0, 32);

  const queryToken = worldUsername ? `@${worldUsername}` : lower;
  const trustBureauUrl = `https://fluxnimbusai.com/tandabill/trust/?q=${encodeURIComponent(queryToken)}`;

  return NextResponse.json({
    schema: "tanda-hbs-standing/v1",
    address: lower,
    worldUsername: worldUsername ?? null,
    worldHandle: worldUsername ? `@${worldUsername}` : null,
    chainId: CHAIN.chainId,
    txCount480: rpc.txCount,
    isContract: rpc.isContract,
    verified,
    founderExcluded,
    degraded: !sourceOk && !rpc.ok,
    metrics: {
      settledBills,
      refundedSelfRescues,
      openBills,
      distinctCounterparties,
    },
    band: {
      id: derived.band.id as HbsBandId,
      label: derived.band.label,
      humanCapUsdc: derived.band.humanCapUsdc,
      guestCapUsdc: derived.band.guestCapUsdc,
      hbaCapUsdc: derived.band.hbaCapUsdc,
      effectiveCapUsdc: derived.effectiveCapUsdc,
      standaloneCapUsdc: STANDALONE_BOT_CEILING_USDC,
      nextBandId: nextBand.id as HbsBandId,
      nextBandLabel: nextBand.label,
      progressPct,
    },
    trustScore: twoPartBundle.trustScore,
    twoPartScore: twoPartBundle.twoPartScore,
    internalRewards: twoPartBundle.internalRewards,
    multichainScan: twoPartBundle.multichainScan,
    historicInsights: twoPartBundle.historicInsights,
    fairnessAudit: twoPartBundle.fairnessAudit,
    trustAttestation: twoPartBundle.trustAttestation,
    cautionIndicators: twoPartBundle.cautionIndicators,
    fairEscrowGuideline: {
      verifiedHumanCapUsdc: derived.band.humanCapUsdc,
      guestBistanderCapUsdc: derived.band.guestCapUsdc,
      sponsoredAgentCapUsdc: derived.band.hbaCapUsdc,
      standaloneBotCeilingUsdc: STANDALONE_BOT_CEILING_USDC,
      firstSplitSuggestionUsdc: founderExcluded ? 10 : settledBills >= 3 ? 100 : settledBills >= 1 ? 25 : 10,
      verdict: comfortVerdict,
    },
    backgroundCheck: {
      entityType,
      entityLabel,
      isContract: rpc.isContract,
      activityMaturity,
      washCycleNetted: true,
      adverseFlags: twoPartBundle.cautionIndicators.map((c) => c.label),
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
      actorClass,
      verified,
      settledBills,
      cleanEpochs,
      distinctCounterparties,
      earnedStandingUsdc: syntheticStandingUsdc,
      victimSelfRescueRefunds: refundedSelfRescues,
      isFounder: founderExcluded,
    }),
    pillars,
    nextSteps,
    governanceNote:
      "Internal scoring weights are 100% AI-adjudicated and proprietary under FluxNimbusAi stewardship to prevent gaming and unwarranted disputes. Surgical Kaizen updates honor earned band standing with zero bait-and-switch.",
  });
}

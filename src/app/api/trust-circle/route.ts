// TandaHBS Multi-Seat Circle Readiness & EIP-712 Receipt Verification Route (read-only).
// Aggregates per-seat standing via GET /api/hbs-standing without mutating state
// or exposing proprietary scoring weights.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { GET as getHbsStanding } from "../hbs-standing/route";
import {
  evaluateCircleStandingRoster,
  formatMicroUsdc,
  parseUsdcToMicroBigInt,
  verifyTrustAttestationClient,
  type CircleSeatStandingInput,
} from "@/lib/trustCircleEvaluator";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function parseWalletsInput(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item ?? "").trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    return raw
      .split(/[\s,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function parseSeatSharesInput(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error("seatSharesUsdc must be an array of positive numbers.");
  }
  return raw.map((value) => {
    if (typeof value !== "number" && typeof value !== "string") {
      throw new Error("Every entry in seatSharesUsdc must be a positive finite number.");
    }
    const micro = parseUsdcToMicroBigInt(value);
    return formatMicroUsdc(micro, 2);
  });
}

type StandingRouteJson = {
  error?: string;
  code?: string;
  address?: string;
  worldHandle?: string | null;
  band?: {
    id?: string;
    label?: string;
    humanCapUsdc?: number;
    guestCapUsdc?: number;
  };
  trustScore?: {
    score100?: number;
    assurance01?: number;
    ci90Halfwidth?: number;
    classification?: string;
    classificationLabel?: string;
  };
  historicInsights?: {
    archetypeId?: string;
    archetypeLabel?: string;
    washCycleSuspected?: boolean;
  };
  backgroundCheck?: {
    washCycleNetted?: boolean;
  };
  trustAttestation?: {
    digestSha256?: string | null;
  };
  cautionIndicators?: Array<{
    id: string;
    severity: string;
    label: string;
  }>;
};

async function evaluateCirclePayload(
  req: NextRequest,
  params: {
    action?: string;
    attestationPayload?: unknown;
    walletsRaw?: unknown;
    billTotalRaw?: unknown;
    seatSharesRaw?: unknown;
  },
): Promise<NextResponse> {
  if (params.action === "verify_attestation" || params.attestationPayload !== undefined) {
    const verification = verifyTrustAttestationClient(params.attestationPayload);
    return NextResponse.json(verification, { headers: NO_STORE_HEADERS });
  }

  const wallets = parseWalletsInput(params.walletsRaw);
  if (wallets.length < 2 || wallets.length > 8) {
    return NextResponse.json(
      { error: "Provide between 2 and 8 participant wallets or World @usernames." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  let normalizedBillTotal = "100.00";
  try {
    const billCandidate =
      params.billTotalRaw === undefined || params.billTotalRaw === null || params.billTotalRaw === ""
        ? "100.00"
        : typeof params.billTotalRaw === "number" || typeof params.billTotalRaw === "string"
          ? params.billTotalRaw
          : NaN;
    normalizedBillTotal = formatMicroUsdc(parseUsdcToMicroBigInt(billCandidate), 2);
  } catch {
    return NextResponse.json(
      { error: "billTotalUsdc must be a positive finite amount up to 1,000,000 USDC." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  let seatSharesUsdc: string[] | undefined;
  try {
    seatSharesUsdc = parseSeatSharesInput(params.seatSharesRaw);
    if (seatSharesUsdc && seatSharesUsdc.length !== wallets.length) {
      return NextResponse.json(
        { error: "seatSharesUsdc length must match the number of participant seats." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid seatSharesUsdc parameter." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const baseUrl =
    req.url && req.url.startsWith("http")
      ? req.url
      : req.nextUrl?.href && req.nextUrl.href.startsWith("http")
        ? req.nextUrl.href
        : "https://tanda-miniapp.internal";

  const seatResponses = await Promise.all(
    wallets.map(async (wallet) => {
      const subUrl = new URL(`/api/hbs-standing?q=${encodeURIComponent(wallet)}`, baseUrl);
      const subReq = new NextRequest(subUrl, { headers: req.headers });
      const res = await getHbsStanding(subReq);
      const payload = (await res.json().catch(() => ({}))) as StandingRouteJson;
      return { wallet, ok: res.ok, status: res.status, payload };
    }),
  );

  const failedSeat = seatResponses.find((seat) => seat.ok === false);
  if (failedSeat) {
    const propagatedStatus =
      failedSeat.status === 400 ||
      failedSeat.status === 404 ||
      failedSeat.status === 429 ||
      failedSeat.status === 502
        ? failedSeat.status
        : 502;
    return NextResponse.json(
      {
        error: failedSeat.payload.error ?? `Unable to evaluate seat ${failedSeat.wallet}`,
        code: failedSeat.payload.code ?? "seat_lookup_failed",
        seatQuery: failedSeat.wallet,
      },
      { status: propagatedStatus, headers: NO_STORE_HEADERS },
    );
  }

  const seatInputs: CircleSeatStandingInput[] = seatResponses.map(({ wallet, payload }) => {
    const cautions = Array.isArray(payload.cautionIndicators)
      ? payload.cautionIndicators.map((c) => ({
          id: String(c.id ?? ""),
          severity: String(c.severity ?? "advisory"),
          label: String(c.label ?? ""),
        }))
      : [];
    const washCycleSuspected =
      Boolean(payload.historicInsights?.washCycleSuspected) ||
      cautions.some((c) => c.id === "single_peer_loop_pattern") ||
      payload.historicInsights?.archetypeId === "single_peer_loop";

    return {
      address: String(payload.address ?? wallet).trim().toLowerCase(),
      worldHandle: payload.worldHandle ?? null,
      score100: Number(payload.trustScore?.score100 ?? 50),
      assurance01: Number(payload.trustScore?.assurance01 ?? 0.05),
      ci90Halfwidth: Number(payload.trustScore?.ci90Halfwidth ?? 24.5),
      classification: String(payload.trustScore?.classification ?? "new"),
      classificationLabel: payload.trustScore?.classificationLabel,
      bandId: String(payload.band?.id ?? "B1"),
      bandLabel: payload.band?.label,
      humanCapUsdc: Number(payload.band?.humanCapUsdc ?? 50),
      guestCapUsdc: Number(payload.band?.guestCapUsdc ?? 25),
      archetypeId: payload.historicInsights?.archetypeId,
      archetypeLabel: payload.historicInsights?.archetypeLabel,
      washCycleSuspected,
      cautions,
      attestationDigestSha256: payload.trustAttestation?.digestSha256 ?? null,
      // Wave U4.5b item 1: carry the standing engine's V_risk veto into the
      // circle roster so the evaluator enforces score 0 / $0 cap.
      vetoZero:
        Number(payload.trustScore?.score100 ?? 50) <= 0 ||
        String(payload.trustScore?.classification ?? "").toLowerCase() === "quarantined",
    };
  });

  const evaluation = evaluateCircleStandingRoster(seatInputs, normalizedBillTotal, { seatSharesUsdc });
  return NextResponse.json(evaluation, { headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const raw = (await req.json()) as unknown;
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json(
        { error: "Request body must be a JSON object." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Malformed JSON request body." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const action = typeof body.action === "string" ? body.action.trim() : undefined;
  const hasAttestationEnvelope =
    body.attestation !== undefined ||
    body.typedData !== undefined ||
    body.typed_data !== undefined ||
    action === "verify_attestation";

  return evaluateCirclePayload(req, {
    action,
    attestationPayload: hasAttestationEnvelope ? (body.attestation ?? body) : undefined,
    walletsRaw: body.wallets ?? body.seats ?? body.addresses,
    billTotalRaw: body.billTotalUsdc ?? body.billTotal ?? body.amount,
    seatSharesRaw: body.seatSharesUsdc,
  });
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const action = sp.get("action")?.trim() ?? undefined;
  const rawAttestation = sp.get("attestation") ?? sp.get("typedData") ?? sp.get("typed_data");
  const hasAttestation = action === "verify_attestation" || rawAttestation !== null;

  let attestationPayload: unknown = undefined;
  if (hasAttestation) {
    attestationPayload = rawAttestation ?? "";
  }

  const walletsMulti = sp.getAll("wallets");
  const walletsRaw =
    walletsMulti.length > 1
      ? walletsMulti
      : (sp.get("wallets") ?? sp.get("seats") ?? sp.get("addresses") ?? "");

  let seatSharesRaw: unknown = undefined;
  const rawShares = sp.get("seatSharesUsdc");
  if (rawShares !== null && rawShares.trim() !== "") {
    seatSharesRaw = rawShares.split(",").map((s) => Number(s.trim()));
  }

  return evaluateCirclePayload(req, {
    action,
    attestationPayload,
    walletsRaw,
    billTotalRaw: sp.get("billTotalUsdc") ?? sp.get("billTotal") ?? sp.get("amount"),
    seatSharesRaw,
  });
}

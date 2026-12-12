import { NextRequest, NextResponse } from "next/server";
import { evaluateCeKaizenSubmission, getCeKaizenDigest } from "@/lib/ceKaizenAirlock";
import { forwardCeKaizenToAgentMail, type CeKaizenIntakeStatus } from "@/lib/ceKaizenIntake";
import { extractTrustedClientIpKey } from "@/lib/csoHbsShield";

export const dynamic = "force-dynamic";

const MAX_CE_BODY_BYTES = 16_384;
const ALLOWED_CORS_ORIGINS = new Set([
  "https://app.tandabill.world",
  "https://tandabill.world",
  "https://fluxnimbusai.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function buildCorsHeadersFromOrigin(originRaw: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  const origin = (originRaw ?? "").trim();
  if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
    out["Access-Control-Allow-Origin"] = origin;
  }
  return out;
}

function buildCorsHeaders(req: NextRequest): Record<string, string> {
  const origin =
    typeof req?.headers?.get === "function" ? req.headers.get("origin") : null;
  return buildCorsHeadersFromOrigin(origin);
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...buildCorsHeaders(req),
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

export async function GET() {
  let origin: string | null = null;
  try {
    const { headers } = await import("next/headers");
    const hdrs = await headers();
    origin = hdrs.get("origin");
  } catch {
    /* non-Next unit test runner */
  }
  return NextResponse.json(getCeKaizenDigest(), {
    status: 200,
    headers: buildCorsHeadersFromOrigin(origin),
  });
}

export async function POST(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req);
  const contentLen = Number(
    typeof req.headers?.get === "function" ? req.headers.get("content-length") ?? "0" : "0",
  );
  if (Number.isFinite(contentLen) && contentLen > MAX_CE_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, code: "INVALID_CE_PAYLOAD", error: "Payload exceeds 16 KB limit." },
      { status: 413, headers: corsHeaders },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_CE_PAYLOAD", error: "Malformed JSON payload." },
      { status: 400, headers: corsHeaders },
    );
  }

  try {
    if (JSON.stringify(body).length > MAX_CE_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, code: "INVALID_CE_PAYLOAD", error: "Payload exceeds 16 KB limit." },
        { status: 413, headers: corsHeaders },
      );
    }
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_CE_PAYLOAD", error: "Invalid JSON structure." },
      { status: 400, headers: corsHeaders },
    );
  }

  const callerKey = extractTrustedClientIpKey(req.headers);
  const outcome = evaluateCeKaizenSubmission(body, { callerKey });

  // Lane-2 intake (t_b35e8415, Gate A condition b): forward ONLY fresh VALID
  // verdicts — never rejected/garbage, never deduped re-sends (amplification
  // guard). Send failure never 500s the drawer (condition c): the helper
  // swallows + logs, and the additive `intake` field reports it honestly.
  let intake: CeKaizenIntakeStatus | undefined;
  if (outcome.ok && !outcome.deduped) {
    intake = (await forwardCeKaizenToAgentMail(outcome.record)).status;
  }

  return NextResponse.json(intake ? { ...outcome, intake } : outcome, {
    status: outcome.status,
    headers: corsHeaders,
  });
}

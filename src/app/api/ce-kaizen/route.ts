import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { evaluateCeKaizenSubmission, getCeKaizenDigest } from "@/lib/ceKaizenAirlock";

export const dynamic = "force-dynamic";

function extractCallerKey(req: NextRequest): string | null {
  const fwd =
    (typeof req.headers?.get === "function"
      ? req.headers.get("x-vercel-forwarded-for") ??
        req.headers.get("x-real-ip") ??
        req.headers.get("x-forwarded-for")
      : null) ?? "";
  const rawIp = fwd.split(",")[0]?.trim() || "";
  if (!rawIp) return null;
  return `ip:${createHash("sha256").update(rawIp).digest("hex").slice(0, 16)}`;
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

export async function GET() {
  return NextResponse.json(getCeKaizenDigest(), {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_CE_PAYLOAD", error: "Malformed JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const callerKey = extractCallerKey(req);
  const outcome = evaluateCeKaizenSubmission(body, { callerKey });

  return NextResponse.json(outcome, {
    status: outcome.status,
    headers: {
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

import { NextRequest, NextResponse } from "next/server";
import {
  QCFIX_ROSTER,
  QCFIX_SURFACES,
  buildQcFixWorkOffer,
} from "@/lib/qcfixProtocol";

export const runtime = "edge";

export async function GET(req: NextRequest) {
  let slotParam: string | null = null;
  try {
    slotParam = req.nextUrl?.searchParams?.get("slot") ?? null;
  } catch {
    slotParam = null;
  }
  const parsed =
    slotParam !== null && /^\d+$/.test(slotParam.trim())
      ? Number.parseInt(slotParam.trim(), 10)
      : null;

  const offer = buildQcFixWorkOffer(Date.now(), parsed);

  return NextResponse.json(
    {
      ok: true,
      protocol: "tandabill-10min-qcfix/v1",
      costPolicy: offer.costPolicy,
      immediateHeartbeatHbsPoints: 0,
      offer,
      surfacesCount: QCFIX_SURFACES.length,
      rosterCount: QCFIX_ROSTER.length,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}

// HBS_Pass3.12c (HUMAN_GATE Ruling 2): alias /api/wallet-behavior on
// app.tandabill.world delegating to /api/hbs-standing through floorHeaders.ts
// so X-TandaHBS-Verified-Floor is emitted on every branch.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { GET as hbsStandingGet } from "@/app/api/hbs-standing/route";
import { applyFloorContract } from "@/lib/server/floorHeaders";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const candidate =
    url.searchParams.get("address") ??
    url.searchParams.get("wallet") ??
    url.searchParams.get("q") ??
    "";
  try {
    const res = await hbsStandingGet(request);
    return applyFloorContract(res, { address: candidate });
  } catch {
    return applyFloorContract(
      new Response(JSON.stringify({ error: "lookup failed" }), {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      }),
      { address: candidate },
    );
  }
}

export function OPTIONS() {
  return applyFloorContract(new Response(null, { status: 204 }));
}

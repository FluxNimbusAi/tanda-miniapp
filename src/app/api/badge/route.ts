export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { GET as getWalletBadge } from "./[wallet]/route";

/**
 * HBS_Pass3.12b: bare GET /api/badge accepts ?wallet= / ?q= / ?address=
 * (defaulting to vitalik.eth) and delegates directly to /api/badge/[wallet]
 * so all X-TandaHBS-* headers and SVG rendering stay single-source.
 */
export async function GET(req: NextRequest): Promise<Response> {
  const sp = req.nextUrl?.searchParams;
  const target =
    (sp?.get("wallet") || sp?.get("q") || sp?.get("address") || "vitalik.eth").trim() ||
    "vitalik.eth";
  return getWalletBadge(req, { params: Promise.resolve({ wallet: target }) });
}

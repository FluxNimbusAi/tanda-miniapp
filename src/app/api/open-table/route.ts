export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import {
  claimOpenTableSeat,
  configureOpenTableRecord,
  getOpenTableRecord,
} from "@/lib/server/openTableStore";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

async function resolveSessionIdentity(req: NextRequest): Promise<{
  wallet: string | null;
  username: string | null;
}> {
  const cookie = req.headers?.get?.("cookie") ?? "";
  if (!cookie) return { wallet: null, username: null };
  try {
    const { auth } = await import("@/auth");
    const session = await auth();
    const user = session?.user as { walletAddress?: string; username?: string } | undefined;
    const w = user?.walletAddress;
    return {
      wallet: typeof w === "string" && isAddress(w) ? w : null,
      username: typeof user?.username === "string" && user.username.trim() ? user.username.trim() : null,
    };
  } catch {
    return { wallet: null, username: null };
  }
}

export async function GET(req: NextRequest) {
  const bill = (req.nextUrl.searchParams.get("bill") ?? "").trim();
  if (!isAddress(bill)) {
    return NextResponse.json(
      { error: "bill must be a valid 0x address" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json(getOpenTableRecord(bill), { headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  let body: {
    action?: unknown;
    bill?: unknown;
    targetSeats?: unknown;
    wallet?: unknown;
    handle?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const bill = typeof body.bill === "string" ? body.bill.trim() : "";
  if (!isAddress(bill)) {
    return NextResponse.json(
      { error: "bill must be a valid 0x address" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const action = body.action === "claim" ? "claim" : body.action === "configure" ? "configure" : null;
  if (!action) {
    return NextResponse.json(
      { error: "action must be configure or claim" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (action === "configure") {
    const record = configureOpenTableRecord({
      billAddress: bill,
      targetSeats: body.targetSeats,
    });
    return NextResponse.json(record, { headers: NO_STORE_HEADERS });
  }

  const sessionIdent = await resolveSessionIdentity(req);
  const bodyWallet = typeof body.wallet === "string" ? body.wallet.trim() : "";
  if (sessionIdent.wallet && bodyWallet && bodyWallet.toLowerCase() !== sessionIdent.wallet.toLowerCase()) {
    return NextResponse.json(
      { error: "Signed-in wallet does not match claim wallet." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  const effectiveWallet = sessionIdent.wallet ?? bodyWallet;
  if (!isAddress(effectiveWallet)) {
    return NextResponse.json(
      { error: "Connect your wallet to claim an open split seat." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const result = claimOpenTableSeat({
    billAddress: bill,
    walletAddress: effectiveWallet,
    handle: sessionIdent.username ?? (typeof body.handle === "string" ? body.handle : null),
    targetSeats: body.targetSeats,
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { ...result.record, alreadyClaimed: result.alreadyClaimed },
    { headers: NO_STORE_HEADERS },
  );
}

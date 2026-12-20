export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getActiveServerAttesterAddress } from "@/lib/server/trustAttestationSigner";
import {
  decodeX402AttestationHeader,
  verifyTandaStandingReceipt,
} from "@/lib/server/trustLeaseV2Verifier";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET() {
  return NextResponse.json(
    {
      schema: "tandahbs-verify-receipt/v1",
      supportedEnvelopes: [
        "tandahbs-eip712-attestation/v4",
        "tandahbs-eip712-attestation/v3",
      ],
      x402Header: "X-TandaHBS-Attestation",
      chainId: 480,
      supportedChains: [480, 1, 8453, 42161, 10, 137],
      activeAttester: getActiveServerAttesterAddress(),
      degradedSeparatedFromQuarantine: true,
    },
    { headers: NO_STORE_HEADERS },
  );
}

export async function POST(req: NextRequest) {
  let body: {
    attestation?: unknown;
    signature?: string;
    domain?: {
      name?: string;
      version?: string;
      chainId?: number;
      verifyingContract?: `0x${string}`;
    };
    requestedAmountMicros?: string | number;
    targetChainId?: number;
    caller?: string;
    callContextHash?: string;
    minRequiredAssuranceBp?: number;
    consumeActuation?: boolean;
    mandateActive?: boolean;
  } = {};

  const rawText = await req.text().catch(function emptyRaw() { return ""; });
  if (rawText.trim()) {
    try {
      body = JSON.parse(rawText) as typeof body;
    } catch {
      return NextResponse.json(
        {
          schema: "tandahbs-verify-receipt/v1",
          valid: false,
          approved: false,
          reasonCode: "ERR_INVALID_JSON",
        },
        {
          status: 400,
          headers: {
            ...NO_STORE_HEADERS,
            "X-TandaHBS-Degraded": "false",
            "X-TandaHBS-Quarantined": "false",
          },
        },
      );
    }
  }

  const headerRaw = req.headers?.get?.("x-tandahbs-attestation") ?? "";
  const headerDecoded = headerRaw ? decodeX402AttestationHeader(headerRaw) : null;
  const envelope = body.attestation ?? headerDecoded;

  if (!envelope) {
    return NextResponse.json(
      {
        schema: "tandahbs-verify-receipt/v1",
        valid: false,
        approved: false,
        decision: "AUTH_REQUIRED",
        task_state: "auth-required",
        recoverable: true,
        degraded: false,
        quarantined: false,
        reasonCode: "ERR_MISSING_ATTESTATION",
        reason: "signed EIP-712 TrustAttestationV2 required",
      },
      {
        status: 401,
        headers: {
          ...NO_STORE_HEADERS,
          "WWW-Authenticate": 'TandaHBS realm="tandahbs-poc/v1", error="auth-required"',
          "X-TandaHBS-Degraded": "false",
          "X-TandaHBS-Quarantined": "false",
        },
      },
    );
  }

  const result = await verifyTandaStandingReceipt(envelope, {
    requestedAmountMicros: body.requestedAmountMicros,
    targetChainId: body.targetChainId,
    caller: body.caller,
    callContextHash: body.callContextHash,
    minRequiredAssuranceBp: body.minRequiredAssuranceBp,
    consumeActuation: body.consumeActuation,
    mandateActive: body.mandateActive,
    signature: body.signature,
    domain: body.domain,
  });

  const { httpStatus, ...payload } = result;
  return NextResponse.json(payload, {
    status: httpStatus,
    headers: {
      ...NO_STORE_HEADERS,
      "X-TandaHBS-Degraded": String(Boolean(result.degraded)),
      "X-TandaHBS-Quarantined": String(Boolean(result.quarantined)),
    },
  });
}

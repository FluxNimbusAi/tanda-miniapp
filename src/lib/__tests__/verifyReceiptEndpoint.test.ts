// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { zeroAddress } from "viem";
import { GET, POST } from "@/app/api/verify-receipt/route";
import { getActiveServerAttesterAddress } from "@/lib/server/trustAttestationSigner";
import {
  resetTrustLeaseNoncesForTests,
  signTrustAttestationV2Server,
  type TrustAttestationV2Message,
} from "@/lib/server/trustLeaseV2Verifier";

const SUBJECT_CLEAN = "0xF76b2c6e180f3cC75e9C8514357B20D5B6fA6D5F" as const;
const SUBJECT_QUARANTINED = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96" as const;
const SPONSOR_CLEAN = "0x1111111111111111111111111111111111111111" as const;
const MANDATE_REGISTRY = "0x2222222222222222222222222222222222222222" as const;
const BYTES32_ONE = ("0x" + "1".repeat(64)) as `0x${string}`;
const BYTES32_TWO = ("0x" + "2".repeat(64)) as `0x${string}`;
const BYTES32_THREE = ("0x" + "3".repeat(64)) as `0x${string}`;
const ZERO_BYTES32 = ("0x" + "0".repeat(64)) as `0x${string}`;

function makeV2Message(overrides: Partial<TrustAttestationV2Message> = {}): TrustAttestationV2Message {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    subject: SUBJECT_CLEAN,
    lineageCommitment: BYTES32_ONE,
    actorClass: 1,
    bandCode: 2,
    capUsdcMicros: "250000000",
    exposureHeadroomMicros: "200000000",
    assuranceLowerBoundBp: 8500,
    calibrationRegime: 1,
    sponsor: zeroAddress,
    mandateId: ZERO_BYTES32,
    mandateRegistry: zeroAddress,
    mandateWindowLeftMicros: "0",
    worldChainFinalizedBlock: "19450000",
    issuedAt: nowSec - 15,
    expiresAt: nowSec + 300,
    reservationId: BYTES32_TWO,
    actuationNonce: BYTES32_THREE,
    chainScopeMask: "63",
    keyEpoch: 1,
    policyHash: BYTES32_ONE,
    ...overrides,
  };
}

describe("Wave G3 /api/verify-receipt endpoint", () => {
  beforeEach(() => {
    resetTrustLeaseNoncesForTests();
  });

  afterEach(() => {
    resetTrustLeaseNoncesForTests();
  });

  it("describes TrustAttestationV2 and v3 verification capabilities on GET", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      schema: string;
      supportedEnvelopes: string[];
      activeAttester: string;
      degradedSeparatedFromQuarantine: boolean;
    };
    expect(json.schema).toBe("tandahbs-verify-receipt/v1");
    expect(json.supportedEnvelopes).toContain("tandahbs-eip712-attestation/v4");
    expect(json.activeAttester).toBe(getActiveServerAttesterAddress());
    expect(json.degradedSeparatedFromQuarantine).toBe(true);
  });

  it("verifies signed v4 lease via X-TandaHBS-Attestation header and prevents scoped nonce replay", async () => {
    const env = await signTrustAttestationV2Server(makeV2Message());
    const x402 = Buffer.from(JSON.stringify(env), "utf8").toString("base64url");

    const req1 = new NextRequest("https://app.tandabill.world/api/verify-receipt", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-tandahbs-attestation": x402,
      },
      body: JSON.stringify({
        requestedAmountMicros: "50000000",
        targetChainId: 8453,
        caller: SUBJECT_CLEAN,
        callContextHash: BYTES32_ONE,
        minRequiredAssuranceBp: 8000,
        consumeActuation: true,
      }),
    });
    const res1 = await POST(req1);
    expect(res1.status).toBe(200);
    const out1 = (await res1.json()) as {
      approved: boolean;
      reasonCode: string;
      effectiveCapMicros: string;
      approvedMicros: string;
      nonceConsumed: boolean;
      quarantined: boolean;
      degraded: boolean;
    };
    expect(out1.approved).toBe(true);
    expect(out1.reasonCode).toBe("OK_STANDING_VERIFIED");
    expect(out1.effectiveCapMicros).toBe("200000000");
    expect(out1.approvedMicros).toBe("50000000");
    expect(out1.nonceConsumed).toBe(true);
    expect(out1.quarantined).toBe(false);
    expect(out1.degraded).toBe(false);

    // Same scoped tuple replays with 409 ERR_NONCE_ALREADY_SPENT.
    const reqReplay = new NextRequest("https://app.tandabill.world/api/verify-receipt", {
      method: "POST",
      body: JSON.stringify({
        attestation: env,
        requestedAmountMicros: "10000000",
        targetChainId: 8453,
        caller: SUBJECT_CLEAN,
        callContextHash: BYTES32_ONE,
        consumeActuation: true,
      }),
    });
    const resReplay = await POST(reqReplay);
    expect(resReplay.status).toBe(409);
    const replayJson = (await resReplay.json()) as { reasonCode: string };
    expect(replayJson.reasonCode).toBe("ERR_NONCE_ALREADY_SPENT");
  });

  it("keeps degraded calibrationRegime=2 at B1 starter $50 while quarantined returns 403 $0 veto", async () => {
    const degradedEnv = await signTrustAttestationV2Server(
      makeV2Message({
        calibrationRegime: 2,
        bandCode: 2,
        capUsdcMicros: "250000000",
        exposureHeadroomMicros: "250000000",
      }),
    );
    const degRes = await POST(
      new NextRequest("https://app.tandabill.world/api/verify-receipt", {
        method: "POST",
        body: JSON.stringify({
          attestation: degradedEnv,
          requestedAmountMicros: "45000000",
        }),
      }),
    );
    expect(degRes.status).toBe(200);
    const degJson = (await degRes.json()) as {
      approved: boolean;
      degraded: boolean;
      quarantined: boolean;
      effectiveCapMicros: string;
      reasonCode: string;
    };
    expect(degJson.approved).toBe(true);
    expect(degJson.degraded).toBe(true);
    expect(degJson.quarantined).toBe(false);
    expect(degJson.effectiveCapMicros).toBe("50000000");
    expect(degJson.reasonCode).toBe("REASON_DEGRADED_B1_SAFE");

    const qEnv = await signTrustAttestationV2Server(
      makeV2Message({
        subject: SUBJECT_QUARANTINED,
        bandCode: 1,
        capUsdcMicros: "50000000",
      }),
    );
    const qRes = await POST(
      new NextRequest("https://app.tandabill.world/api/verify-receipt", {
        method: "POST",
        body: JSON.stringify({
          attestation: qEnv,
          requestedAmountMicros: "1000000",
        }),
      }),
    );
    expect(qRes.status).toBe(403);
    const qJson = (await qRes.json()) as {
      approved: boolean;
      quarantined: boolean;
      effectiveCapMicros: string;
      reasonCode: string;
    };
    expect(qJson.approved).toBe(false);
    expect(qJson.quarantined).toBe(true);
    expect(qJson.effectiveCapMicros).toBe("0");
    expect(qJson.reasonCode).toBe("ERR_QUARANTINED_VETO");
  });

  it("enforces live HBA mandate kill-switch (403) and concurrent headroom rejection (422)", async () => {
    const hbaEnv = await signTrustAttestationV2Server(
      makeV2Message({
        actorClass: 2,
        sponsor: SPONSOR_CLEAN,
        mandateId: BYTES32_ONE,
        mandateRegistry: MANDATE_REGISTRY,
        mandateWindowLeftMicros: "40000000",
        expiresAt: Math.floor(Date.now() / 1000) + 600,
      }),
    );

    const revokedRes = await POST(
      new NextRequest("https://app.tandabill.world/api/verify-receipt", {
        method: "POST",
        body: JSON.stringify({
          attestation: hbaEnv,
          requestedAmountMicros: "20000000",
          mandateActive: false,
        }),
      }),
    );
    expect(revokedRes.status).toBe(403);
    expect(((await revokedRes.json()) as { reasonCode: string }).reasonCode).toBe("ERR_HBA_MANDATE_REVOKED");

    const excessRes = await POST(
      new NextRequest("https://app.tandabill.world/api/verify-receipt", {
        method: "POST",
        body: JSON.stringify({
          attestation: hbaEnv,
          requestedAmountMicros: "45000000",
          mandateActive: true,
        }),
      }),
    );
    expect(excessRes.status).toBe(422);
    expect(((await excessRes.json()) as { reasonCode: string }).reasonCode).toBe("ERR_CONCURRENT_EXPOSURE_EXCEEDED");
  });
});

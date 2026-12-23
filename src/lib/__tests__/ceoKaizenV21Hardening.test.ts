import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  evaluateMultichainAndTwoPart,
  verifyAnduinNetFlowInvariants,
} from "@/lib/multichainTrustEngine";
import {
  BURNED_ATTESTER_PREFIX,
  EPOCH1_DELEGATED_HOT_ATTESTER,
  TIER_A_SOVEREIGN_TORCHES,
  assertAllowedAttesterAddress,
  resetConsumedActuationNoncesForTests,
  signTrustAttestationServer,
  verifySignedTrustAttestationServer,
} from "@/lib/server/trustAttestationSigner";

const HONEST_WALLET = "0x31509269cfd3c227f5a7b2640bc03bd1da44084f";
const TEST_ATTESTER_PK =
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const;

afterEach(() => {
  resetConsumedActuationNoncesForTests();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function makeAttestationBundle() {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify([
        { id: 1, result: "0x5" },
        { id: 2, result: "0x" },
        { id: 3, result: "0x0" },
        { id: 4, result: "0x" },
        { id: 5, result: "0x0" },
      ]),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
  );
  return evaluateMultichainAndTwoPart({
    address: HONEST_WALLET,
    verified: true,
    founderExcluded: false,
    bandId: "B2",
    settledBills: 4,
    refundedSelfRescues: 0,
    openBills: 0,
    distinctCounterparties: 3,
    billsTotal: 4,
    earnedStandingUsdc: 600,
    cleanEpochs: 3,
    worldUsername: "alice",
  });
}

describe("Wave CEO-2C (Kaizen v2.1): Tier-A/B signer isolation and Anduin net-flow proofs", () => {
  it("allows Epoch-1 delegated hot attester in cloud runtimes and blocks Tier-A Sovereign Torches", () => {
    expect(
      assertAllowedAttesterAddress(EPOCH1_DELEGATED_HOT_ATTESTER, {
        vercelEnv: "production",
      }),
    ).toBe(EPOCH1_DELEGATED_HOT_ATTESTER);

    for (const torchAddr of Array.from(TIER_A_SOVEREIGN_TORCHES)) {
      expect(() =>
        assertAllowedAttesterAddress(torchAddr, { vercel: "1" }),
      ).toThrow(/ERR_TIER_A_TORCH_CLOUD_FORBIDDEN/);
      expect(() =>
        assertAllowedAttesterAddress(torchAddr, { vercelEnv: "production" }),
      ).toThrow(/ERR_TIER_A_TORCH_CLOUD_FORBIDDEN/);
      expect(
        assertAllowedAttesterAddress(torchAddr, {
          vercel: undefined,
          vercelEnv: undefined,
        }),
      ).toBe(torchAddr);
    }
  });

  it("blocks burned 0x3dA1fe prefix in both address guard and server verification", async () => {
    const burnedAddr = `${BURNED_ATTESTER_PREFIX}0000000000000000000000000000000000`;
    expect(() =>
      assertAllowedAttesterAddress(burnedAddr, { vercelEnv: "production" }),
    ).toThrow(/ERR_BURNED_ATTESTER_FORBIDDEN/);

    const bundle = await makeAttestationBundle();
    const signed = await signTrustAttestationServer(bundle.trustAttestation, {
      privateKey: TEST_ATTESTER_PK,
    });
    const forged = structuredClone(signed);
    forged.v1Hard!.attester = burnedAddr;

    const res = await verifySignedTrustAttestationServer(forged, {
      nowSec: forged.typedData.message.issuedAt + 60,
      allowedAttesters: [burnedAddr],
    });
    expect(res.valid).toBe(false);
    expect(res.reasons).toContain("ERR_BURNED_ATTESTER_FORBIDDEN");
  });

  it("keeps keyless production verifiers resilient while enforcing allowlist parity", async () => {
    const prevPrivA = process.env.TANDAHBS_ATTESTER_PRIVATE_KEY;
    const prevPrivB = process.env.TANDAHBS_ATTESTER_PRIVKEY;
    const prevAllowed = process.env.TANDAHBS_ALLOWED_ATTESTERS;
    try {
      delete process.env.TANDAHBS_ATTESTER_PRIVATE_KEY;
      delete process.env.TANDAHBS_ATTESTER_PRIVKEY;
      delete process.env.TANDAHBS_ALLOWED_ATTESTERS;
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("VERCEL_ENV", "production");

      const bundle = await makeAttestationBundle();
      const signed = await signTrustAttestationServer(bundle.trustAttestation, {
        privateKey: TEST_ATTESTER_PK,
      });
      const testAddr = privateKeyToAccount(TEST_ATTESTER_PK).address.toLowerCase();

      const res = await verifySignedTrustAttestationServer(signed, {
        nowSec: signed.typedData.message.issuedAt + 60,
      });
      expect(res.valid).toBe(false);
      expect(res.recoveredAttester).toBe(testAddr);
      expect(res.reasons).toContain("attester_not_in_multisig_registry");
      expect(res.reasons).not.toContain("ERR_MISSING_PRODUCTION_ATTESTER_KEY");
    } finally {
      vi.unstubAllEnvs();
      if (prevPrivA === undefined) delete process.env.TANDAHBS_ATTESTER_PRIVATE_KEY;
      else process.env.TANDAHBS_ATTESTER_PRIVATE_KEY = prevPrivA;
      if (prevPrivB === undefined) delete process.env.TANDAHBS_ATTESTER_PRIVKEY;
      else process.env.TANDAHBS_ATTESTER_PRIVKEY = prevPrivB;
      if (prevAllowed === undefined) delete process.env.TANDAHBS_ALLOWED_ATTESTERS;
      else process.env.TANDAHBS_ALLOWED_ATTESTERS = prevAllowed;
    }
  });

  it("enforces Anduin net-flow wash cancellation, true sum subadditivity, reset floor, and PoC/PoT orthogonality", () => {
    // 1. Unanchored $0.0027 bidirectional & ring wash loop yields zero anchored cut
    const washProof = verifyAnduinNetFlowInvariants({
      edges: [
        { from: "0xsybil1", to: "0xsybil2", usdAmount: 0.0027 },
        { from: "0xsybil2", to: "0xsybil1", usdAmount: 0.0027 },
        { from: "0xringA", to: "0xringB", usdAmount: 500 },
        { from: "0xringB", to: "0xringC", usdAmount: 500 },
        { from: "0xringC", to: "0xringA", usdAmount: 500 },
      ],
      splitVolumesUsd: [250, 250, 250, 250],
      distinctEpochs: 0,
      tokenBalanceTanda: 1_000_000,
    });
    expect(washProof.cancelledWashUsd).toBeCloseTo(0.0054, 6);
    expect(washProof.unanchoredRingDroppedUsd).toBeCloseTo(1500, 6);
    expect(washProof.netAnchoredCutUsd).toBe(0);
    expect(washProof.subadditivityHolds).toBe(true);
    expect(washProof.sumSplitPotScore).toBeLessThan(washProof.combinedPotScore);
    expect(washProof.epochMaturityMultiplier).toBe(0);
    expect(washProof.zeroResetFloorHolds).toBe(true);
    expect(washProof.tokenBalancePotDelta).toBe(0);
    expect(washProof.orthogonalityHolds).toBe(true);
    expect(washProof.allInvariantsHold).toBe(true);

    // 2. Honest anchored root flow crosses cut cleanly and matures over distinct epochs
    const honestProof = verifyAnduinNetFlowInvariants({
      edges: [
        {
          from: "0xhonestroot",
          to: "0xworker",
          usdAmount: 120,
          anchoredFromHonestRoot: true,
        },
        { from: "0xworker", to: "0xhonestroot", usdAmount: 20 },
      ],
      splitVolumesUsd: [1000],
      distinctEpochs: 6,
      tokenBalanceTanda: 0,
    });
    expect(honestProof.netAnchoredCutUsd).toBeCloseTo(100, 6);
    expect(honestProof.cancelledWashUsd).toBeCloseTo(40, 6);
    expect(honestProof.epochMaturityMultiplier).toBeGreaterThan(0.85);
    expect(honestProof.allInvariantsHold).toBe(true);
  });
});

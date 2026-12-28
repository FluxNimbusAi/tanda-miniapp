// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as getHbsStanding } from "@/app/api/hbs-standing/route";
import { GET as getMorphoSave } from "@/app/api/morpho-save/route";
import { LiveStanding } from "@/app/trust/[wallet]/LiveStanding";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { ReserveDesk } from "@/components/ReserveDesk";
import { evaluateMultichainAndTwoPart } from "@/lib/multichainTrustEngine";
import { verifyTrustAttestationClient } from "@/lib/trustCircleEvaluator";
import {
  CHAIN480_ATTESTER_CEREMONY_PLAN,
  FORBIDDEN_SIGNERS,
  MAX_ATTESTATION_TTL_SEC,
  MAX_REORG_DEPTH_BLOCKS,
  buildFreshnessWatermark,
  getActiveServerAttesterAddress,
  resetConsumedActuationNoncesForTests,
  signTrustAttestationServer,
  verifySignedTrustAttestationServer,
} from "@/lib/server/trustAttestationSigner";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const HONEST_WALLET = "0x31509269cfd3c227f5a7b2640bc03bd1da44084f";
const QUARANTINED_DUST = "0x07fbbf42c9ab4c400932ff46ae6565f3d92f2142";
const TEST_ATTESTER_PK =
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const;
const ROTATED_ATTESTER_PK =
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" as const;

afterEach(() => {
  cleanup();
  resetConsumedActuationNoncesForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("CSO Category-4: v1-HARD EIP-712 TrustAttestation, Ceremony, Freshness & Degraded-Mode Suite", () => {
  it("cryptographically signs EIP-712 TrustAttestation, preserves client verifier compatibility, enforces <=7d TTL, and blocks single-use nonce replay", async () => {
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

    const bundle = await evaluateMultichainAndTwoPart({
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

    const expectedAttester = privateKeyToAccount(TEST_ATTESTER_PK).address.toLowerCase();
    const signed = await signTrustAttestationServer(bundle.trustAttestation, {
      privateKey: TEST_ATTESTER_PK,
      ttlSec: MAX_ATTESTATION_TTL_SEC, // exactly 7d (604,800s) allowed
      worldChainHeadBlock: 24_500_100,
      attesterEpoch: 2,
    });

    expect(signed.v1Hard).toBeDefined();
    expect(signed.v1Hard?.attester).toBe(expectedAttester);
    expect(signed.v1Hard?.ceremony).toEqual(CHAIN480_ATTESTER_CEREMONY_PLAN);
    expect(signed.v1Hard?.maxReorgDepthBlocks).toBe(64);
    expect(signed.v1Hard?.worldChainHeadBlock).toBe(24_500_100);

    // 1. Existing client verifier remains 100% compatible
    const clientCheck = verifyTrustAttestationClient(signed, {
      nowSec: signed.typedData.message.issuedAt + 60,
    });
    expect(clientCheck.valid).toBe(true);
    expect(clientCheck.digestMatch).toBe(true);

    // 2. Rejects >7d TTL on issuance
    await expect(
      signTrustAttestationServer(bundle.trustAttestation, {
        privateKey: TEST_ATTESTER_PK,
        ttlSec: MAX_ATTESTATION_TTL_SEC + 1,
      }),
    ).rejects.toThrow(/ATTESTATION_TTL_OUT_OF_BOUNDS/);

    // 3. Server read-only verification succeeds without burning actuationNonce
    const readVerify = await verifySignedTrustAttestationServer(signed, {
      nowSec: signed.typedData.message.issuedAt + 120,
      allowedAttesters: [expectedAttester],
      consumeForActuation: false,
    });
    expect(readVerify.valid).toBe(true);
    expect(readVerify.nonceConsumed).toBe(false);

    // 4. First actuation verification consumes single-use actuationNonce; second replay is rejected!
    const actuateFirst = await verifySignedTrustAttestationServer(signed, {
      nowSec: signed.typedData.message.issuedAt + 120,
      allowedAttesters: [expectedAttester],
      consumeForActuation: true,
    });
    expect(actuateFirst.valid).toBe(true);
    expect(actuateFirst.nonceConsumed).toBe(true);

    const actuateReplay = await verifySignedTrustAttestationServer(signed, {
      nowSec: signed.typedData.message.issuedAt + 125,
      allowedAttesters: [expectedAttester],
      consumeForActuation: true,
    });
    expect(actuateReplay.valid).toBe(false);
    expect(actuateReplay.reasons).toContain("actuation_nonce_replayed");

    // 5. Chain-480 Multisig Key Rotation & Emergency Revocation enforcement
    const rotatedAddr = privateKeyToAccount(ROTATED_ATTESTER_PK).address.toLowerCase();
    const revokedCheck = await verifySignedTrustAttestationServer(signed, {
      nowSec: signed.typedData.message.issuedAt + 120,
      allowedAttesters: [expectedAttester, rotatedAddr],
      revokedAttesters: [expectedAttester],
    });
    expect(revokedCheck.valid).toBe(false);
    expect(revokedCheck.reasons).toContain("attester_revoked");

    // 6. Tampering with score100 invalidates both digestSha256 and cryptographic EIP-712 recovery
    const tampered = structuredClone(signed);
    tampered.typedData.message.score100 = 99;
    const tamperedCheck = await verifySignedTrustAttestationServer(tampered, {
      nowSec: signed.typedData.message.issuedAt + 120,
      allowedAttesters: [expectedAttester],
    });
    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.reasons).toContain("digest_mismatch");
    expect(tamperedCheck.reasons).toContain("eip712_struct_hash_mismatch");
  });

  it("emits signed EIP-712 v1Hard attestation, freshnessWatermark (maxReorgDepthBlocks: 64), and never false-quarantines honest users on RPC outage", async () => {
    // Simulate total upstream RPC outage -> honest user MUST stay quarantined=false with $50/$25 B1 caps!
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("rpc_down"));

    const req = new NextRequest(
      `https://app.tandabill.world/api/hbs-standing?address=${HONEST_WALLET}`,
    );
    const res = await getHbsStanding(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.quarantined).toBe(false);
    expect(body.band.id).toBe("B1");
    expect(body.band.humanCapUsdc).toBe(50);
    expect(body.band.guestCapUsdc).toBe(25);
    expect(body.freshnessWatermark).toBeDefined();
    expect(body.freshnessWatermark.maxReorgDepthBlocks).toBe(MAX_REORG_DEPTH_BLOCKS);
    expect(body.freshnessWatermark.degradedUpstream).toContain("world_chain_rpc");
    expect(body.trustAttestation.v1Hard?.version).toBe("tandahbs-eip712-v1-hard");

    const sigCheck = await verifySignedTrustAttestationServer(body.trustAttestation);
    expect(sigCheck.valid).toBe(true);

    // By contrast, an actual quarantined address gets quarantined=true and $0 caps
    const qReq = new NextRequest(
      `https://app.tandabill.world/api/hbs-standing?address=${QUARANTINED_DUST}`,
    );
    const qRes = await getHbsStanding(qReq);
    const qBody = await qRes.json();
    expect(qBody.quarantined).toBe(true);
    expect(qBody.band.humanCapUsdc).toBe(0);
    expect(qBody.band.guestCapUsdc).toBe(0);
  });

  it("computes finalizedSafeBlock = max(0, head - 64) in buildFreshnessWatermark", () => {
    const wm = buildFreshnessWatermark({
      asOfIso: "2026-12-14T17:00:00.000Z",
      worldChainHeadBlock: 25_000_064,
      degradedUpstream: [],
    });
    expect(wm).toEqual({
      asOfIso: "2026-12-14T17:00:00.000Z",
      worldChainHeadBlock: 25_000_064,
      maxReorgDepthBlocks: 64,
      finalizedSafeBlock: 25_000_000,
      degradedUpstream: [],
    });
  });

  it("renders degraded-mode banners without false $0 quarantine across LiveStanding, HbsTrustCard, and ReserveDesk", async () => {
    // 1. LiveStanding with degraded upstream + score 0 (from lag) -> shows degraded banner, NOT Quarantined ($0 Cap)!
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/morpho-save")) {
        return new Response(
          JSON.stringify({
            ok: false,
            degraded: true,
            rate: "Live rate syncing",
            reason: "upstream_unavailable",
            freshnessWatermark: {
              asOfIso: "2026-12-14T17:00:00.000Z",
              worldChainHeadBlock: null,
              maxReorgDepthBlocks: 64,
              finalizedSafeBlock: null,
              degradedUpstream: ["world_chain_rpc", "merkl_v4", "morpho_graphql"],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          address: HONEST_WALLET,
          quarantined: false,
          degraded: true,
          verified: false,
          founderExcluded: false,
          txCount480: null,
          trustScore: { score100: 0, independentOfTandaBill: true, classification: "new", classificationLabel: "New" },
          band: {
            id: "B1",
            label: "first trust",
            humanCapUsdc: 50,
            guestCapUsdc: 25,
            effectiveCapUsdc: 25,
            nextBandId: "B2",
            nextBandLabel: "steady hands",
            progressPct: 8,
          },
          metrics: { settledBills: 0, refundedSelfRescues: 0, openBills: 0, distinctCounterparties: 0 },
          pillars: [],
          freshnessWatermark: {
            asOfIso: "2026-12-14T17:00:00.000Z",
            worldChainHeadBlock: null,
            maxReorgDepthBlocks: 64,
            finalizedSafeBlock: null,
            degradedUpstream: ["world_usernames", "world_chain_rpc"],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const { unmount: unmountLive } = render(<LiveStanding wallet={HONEST_WALLET} />);
    await waitFor(() => {
      expect(screen.getByTestId("trust-bureau-degraded-banner")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("trust-bureau-quarantine")).toBeNull();
    expect(document.body.textContent).not.toContain("Quarantined ($0 Cap)");
    unmountLive();

    // 2. HbsTrustCard surfaces hbs-degraded-upstream-banner while preserving B1 starter cap
    const { unmount: unmountCard } = render(
      <HbsTrustCard variant="profile" verified={false} walletAddress={HONEST_WALLET} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("hbs-degraded-upstream-banner")).toBeInTheDocument();
    });
    expect(screen.getByTestId("hbs-active-band").textContent).toContain("B1");
    unmountCard();

    // 3. ReserveDesk + /api/morpho-save surface save-degraded-upstream-banner on Morpho/Merkl outage
    const morphoApiRes = await getMorphoSave();
    const morphoJson = await morphoApiRes.json();
    expect(morphoJson.ok).toBe(false);
    expect(morphoJson.freshnessWatermark.maxReorgDepthBlocks).toBe(64);
    expect(morphoJson.freshnessWatermark.degradedUpstream).toEqual(
      expect.arrayContaining(["merkl_v4", "morpho_graphql"]),
    );

    render(<ReserveDesk />);
    await waitFor(() => {
      expect(screen.getByTestId("save-degraded-upstream-banner")).toBeInTheDocument();
    });
    expect(screen.getByTestId("save-total-apy").textContent).toContain("Live rate syncing");
  });

  it("fails closed in production without attester key, accepts TANDAHBS_ATTESTER_PRIVKEY alias, and hard-rejects FORBIDDEN_SIGNERS", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVercelEnv = process.env.VERCEL_ENV;
    const prevPrivA = process.env.TANDAHBS_ATTESTER_PRIVATE_KEY;
    const prevPrivB = process.env.TANDAHBS_ATTESTER_PRIVKEY;
    try {
      delete process.env.TANDAHBS_ATTESTER_PRIVATE_KEY;
      delete process.env.TANDAHBS_ATTESTER_PRIVKEY;
      vi.stubEnv("NODE_ENV", "production");
      expect(() => getActiveServerAttesterAddress()).toThrow(/ERR_MISSING_PRODUCTION_ATTESTER_KEY/);

      vi.stubEnv("NODE_ENV", "test");
      vi.stubEnv("VERCEL", "1");
      vi.stubEnv("VERCEL_ENV", "production");
      expect(() => getActiveServerAttesterAddress()).toThrow(/ERR_MISSING_PRODUCTION_ATTESTER_KEY/);

      process.env.TANDAHBS_ATTESTER_PRIVKEY = TEST_ATTESTER_PK;
      expect(getActiveServerAttesterAddress()).toBe(
        privateKeyToAccount(TEST_ATTESTER_PK).address.toLowerCase(),
      );

      expect(FORBIDDEN_SIGNERS.has("0xb3d6c7745d84bcd845dbbc996994fe698dd171f8")).toBe(true);
      expect(FORBIDDEN_SIGNERS.has("0x881d8ef5174cc57393120a9b798462f96d107975")).toBe(true);
      expect(FORBIDDEN_SIGNERS.has("0xfbf30eb4998048d17321fb916366469bc6308acc")).toBe(true);
      expect(FORBIDDEN_SIGNERS.has("0x0000000000000000000000000000000000000000")).toBe(true);

      const bundle = await evaluateMultichainAndTwoPart({
        address: HONEST_WALLET,
        verified: false,
        founderExcluded: false,
        bandId: "B1",
        settledBills: 0,
        refundedSelfRescues: 0,
        openBills: 0,
        distinctCounterparties: 0,
        billsTotal: 0,
        earnedStandingUsdc: 0,
        cleanEpochs: 0,
        worldUsername: null,
      });
      const signed = await signTrustAttestationServer(bundle.trustAttestation, {
        privateKey: TEST_ATTESTER_PK,
      });
      const forged = structuredClone(signed);
      forged.v1Hard!.attester = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
      const res = await verifySignedTrustAttestationServer(forged, {
        nowSec: forged.typedData.message.issuedAt + 60,
        allowedAttesters: ["0xb3d6c7745d84bcd845dbbc996994fe698dd171f8"],
      });
      expect(res.valid).toBe(false);
      expect(res.reasons).toContain("ERR_FORBIDDEN_SIGNER");
    } finally {
      vi.unstubAllEnvs();
      if (prevNodeEnv !== undefined) (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevVercelEnv;
      if (prevPrivA === undefined) delete process.env.TANDAHBS_ATTESTER_PRIVATE_KEY;
      else process.env.TANDAHBS_ATTESTER_PRIVATE_KEY = prevPrivA;
      if (prevPrivB === undefined) delete process.env.TANDAHBS_ATTESTER_PRIVKEY;
      else process.env.TANDAHBS_ATTESTER_PRIVKEY = prevPrivB;
    }
  });
});

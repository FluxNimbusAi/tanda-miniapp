// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NextRequest } from "next/server";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { evaluateMultichainAndTwoPart } from "@/lib/multichainTrustEngine";
import {
  evaluateCircleStandingRoster,
  sha256HexUtf8,
  verifyTrustAttestationClient,
  type CircleSeatStandingInput,
} from "@/lib/trustCircleEvaluator";
import { POST as postTrustCircle } from "@/app/api/trust-circle/route";
import { TrustDossierStudio } from "@/components/TrustDossierStudio";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function mockRpcFetchHealthy() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      return new Response(
        JSON.stringify([
          { jsonrpc: "2.0", id: 1, result: "0x64" },
          { jsonrpc: "2.0", id: 2, result: "0x" },
          { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
          { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
          { jsonrpc: "2.0", id: 5, result: "0xde0b6b3a7640000" },
          { jsonrpc: "2.0", id: 6, result: "0x10" },
          { jsonrpc: "2.0", id: 7, result: "0x20" },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }),
  );
}

describe("Wave 3 TandaHBS Trust Evaluator, Circle Pre-Check API & /trust Studio", () => {
  it("computes exact NIST SHA-256 vector for 'abc'", () => {
    expect(sha256HexUtf8("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("verifies valid, tampered, and expired EIP-712 TrustAttestation envelopes from evaluateMultichainAndTwoPart", async () => {
    mockRpcFetchHealthy();
    const res = await evaluateMultichainAndTwoPart({
      address: "0x1111111111111111111111111111111111111111",
      verified: true,
      founderExcluded: false,
      bandId: "B3",
      settledBills: 6,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 4,
      billsTotal: 6,
      worldUsername: "alice",
    });

    const envelope = res.trustAttestation;
    const issuedNow = envelope.typedData.message.issuedAt + 10;

    const validCheck = verifyTrustAttestationClient(envelope, { nowSec: issuedNow });
    expect(validCheck.valid).toBe(true);
    expect(validCheck.tampered).toBe(false);
    expect(validCheck.digestMatch).toBe(true);
    expect(validCheck.subject).toBe("0x1111111111111111111111111111111111111111");
    expect(validCheck.bandId).toBe("B3");

    const tamperedEnvelope = structuredClone(envelope);
    tamperedEnvelope.typedData.message.score100 = 99;
    const tamperedCheck = verifyTrustAttestationClient(tamperedEnvelope, { nowSec: issuedNow });
    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.tampered).toBe(true);
    expect(tamperedCheck.digestMatch).toBe(false);
    expect(tamperedCheck.reasons).toContain("digest_mismatch");

    const expiredCheck = verifyTrustAttestationClient(envelope, {
      nowSec: envelope.typedData.message.expiresAt + 60,
    });
    expect(expiredCheck.valid).toBe(false);
    expect(expiredCheck.expired).toBe(true);
    expect(expiredCheck.reasons).toContain("attestation_expired");
  });

  it("classifies healthy pair, B1 $150 milestone split, and duplicate address circle rosters accurately", () => {
    const seatA: CircleSeatStandingInput = {
      address: "0x1111111111111111111111111111111111111111",
      score100: 84,
      assurance01: 0.92,
      ci90Halfwidth: 5.5,
      classification: "trusted_established",
      bandId: "B3",
      humanCapUsdc: 1500,
      guestCapUsdc: 300,
      cautions: [],
    };
    const seatB: CircleSeatStandingInput = {
      address: "0x2222222222222222222222222222222222222222",
      score100: 80,
      assurance01: 0.88,
      ci90Halfwidth: 6.5,
      classification: "trusted_established",
      bandId: "B2",
      humanCapUsdc: 250,
      guestCapUsdc: 100,
      cautions: [],
    };

    const healthy = evaluateCircleStandingRoster([seatA, seatB], 150, { issuedAt: 1700000000 });
    expect(healthy.readinessVerdict).toBe("ready_within_comfort");
    expect(healthy.cautionSeatCount).toBe(0);
    expect(healthy.weakestLinkCapUsdc).toBe(250);

    const b1NewSeat: CircleSeatStandingInput = {
      address: "0x3333333333333333333333333333333333333333",
      score100: 66,
      assurance01: 0.72,
      ci90Halfwidth: 11.0,
      classification: "new",
      bandId: "B1",
      humanCapUsdc: 50,
      guestCapUsdc: 25,
      cautions: [],
    };
    const milestone = evaluateCircleStandingRoster([seatA, b1NewSeat], 150, { issuedAt: 1700000000 });
    expect(milestone.readinessVerdict).toBe("milestone_split_recommended");
    expect(milestone.cautionSeatCount).toBe(0);
    expect(milestone.suggestedMilestoneCount).toBe(3);

    const duplicate = evaluateCircleStandingRoster([seatA, seatA], 100, { issuedAt: 1700000000 });
    expect(duplicate.readinessVerdict).toBe("caution_review_recommended");
    expect(duplicate.duplicateCount).toBe(1);
    expect(duplicate.readinessScore100).toBeLessThanOrEqual(45);
  });

  it("handles POST /api/trust-circle for verify_attestation and rejects out-of-range wallets", async () => {
    mockRpcFetchHealthy();
    const res = await evaluateMultichainAndTwoPart({
      address: "0x1111111111111111111111111111111111111111",
      verified: false,
      founderExcluded: false,
      bandId: "B1",
      settledBills: 0,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 0,
      billsTotal: 0,
      worldUsername: null,
    });

    const verifyReq = new Request("https://tanda-miniapp.internal/api/trust-circle", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "verify_attestation",
        attestation: res.trustAttestation,
      }),
    }) as unknown as NextRequest;

    const verifyRes = await postTrustCircle(verifyReq);
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as { valid: boolean; digestMatch: boolean };
    expect(verifyJson.valid).toBe(true);
    expect(verifyJson.digestMatch).toBe(true);

    const badReq = new Request("https://tanda-miniapp.internal/api/trust-circle", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallets: ["0x1111111111111111111111111111111111111111"], billTotalUsdc: 100 }),
    }) as unknown as NextRequest;
    const badRes = await postTrustCircle(badReq);
    expect(badRes.status).toBe(400);
  });

  it("renders TrustDossierStudio with WAI-ARIA tabs, keyboard navigation, copy status outside button, Circle Pre-Check POST, and Verifier tamper flow", async () => {
    mockRpcFetchHealthy();
    const realEval = await evaluateMultichainAndTwoPart({
      address: "0x1111111111111111111111111111111111111111",
      verified: true,
      founderExcluded: false,
      bandId: "B2",
      settledBills: 2,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 2,
      billsTotal: 2,
      worldUsername: "alice",
    });

    const mockStandingPayload = {
      address: "0x1111111111111111111111111111111111111111",
      worldHandle: "@alice",
      verified: true,
      band: {
        id: "B2",
        label: "Growing",
        humanCapUsdc: 250,
        guestCapUsdc: 100,
        hbaCapUsdc: 250,
      },
      trustScore: realEval.trustScore,
      historicInsights: realEval.historicInsights,
      fairnessAudit: realEval.fairnessAudit,
      trustAttestation: realEval.trustAttestation,
      cautionIndicators: [],
    };

    const mockCirclePayload = evaluateCircleStandingRoster(
      [
        {
          address: "0x1111111111111111111111111111111111111111",
          worldHandle: "@alice",
          score100: 82,
          assurance01: 0.9,
          ci90Halfwidth: 6,
          classification: "trusted_established",
          bandId: "B2",
          humanCapUsdc: 250,
          guestCapUsdc: 100,
          cautions: [],
        },
        {
          address: "0x2222222222222222222222222222222222222222",
          score100: 66,
          assurance01: 0.72,
          ci90Halfwidth: 11,
          classification: "new",
          bandId: "B1",
          humanCapUsdc: 50,
          guestCapUsdc: 25,
          cautions: [],
        },
      ],
      150,
    );

    const writeTextMock = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/hbs-standing")) {
        return new Response(JSON.stringify(mockStandingPayload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "/api/trust-circle" && init?.method === "POST") {
        return new Response(JSON.stringify(mockCirclePayload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: "not mocked" }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<TrustDossierStudio viewerAddress="0x1111111111111111111111111111111111111111" />);

    await waitFor(() => {
      expect(screen.getByTestId("trust-dossier-results")).toBeInTheDocument();
    });

    const copyBtn = screen.getByTestId("copy-attestation-button");
    const statusSpan = screen.getByTestId("copy-attestation-status");
    expect(copyBtn.contains(statusSpan)).toBe(false);

    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
      expect(statusSpan.textContent).toContain("Copied");
    });

    const tabDossier = screen.getByTestId("trust-tab-dossier");
    const tabCircle = screen.getByTestId("trust-tab-circle");
    const tabVerifier = screen.getByTestId("trust-tab-verifier");

    tabDossier.focus();
    fireEvent.keyDown(tabDossier, { key: "ArrowRight" });
    expect(tabCircle).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("trust-panel-circle")).not.toHaveAttribute("hidden");

    fireEvent.keyDown(tabCircle, { key: "End" });
    expect(tabVerifier).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("trust-panel-verifier")).not.toHaveAttribute("hidden");

    fireEvent.keyDown(tabVerifier, { key: "Home" });
    expect(tabDossier).toHaveAttribute("aria-selected", "true");

    // Switch to Circle Pre-Check by click and evaluate
    fireEvent.click(tabCircle);
    fireEvent.click(screen.getByTestId("circle-evaluate-button"));
    await waitFor(() => {
      expect(screen.getByTestId("circle-results")).toBeInTheDocument();
    });
    expect(screen.getByTestId("circle-verdict-badge")).toHaveTextContent("Milestone Split Recommended");
    expect(screen.getByTestId("circle-create-cta")).toHaveAttribute("href", "/create");

    // Switch to Receipt Verifier, load envelope (valid), then simulate tamper (invalid)
    fireEvent.click(tabVerifier);
    fireEvent.click(screen.getByTestId("verifier-load-button"));
    expect(screen.getByTestId("verifier-validity-label")).toHaveTextContent("Authentic EIP-712 Receipt Verified");

    fireEvent.click(screen.getByTestId("verifier-tamper-button"));
    expect(screen.getByTestId("verifier-validity-label")).toHaveTextContent(
      "Tampered or Digest Mismatch Detected",
    );
    expect(screen.getByTestId("verifier-reasons")).toHaveTextContent("digest_mismatch");
  });
});

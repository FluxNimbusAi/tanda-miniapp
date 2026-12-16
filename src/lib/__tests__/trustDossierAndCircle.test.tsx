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
import { parseCreateUrlPrefill } from "@/lib/createUrlPrefill";
import {
  TrustDossierStudio,
  normalizeStudioTab,
  normalizeTrustLocale,
} from "@/components/TrustDossierStudio";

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
          { jsonrpc: "2.0", id: 12, result: "0x40" },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }),
  );
}

describe("Wave 3 & Wave 4 TandaHBS Trust Evaluator, Circle Pre-Check API & 4-Locale /trust Studio", () => {
  it("computes exact NIST SHA-256 vector for 'abc'", () => {
    expect(sha256HexUtf8("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("normalizes 4-locale and deep-link tab parameters deterministically", () => {
    expect(normalizeTrustLocale("ES")).toBe("es");
    expect(normalizeTrustLocale("pt-BR")).toBe("pt");
    expect(normalizeTrustLocale("id-ID")).toBe("id");
    expect(normalizeTrustLocale("fr")).toBe("en");
    expect(normalizeTrustLocale(null)).toBe("en");

    expect(normalizeStudioTab("circle", false)).toBe("circle");
    expect(normalizeStudioTab("verifier", false)).toBe("verifier");
    expect(normalizeStudioTab(null, true)).toBe("circle");
    expect(normalizeStudioTab(null, false)).toBe("dossier");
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

  it("Wave U4.5b item 1 golden: a V_risk-vetoed quarantined seat stays 0/100 · $0 Cap, blocks the milestone plan, and never reads Clear", () => {
    const healthySeat: CircleSeatStandingInput = {
      address: "0x4444444444444444444444444444444444444444",
      score100: 84,
      assurance01: 0.9,
      ci90Halfwidth: 6,
      classification: "trusted_established",
      bandId: "B3",
      humanCapUsdc: 1500,
      guestCapUsdc: 300,
      cautions: [],
    };
    const vetoedSeat: CircleSeatStandingInput = {
      // Sanctioned/exploit-linked seed (Ronin bridge) — the multiplicative
      // V_risk veto must survive the evaluator, not be clamped up to B1.
      address: "0x098b716b8aaf21512996dc57eb0615e2383e2f96",
      score100: 0,
      assurance01: 0,
      ci90Halfwidth: 0,
      classification: "quarantined",
      vetoZero: true,
      bandId: "B1",
      humanCapUsdc: 50,
      guestCapUsdc: 25,
      cautions: [],
    };
    const roster = evaluateCircleStandingRoster(
      [healthySeat, vetoedSeat],
      150,
      { issuedAt: 1700000000 },
    );
    const vetoedOut = roster.seats.find((seat) => seat.vetoZero);
    // Multiplicative V_risk: the veto survives the clamp — 0/100 and $0 cap.
    expect(vetoedOut).toBeDefined();
    expect(vetoedOut?.score100).toBe(0);
    expect(vetoedOut?.humanCapUsdc).toBe(0);
    expect(vetoedOut?.lowerBound90).toBe(0);
    // The roster is blocked: caution review, no milestone plan, cap 0.
    expect(roster.readinessVerdict).toBe("caution_review_recommended");
    expect(roster.readinessScore100).toBeLessThanOrEqual(45);
    expect(roster.suggestedMilestoneCount).toBe(1);
    expect(roster.suggestedMilestoneUsdc).toBe(150);
    expect(roster.weakestLinkCapUsdc).toBe(0);
    expect(roster.recommendations.some((rec) => /quarantined/i.test(rec))).toBe(true);
    // Consumer-copy token purge: no formula jargon in any recommendation.
    expect(roster.recommendations.every((rec) => !/PSTI|\[A1\]|Band seat/i.test(rec))).toBe(true);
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

  it("renders TrustDossierStudio with Modern Web Guidance tabs/forms, Two-Part + 6-chain telemetry, external copy/share statuses, smart /create prefill, and Verifier tamper flow", async () => {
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
      twoPartScore: realEval.twoPartScore,
      multichainScan: realEval.multichainScan,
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
          worldHandle: "@bob",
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

    const writeTextMock = vi.fn<(val: string) => Promise<void>>(async () => {});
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

    // Two-Part breakdown + 6-chain telemetry + 4-horizon World Chain cadence render cleanly
    expect(screen.getByTestId("trust-two-part-breakdown")).toBeInTheDocument();
    expect(screen.getByTestId("trust-multichain-telemetry")).toBeInTheDocument();
    expect(screen.getByTestId("trust-cadence480-strip")).toBeInTheDocument();

    // Modern Web Guidance: search landmark, autocorrect="off" on wallet input, no aria-controls on tabs
    const dossierInput = screen.getByTestId("trust-dossier-input");
    expect(dossierInput.closest('[role="search"]')).not.toBeNull();
    expect(dossierInput).toHaveAttribute("autocorrect", "off");

    const copyBtn = screen.getByTestId("copy-attestation-button");
    const statusSpan = screen.getByTestId("copy-attestation-status");
    expect(copyBtn.contains(statusSpan)).toBe(false);

    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
      expect(statusSpan.textContent).toContain("Copied");
    });

    const shareBtn = screen.getByTestId("share-dossier-link-button");
    const shareStatusSpan = screen.getByTestId("share-dossier-link-status");
    expect(shareBtn.contains(shareStatusSpan)).toBe(false);
    fireEvent.click(shareBtn);
    await waitFor(() => {
      expect(shareStatusSpan.textContent).toContain("Link copied");
    });
    const lastCopiedLink = String(writeTextMock.mock.calls.at(-1)?.[0] ?? "");
    expect(lastCopiedLink).toContain("/trust?q=%40alice");

    const tabDossier = screen.getByTestId("trust-tab-dossier");
    const tabCircle = screen.getByTestId("trust-tab-circle");
    const tabVerifier = screen.getByTestId("trust-tab-verifier");
    expect(tabDossier).not.toHaveAttribute("aria-controls");

    tabDossier.focus();
    fireEvent.keyDown(tabDossier, { key: "ArrowRight" });
    expect(tabCircle).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("trust-panel-circle")).not.toHaveAttribute("hidden");

    // Before Circle evaluation, /create link has no prefill params; amount input uses inputMode="decimal"
    expect(screen.getByTestId("circle-create-cta")).toHaveAttribute("href", "/create");
    expect(screen.getByTestId("circle-bill-total-input")).toHaveAttribute("type", "text");
    expect(screen.getByTestId("circle-bill-total-input")).toHaveAttribute("inputmode", "decimal");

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

    // Smart /create prefill link passes parseCreateUrlPrefill cleanly without auto-submitting
    const prefilledHref = screen.getByTestId("circle-create-cta").getAttribute("href") ?? "";
    expect(prefilledHref).toBe("/create?amount=50&to=%40bob");
    const parsedPrefill = parseCreateUrlPrefill(prefilledHref.split("?")[1] ?? "");
    expect(parsedPrefill.to).toBe("@bob");
    expect(parsedPrefill.amount).toBe("50");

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

  it("supports 4-locale (EN/ES/PT/ID) live switching and auto-evaluates deep-linked Circle Pre-Check params", async () => {
    const mockStandingPayload = {
      address: "0x1111111111111111111111111111111111111111",
      worldHandle: "@samaltman",
      verified: true,
      band: { id: "B1", label: "Starter", humanCapUsdc: 50, guestCapUsdc: 25, hbaCapUsdc: 0 },
      trustScore: {
        score100: 69,
        assurance01: 0.85,
        ci90Halfwidth: 7.2,
        classification: "normal_use",
        classificationLabel: "Normal Wallet Use",
      },
    };
    const mockCirclePayload = evaluateCircleStandingRoster(
      [
        {
          address: "0x1111111111111111111111111111111111111111",
          worldHandle: "@alice",
          score100: 84,
          assurance01: 0.92,
          ci90Halfwidth: 5.5,
          classification: "trusted_established",
          bandId: "B3",
          humanCapUsdc: 1500,
          guestCapUsdc: 300,
          cautions: [],
        },
        {
          address: "0x2222222222222222222222222222222222222222",
          worldHandle: "@bob",
          score100: 80,
          assurance01: 0.88,
          ci90Halfwidth: 6.5,
          classification: "trusted_established",
          bandId: "B2",
          humanCapUsdc: 250,
          guestCapUsdc: 100,
          cautions: [],
        },
      ],
      100,
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init?: RequestInit) => {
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
      }),
    );

    render(
      <TrustDossierStudio
        initialLang="es"
        initialTab="circle"
        initialQuery="@samaltman"
        initialWallets={"@alice\n@bob"}
        initialAmount="100"
      />,
    );

    const studio = screen.getByTestId("trust-dossier-studio");
    expect(studio).toHaveAttribute("lang", "es");
    expect(screen.getByTestId("trust-tab-circle")).toHaveAttribute("aria-selected", "true");

    await waitFor(() => {
      expect(screen.getByTestId("circle-results")).toBeInTheDocument();
    });
    expect(screen.getByTestId("circle-verdict-badge")).toHaveTextContent("Listo Dentro del Rango");
    expect(screen.getByTestId("circle-public-web-link").getAttribute("href")).toContain("lang=es");

    // Switch through PT -> ID -> EN and verify lang attribute + localized verdict labels
    fireEvent.click(screen.getByTestId("trust-lang-pt"));
    expect(studio).toHaveAttribute("lang", "pt");
    expect(screen.getByTestId("circle-verdict-badge")).toHaveTextContent("Pronto Dentro da Faixa");

    fireEvent.click(screen.getByTestId("trust-lang-id"));
    expect(studio).toHaveAttribute("lang", "id");
    expect(screen.getByTestId("circle-verdict-badge")).toHaveTextContent("Siap Dalam Batas Aman");

    fireEvent.click(screen.getByTestId("trust-lang-en"));
    expect(studio).toHaveAttribute("lang", "en");
    expect(screen.getByTestId("circle-verdict-badge")).toHaveTextContent("Ready Within Comfort");
  });

  it("starts with an empty search input when signed out and supports the vitalik.eth preset", async () => {
    const mockVitalikPayload = {
      address: "0xd8da6bf26964af9d7eed9e03e53415d37aa96045",
      verified: false,
      band: { id: "B1", label: "Starter", humanCapUsdc: 50, guestCapUsdc: 25, hbaCapUsdc: 0 },
      trustScore: {
        score100: 48,
        assurance01: 0.72,
        ci90Halfwidth: 8.4,
        classification: "risky_caution",
        classificationLabel: "Caution · Mixed / Public-Sink Activity",
      },
    };
    const fetchMock = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.startsWith("/api/hbs-standing")) {
        return new Response(JSON.stringify(mockVitalikPayload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: "not mocked" }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<TrustDossierStudio />);

    const dossierInput = screen.getByTestId("trust-dossier-input");
    expect(dossierInput).toHaveValue("");
    expect(screen.getByTestId("trust-empty-prompt")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    const presetBtn = screen.getByTestId("trust-preset-baseline");
    expect(presetBtn).toHaveTextContent("vitalik.eth");
    fireEvent.click(presetBtn);

    await waitFor(() => {
      expect(screen.getByTestId("trust-dossier-results")).toBeInTheDocument();
    });
    expect(String(fetchMock.mock.calls[0]?.[0] ?? "")).toContain(
      "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
    );
  });
});

describe("Wave 5 Scientific HCI, Progressive Disclosure, Doherty Session Cache & BigInt Micro-USDC Determinism", () => {
  it("allocates indivisible $100.00 / 3 shares via pure BigInt micro-USDC with 0-cent drift and deterministic rosterRoot rotation", async () => {
    const {
      USDC_MICRO_FACTOR,
      allocateDeterministicMicroShares,
      classifySplitCeremonyTier,
      formatMicroUsdc,
      parseUsdcToMicroBigInt,
    } = await import("@/lib/trustCircleEvaluator");

    expect(parseUsdcToMicroBigInt("100.00")).toBe(BigInt(100) * USDC_MICRO_FACTOR);
    expect(parseUsdcToMicroBigInt("0.01")).toBe(BigInt(10_000));
    expect(formatMicroUsdc(BigInt(33_340_000))).toBe("33.34");
    expect(() => parseUsdcToMicroBigInt("0")).toThrow();
    expect(() => parseUsdcToMicroBigInt("1000001")).toThrow();

    const alloc = allocateDeterministicMicroShares(
      parseUsdcToMicroBigInt("100.00"),
      3,
      "00000002abcdef01",
    );
    expect(alloc.exactSumVerified).toBe(true);
    expect(alloc.remainderCount).toBe(1);
    expect(alloc.rotationStartSlot).toBe(3);
    expect(alloc.sharesFormatted).toEqual(["33.33", "33.33", "33.34"]);
    expect(alloc.sharesMicro.reduce((a, b) => a + b, BigInt(0))).toBe(BigInt(100_000_000));

    expect(classifySplitCeremonyTier(parseUsdcToMicroBigInt("45.00"))).toBe(
      "express_1tap_under_100",
    );
    expect(classifySplitCeremonyTier(parseUsdcToMicroBigInt("150.00"))).toBe(
      "guided_hold_confirm_100_to_499",
    );
    expect(classifySplitCeremonyTier(parseUsdcToMicroBigInt("500.00"))).toBe(
      "macro_milestone_escrow_500_plus",
    );

    const seats: CircleSeatStandingInput[] = [
      {
        address: "0x1111111111111111111111111111111111111111",
        score100: 84,
        assurance01: 0.9,
        ci90Halfwidth: 6,
        classification: "trusted_established",
        bandId: "B3",
        humanCapUsdc: 1500,
        guestCapUsdc: 300,
      },
      {
        address: "0x2222222222222222222222222222222222222222",
        score100: 80,
        assurance01: 0.88,
        ci90Halfwidth: 6.5,
        classification: "trusted_established",
        bandId: "B2",
        humanCapUsdc: 250,
        guestCapUsdc: 100,
      },
      {
        address: "0x3333333333333333333333333333333333333333",
        score100: 78,
        assurance01: 0.85,
        ci90Halfwidth: 7,
        classification: "trusted_established",
        bandId: "B2",
        humanCapUsdc: 250,
        guestCapUsdc: 100,
      },
    ];

    const eval100 = evaluateCircleStandingRoster(seats, "100.00", { issuedAt: 1700000000 });
    expect(eval100.exactAtomicSumVerified).toBe(true);
    expect(eval100.billTotalMicroUsdc).toBe("100000000");
    expect(eval100.seatSharesTotalMicroUsdc).toBe("100000000");
    expect(eval100.remainderAllocatedSeats).toBe(1);
    expect(eval100.ceremonyTier).toBe("guided_hold_confirm_100_to_499");
    expect(eval100.privacyShield).toEqual({
      peerBalancesExposed: false,
      defaultVisibility: "participants_only",
    });
    const sortedShares = eval100.seats.map((s) => s.seatShareExactUsdc).sort();
    expect(sortedShares).toEqual(["33.33", "33.33", "33.34"]);
  });

  it("defaults Group Check bill amount to 50 USDC, wires >=48px Split with Vetted Group CTA, and disables it whenever any seat has V_risk === 0", async () => {
    const { WalletTrustShowcase } = await import("@/components/WalletTrustShowcase");

    const healthyThree = evaluateCircleStandingRoster(
      [
        {
          address: "0x1111111111111111111111111111111111111111",
          worldHandle: "@alice",
          score100: 84,
          assurance01: 0.9,
          ci90Halfwidth: 6,
          classification: "trusted_established",
          bandId: "B3",
          humanCapUsdc: 1500,
          guestCapUsdc: 300,
        },
        {
          address: "0x2222222222222222222222222222222222222222",
          worldHandle: "@bob",
          score100: 80,
          assurance01: 0.88,
          ci90Halfwidth: 6.5,
          classification: "trusted_established",
          bandId: "B2",
          humanCapUsdc: 250,
          guestCapUsdc: 100,
        },
        {
          address: "0x3333333333333333333333333333333333333333",
          worldHandle: "@carol",
          score100: 76,
          assurance01: 0.84,
          ci90Halfwidth: 7,
          classification: "trusted_established",
          bandId: "B2",
          humanCapUsdc: 250,
          guestCapUsdc: 100,
        },
      ],
      "50.00",
      { issuedAt: 1700000000 },
    );

    const vetoedPair = evaluateCircleStandingRoster(
      [
        {
          address: "0x1111111111111111111111111111111111111111",
          score100: 84,
          assurance01: 0.9,
          ci90Halfwidth: 6,
          classification: "trusted_established",
          bandId: "B3",
          humanCapUsdc: 1500,
          guestCapUsdc: 300,
        },
        {
          address: "0x098b716b8aaf21512996dc57eb0615e2383e2f96",
          score100: 0,
          assurance01: 0,
          ci90Halfwidth: 0,
          classification: "quarantined",
          vetoZero: true,
          bandId: "B1",
          humanCapUsdc: 50,
          guestCapUsdc: 25,
        },
      ],
      "80.00",
      { issuedAt: 1700000000 },
    );

    let returnVetoed = false;
    const USERNAME_FIXTURES: Record<string, { username: string; address: string }> = {
      alice: { username: "alice", address: "0x1111111111111111111111111111111111111111" },
      bob: { username: "bob", address: "0x2222222222222222222222222222222222222222" },
      carol: { username: "carol", address: "0x3333333333333333333333333333333333333333" },
      samaltman: { username: "samaltman", address: "0x4444444444444444444444444444444444444444" },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url === "/api/trust-circle") {
          return new Response(JSON.stringify(returnVetoed ? vetoedPair : healthyThree), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        // O1-F2 lockstep: Group Check now resolves @handles through the World
        // username service before the trust-circle POST; serve fixtures for
        // the seeded handles so the auto-run keeps succeeding.
        if (url.startsWith("https://usernames.worldcoin.org/api/v1/")) {
          const handle = decodeURIComponent(url.split("/api/v1/")[1] ?? "").toLowerCase();
          const fixture = USERNAME_FIXTURES[handle];
          if (!fixture) return new Response("not found", { status: 404 });
          return new Response(JSON.stringify(fixture), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify({
            address: "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b",
            worldUsername: null,
            worldHandle: null,
            verified: false,
            band: { id: "B1", label: "Starter", humanCapUsdc: 50, guestCapUsdc: 25 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    render(<WalletTrustShowcase groupSeeds={["@alice", "@bob", "@carol"]} />);

    const amountInput = screen.getByTestId("group-amount-input") as HTMLInputElement;
    expect(amountInput.value).toBe("50");

    // Auto-runs immediately with default "50" without requiring manual input
    await waitFor(() => {
      expect(screen.getByTestId("group-check-result")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("group-check-error")).toBeNull();
    expect(screen.getByTestId("group-penny-determinism")).toHaveTextContent("= $50.00 (0¢ drift)");

    const cleanCta = screen.getByTestId("group-split-cta");
    expect(cleanCta.className).toContain("min-h-[48px]");
    expect(cleanCta).toHaveTextContent("Split with Vetted Group →");
    expect(cleanCta.getAttribute("href")).toContain("/create?to=%40alice%2C%40bob%2C%40carol&amount=50");

    // Quarantined seat (V_risk === 0) disables Split with Vetted Group CTA
    returnVetoed = true;
    fireEvent.change(amountInput, { target: { value: "80.00" } });
    fireEvent.click(screen.getByTestId("group-check-run"));

    await waitFor(() => {
      expect(screen.getByTestId("group-veto-blocked")).toBeInTheDocument();
    });
    const disabledCta = screen.getByTestId("group-split-cta");
    expect(disabledCta).toBeDisabled();
    expect(disabledCta).toHaveAttribute("aria-disabled", "true");
    expect(disabledCta.getAttribute("href")).toBeNull();
  });

  it("O1-F2: Group Check resolves mixed 0x + @handle seats (benchmark map + World username service) and fails loudly on unresolvable handles", async () => {
    const { WalletTrustShowcase } = await import("@/components/WalletTrustShowcase");

    const mixedRoster = evaluateCircleStandingRoster(
      [
        {
          address: "0xd8dA6BF26964AF9D7EEd9E03e53415d37AA96045",
          score100: 84,
          assurance01: 0.9,
          ci90Halfwidth: 6,
          classification: "trusted_established",
          bandId: "B3",
          humanCapUsdc: 1500,
          guestCapUsdc: 300,
        },
        {
          address: "0x4444444444444444444444444444444444444444",
          score100: 80,
          assurance01: 0.88,
          ci90Halfwidth: 6.5,
          classification: "trusted_established",
          bandId: "B2",
          humanCapUsdc: 250,
          guestCapUsdc: 100,
        },
      ],
      "50.00",
      { issuedAt: 1700000000 },
    );

    let serviceHit404 = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url === "/api/trust-circle") {
          return new Response(JSON.stringify(mixedRoster), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (url.startsWith("https://usernames.worldcoin.org/api/v1/")) {
          const handle = decodeURIComponent(url.split("/api/v1/")[1] ?? "").toLowerCase();
          if (handle === "ghost") {
            serviceHit404 = true;
            return new Response("not found", { status: 404 });
          }
          if (handle === "samaltman") {
            return new Response(
              JSON.stringify({ username: "samaltman", address: "0x4444444444444444444444444444444444444444" }),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
        }
        return new Response(
          JSON.stringify({
            address: "0xd8dA6BF26964AF9D7EEd9E03e53415d37AA96045",
            worldUsername: null,
            worldHandle: null,
            verified: false,
            band: { id: "B1", label: "Starter", humanCapUsdc: 50, guestCapUsdc: 25 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    // Mixed input: the benchmark handle resolves from the local map (never
    // touches the service), the World handle resolves through the service —
    // two valid seats, no rejection.
    const first = render(<WalletTrustShowcase groupSeeds={["@vitalik.eth", "@samaltman"]} />);
    await waitFor(() => {
      expect(screen.getByTestId("group-check-result")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("group-check-error")).toBeNull();
    first.unmount();

    // Unresolvable handle fails loudly client-side; service was consulted.
    render(<WalletTrustShowcase groupSeeds={["@ghost", "@samaltman"]} />);
    await waitFor(() => {
      expect(screen.getByTestId("group-check-error")).toHaveTextContent("@ghost");
    });
    expect(serviceHit404).toBe(true);
  });
});

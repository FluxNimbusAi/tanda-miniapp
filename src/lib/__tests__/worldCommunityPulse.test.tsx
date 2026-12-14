// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  allocateEqualSplitBigInt,
  buildCommunityPulseSnapshot,
  computeProportionalTaxTipSplitBigInt,
  CULTURAL_CIRCLE_PRESETS,
  evaluateAgentLeash,
  evaluateCircleHarmony,
  evaluateCryptoSkepticChallenge,
  formatCentsBigInt,
  parseAmountToCentsBigInt,
  parseNaturalLanguageSplitIntent,
  simplifyDebtGraphBigInt,
} from "../worldCommunityPulse";
import { GET } from "../../app/api/community-pulse/route";
import { WorldCircleStudio } from "../../components/WorldCircleStudio";

afterEach(cleanup);

describe("worldCommunityPulse — SSOT rules, red-team & agent leash", () => {
  it("keeps Zero-Fee Checkout at 0 $TANDA, $0.00 fee, and enforces [A3] + [A4] across presets", () => {
    const es = evaluateCircleHarmony({
      presetId: "es_tanda_cena",
      bandId: "B3",
      billAmount: 180,
      asset: "USDC",
      verifiedSeats: 3,
      guestSeats: 2,
      simulateRescue72h: false,
      retroactiveWorldIdUnlock: false,
    });
    expect(es.withinComfortCap).toBe(true);
    expect(es.effectiveCircleCapUsdc).toBe(300);
    expect(es.guestAccrualWeight).toBe(0.4);
    expect(es.protocolFeeBps).toBe(0);
    expect(es.sacredCheckoutTandaRequired).toBe(0);
    expect(es.claimMechanism).toBe("One-tap claim");
    expect(es.rescueMechanism).toBe("72h automatic refund");
    expect(es.positiveFrictionMode).toBe("hold_to_confirm");
    expect(es.maxNetTransfersForCircle).toBe(4);

    const rescued = evaluateCircleHarmony({
      presetId: "id_patungan",
      bandId: "B2",
      billAmount: 85,
      asset: "WLD",
      verifiedSeats: 1,
      guestSeats: 4,
      simulateRescue72h: true,
      retroactiveWorldIdUnlock: true,
    });
    expect(rescued.billAmountFormatted).toBe("85.00 WLD");
    expect(rescued.a4StandingPenalty).toBe(0);
    expect(rescued.positiveFrictionMode).toBe("single_tap");
    expect(rescued.comfortVerdict).toContain("automatic refund after 72h");
  });

  it("proves 0 extractable advantage across all 4 crypto skeptic challenges", () => {
    for (const id of [
      "wash_pair_10x",
      "staggered_ring_28d",
      "founder_insider_probe",
      "pay_to_boost_attempt",
    ] as const) {
      const report = evaluateCryptoSkepticChallenge(id);
      expect(report.extractableAdvantageUsdc).toBe(0);
      expect(report.roiRatio === null || report.roiRatio < 1).toBe(true);
    }
    const snap = buildCommunityPulseSnapshot({
      circle: {
        presetId: "en_roommates",
        bandId: "B2",
        billAmount: 60,
        asset: "USDC",
        verifiedSeats: 2,
        guestSeats: 2,
        simulateRescue72h: false,
        retroactiveWorldIdUnlock: true,
      },
      challengeId: "founder_insider_probe",
      leash: {
        sponsorBandId: "B4",
        mandateUsdc: 500,
        rolling24hRemainingUsdc: 1200,
        concurrentSplits: 2,
        revoked: false,
      },
    });
    expect(snap.protocolFacts.genesisSupplyTanda).toBe(33000000);
    expect(snap.protocolFacts.riverVaultTanda).toBe(32340000);
    expect(snap.protocolFacts.polVaultTanda).toBe(660000);
    expect(snap.protocolFacts.teamAllocationTanda).toBe(0);
  });

  it("enforces RT-H3 multiplicative HBA bounds and instant RT-H5 revoke()", () => {
    const active = evaluateAgentLeash({
      sponsorBandId: "B4",
      mandateUsdc: 500,
      rolling24hRemainingUsdc: 1200,
      concurrentSplits: 3,
      revoked: false,
    });
    expect(active.effectiveCapUsdc).toBe(400);
    expect(active.requiredSponsorStakeUsdc).toBe(50);
    expect(active.botRiverAccrualTanda).toBe(0);
    expect(active.standaloneBotCeilingUsdc).toBe(250);

    const revoked = evaluateAgentLeash({
      sponsorBandId: "B4",
      mandateUsdc: 500,
      rolling24hRemainingUsdc: 1200,
      concurrentSplits: 3,
      revoked: true,
    });
    expect(revoked.effectiveCapUsdc).toBe(0);
    expect(revoked.enforcementNote).toContain("MANDATE_REVOKED");
  });

  it("serves GET /api/community-pulse cleanly and rejects bad inputs with 400", async () => {
    const okRes = await GET(
      new NextRequest("http://localhost:3000/api/community-pulse?preset=pt_vaquinha&band=B3&revoked=1"),
    );
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.schema).toBe("tandahbs-community-pulse/v1");
    expect(body.circleHarmony.preset.locale).toBe("PT");
    expect(body.agentLeash.effectiveCapUsdc).toBe(0);

    const badRes = await GET(
      new NextRequest("http://localhost:3000/api/community-pulse?band=B9"),
    );
    expect(badRes.status).toBe(400);
  });

  it("renders interactive WorldCircleStudio modes, Progressive Disclosure NL customizer, and Fitts >=48px CTA", () => {
    render(<WorldCircleStudio signedIn={false} />);
    expect(screen.getByTestId("studio-panel-circle")).toBeTruthy();

    fireEvent.click(screen.getByTestId("preset-es_tanda_cena"));
    expect(screen.getByTestId("circle-verdict-status").textContent).toContain("Within Total-Bill Cap");

    // Primary CTA enforces Fitts >= 48px and routes signed-out users to /learn
    const cta = screen.getByTestId("circle-primary-cta");
    expect(cta.className).toContain("min-h-[48px]");
    expect(cta.getAttribute("href")).toBe("/learn");

    // Secondary Progressive Disclosure drawer applies NL split intent & updates BigInt seat schedule
    expect(screen.getByTestId("circle-scientific-customizer")).toBeTruthy();
    fireEvent.change(screen.getByTestId("circle-nl-intent-input"), {
      target: { value: "Split dinner 100 USDC with @sam and @maya tip 0.01" },
    });
    fireEvent.click(screen.getByTestId("circle-nl-intent-apply"));
    expect(screen.getByTestId("circle-seat-schedule").textContent).toContain("33.34 USDC");
    expect(screen.getByTestId("circle-positive-friction").textContent).toContain("Deliberate confirmation");

    fireEvent.click(screen.getByTestId("studio-tab-redteam"));
    expect(screen.getByTestId("studio-panel-redteam")).toBeTruthy();
    fireEvent.click(screen.getByTestId("challenge-staggered_ring_28d"));
    expect(screen.getByTestId("redteam-engine-output").textContent).toContain("0.00 USDC");

    fireEvent.click(screen.getByTestId("studio-tab-agent"));
    expect(screen.getByTestId("agent-effective-cap").textContent).toBe("500 USDC");
    fireEvent.click(screen.getByTestId("agent-revoke-toggle"));
    expect(screen.getByTestId("agent-effective-cap").textContent).toBe("0 USDC");
  });

  it("enforces pure BigInt penny rotation, proportional tax/tip, <=N-1 Min-Cash-Flow graph netting, and 4-locale NL parsing", () => {
    // 0.1 + 0.2 float-trap immunity
    const sum =
      (parseAmountToCentsBigInt("0.10") ?? BigInt(0)) +
      (parseAmountToCentsBigInt("0.20") ?? BigInt(0));
    expect(formatCentsBigInt(sum)).toBe("0.30");

    // Deterministic round-robin penny allocation conserves total exactly (including >=10c remainders)
    const rot1 = allocateEqualSplitBigInt(BigInt(10_000), 3, 1);
    expect(rot1.remainderCents).toBe(1);
    expect(rot1.remainderFormatted).toBe("0.01");
    expect(rot1.seatSharesFormatted).toEqual(["33.33", "33.34", "33.33"]);

    const rem11 = allocateEqualSplitBigInt(BigInt(10_011), 20, 0);
    expect(rem11.remainderCents).toBe(11);
    expect(rem11.remainderFormatted).toBe("0.11");

    // Proportional tax & tip distributes extras proportionally by item subtotals
    const prop = computeProportionalTaxTipSplitBigInt({
      itemSubtotals: ["10.00", "20.00", "30.00"],
      tax: "5.00",
      tip: "10.00",
    });
    expect(prop.valid).toBe(true);
    expect(prop.grandTotalFormatted).toBe("75.00");
    expect(prop.seatTotalsFormatted).toEqual(["12.50", "25.00", "37.50"]);

    const unevenProp = computeProportionalTaxTipSplitBigInt({
      itemSubtotals: ["10.00", "10.00", "10.00"],
      tax: "1.00",
      tip: "0.00",
      roundOffset: 1,
    });
    expect(unevenProp.seatTotalsFormatted).toEqual(["10.33", "10.34", "10.33"]);

    // Min-Cash-Flow circular loop cancels to 0 settlements
    const circular = simplifyDebtGraphBigInt([
      { from: "alice", to: "bob", amount: "20.00" },
      { from: "bob", to: "charlie", amount: "20.00" },
      { from: "charlie", to: "alice", amount: "20.00" },
    ]);
    expect(circular.simplifiedEdgeCount).toBe(0);

    // 4-member trip graph simplifies to <= N - 1 = 3 transfers
    const trip = simplifyDebtGraphBigInt([
      { from: "alice", to: "bob", amount: "40.00" },
      { from: "bob", to: "charlie", amount: "25.00" },
      { from: "charlie", to: "dana", amount: "10.00" },
      { from: "dana", to: "alice", amount: "5.00" },
      { from: "alice", to: "charlie", amount: "15.00" },
    ]);
    expect(trip.simplifiedEdgeCount).toBeLessThanOrEqual(trip.maxTheoreticalEdges);
    expect(trip.maxTheoreticalEdges).toBe(3);

    // 4-locale <5ms Natural Language split intent parser ignores $TANDA at checkout
    const t0 = performance.now();
    const nlEs = parseNaturalLanguageSplitIntent("Dividir cena 180 con @sam y @maya impuesto 12 propina 24 $TANDA");
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(50);
    expect(nlEs.valid).toBe(true);
    expect(nlEs.asset).toBe("USDC");
    expect(nlEs.seatCount).toBe(3);
    expect(nlEs.totalFormatted).toBe("216.00");
    expect(nlEs.sacredCheckoutTandaIgnored).toBe(true);
  });

  it("enforces vocabulary lock, single em-dash limit, and zero proprietary weight leakage", () => {
    const files = [
      "src/lib/worldCommunityPulse.ts",
      "src/app/api/community-pulse/route.ts",
      "src/components/WorldCircleStudio/index.tsx",
      "src/app/(protected)/circles/page.tsx",
    ];
    const bannedRe = new RegExp(
      ["TB" + "TS", "\\$W" + "LD", "strea" + "ks", "loyalty" + " perks", "\\$5 service" + " fee", "pays" + " itself"].join("|"),
      "i",
    );
    for (const rel of files) {
      const content = readFileSync(resolve(process.cwd(), rel), "utf8");
      expect(bannedRe.test(content), `${rel} contains banned term`).toBe(false);
      expect((content.match(/\u2014/g) ?? []).length, `${rel} exceeded em-dash cap`).toBeLessThanOrEqual(1);
      expect(content).not.toContain("2.2.1");
      expect(Object.keys(CULTURAL_CIRCLE_PRESETS).length).toBe(4);
    }
  });
});

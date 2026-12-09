// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/try",
}));
vi.mock("@/lib/signInIntent", () => ({
  signInAtIntent: vi.fn(async () => {}),
}));

import {
  evaluateCeKaizenSubmission,
  getCeKaizenDigest,
  resetCeKaizenForTests,
} from "@/lib/ceKaizenAirlock";
import { AdventureJourney } from "@/components/AdventureJourney";
import { HbsContributionLab } from "@/components/AdventureJourney/HbsContributionLab";

afterEach(() => {
  cleanup();
  resetCeKaizenForTests();
  nav.push.mockReset();
  try {
    window.localStorage?.clear();
  } catch {
    /* ignore storage cleanup failures */
  }
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Wave 2 HbsContributionLab & hbs-progression CE Kaizen Airlock", () => {
  it("records hbs-progression submissions, tracks simulatedHbsGrowth in hbsSimCount, and exposes KZ-SHIPPED-06", () => {
    resetCeKaizenForTests();

    const evalRes = evaluateCeKaizenSubmission(
      {
        track: "epic",
        persona: "everyday",
        reaction: "idea",
        focusStep: 2,
        frictionTopic: "hbs-progression",
        locale: "en",
        handle: "@wave2tester",
        note: "Explain B1 to B5 comfort cap growth right inside the HBS lab simulator.",
        interaction: {
          stepsVisited: 2,
          chaptersVisited: 1,
          testedRescue: false,
          testedBoss: false,
          checkedPeer: false,
          simulatedHbsGrowth: true,
          personaSwitches: 0,
          dwellBucket: "engaged",
        },
      },
      { callerKey: "198.51.100.88" },
    );

    expect(evalRes.ok).toBe(true);
    expect(evalRes.status).toBe(200);
    if (!evalRes.ok) return;

    expect(evalRes.record.frictionTopic).toBe("hbs-progression");
    expect(evalRes.record.interaction.simulatedHbsGrowth).toBe(true);
    expect(evalRes.record.immediateHbsPoints).toBe(0);
    expect(evalRes.record.untrustedDataOnly).toBe(true);

    const digest = getCeKaizenDigest();
    expect(digest.totals.submissions).toBe(1);
    expect(digest.totals.hbsSimCount).toBe(1);
    expect(digest.hotspots.byTopic["hbs-progression"]).toBe(1);
    expect(digest.symbioticKaizenQueue).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "hbs-progression",
          frictionCount: 1,
          targetAppSurface: "/profile, HbsTrustCard & /try HbsContributionLab",
        }),
      ]),
    );
    expect(digest.shippedLoops.some((loop) => loop.id === "KZ-SHIPPED-06")).toBe(true);
  });

  it("simulates B1-B5 actor classes, [A4] zero-penalty rescue, on-demand live queue, and passport copy without mounting extra SVGs", async () => {
    const fetchMock = vi.fn(async (input: unknown) => {
      if (String(input).includes("/api/ce-kaizen")) {
        return new Response(
          JSON.stringify({
            totals: {
              submissions: 4,
              prEligibleCount: 2,
              hbsSimCount: 3,
            },
            symbioticKaizenQueue: [
              {
                key: "hbs-progression",
                frictionCount: 2,
                targetAppSurface: "/try HbsContributionLab & /create Comfort Cap",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const copiedTexts: string[] = [];
    const writeText = vi.fn(async (text: string) => {
      copiedTexts.push(text);
    });
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const onSimulatedGrowth = vi.fn();
    const onJumpToKaizenIdea = vi.fn();

    render(
      <HbsContributionLab
        locale="en"
        savedReceipts={[
          {
            receiptId: "KZ-20261208-IDEA-BEEF01",
            reaction: "idea",
            persona: "everyday",
            createdAtIso: "2026-12-08T19:00:00.000Z",
            eligibility: "eligible_on_merged_kaizen_pr",
          },
        ]}
        onSimulatedGrowth={onSimulatedGrowth}
        onJumpToKaizenIdea={onJumpToKaizenIdea}
      />,
    );

    const labRoot = screen.getByTestId("cyoa-hbs-growth-lab");
    expect(labRoot.querySelectorAll("svg")).toHaveLength(0);
    // Do not auto-fetch /api/ce-kaizen on mount
    expect(fetchMock).not.toHaveBeenCalled();

    // Progressive split simulation from B1 ($50) to B2 ($250)
    const readout = screen.getByTestId("cyoa-hbs-readout");
    expect(readout).toHaveTextContent("B1 · first trust");
    expect(readout).toHaveTextContent("Comfort Cap: $50 USDC");

    fireEvent.click(screen.getByTestId("cyoa-hbs-add-split"));
    fireEvent.click(screen.getByTestId("cyoa-hbs-add-split"));
    fireEvent.click(screen.getByTestId("cyoa-hbs-add-split"));
    expect(onSimulatedGrowth).toHaveBeenCalledTimes(3);
    expect(readout).toHaveTextContent("B2 · steady hands");
    expect(readout).toHaveTextContent("Comfort Cap: $250 USDC");

    // Actor class caps at B5
    fireEvent.click(screen.getByTestId("cyoa-hbs-preset-B5"));
    expect(readout).toHaveTextContent("Comfort Cap: $15,000 USDC");

    fireEvent.click(screen.getByTestId("cyoa-hbs-actor-guest_bistander"));
    expect(readout).toHaveTextContent("Comfort Cap: $500 USDC");

    fireEvent.click(screen.getByTestId("cyoa-hbs-actor-hba_sponsored"));
    expect(readout).toHaveTextContent("Comfort Cap: $2,500 USDC");

    fireEvent.click(screen.getByTestId("cyoa-hbs-actor-standalone_bot"));
    expect(readout).toHaveTextContent("Comfort Cap: $250 USDC");
    expect(screen.getByTestId("cyoa-hbs-next-band")).toHaveTextContent("$250 USDC (B2)");

    // [A4] 72h self-rescue immunity proof
    fireEvent.click(screen.getByTestId("cyoa-hbs-test-a4"));
    const a4Proof = screen.getByTestId("cyoa-hbs-a4-proof");
    expect(a4Proof).toHaveTextContent("[A4] Zero-Penalty Exit Verified: 1 self-rescue refund(s)");
    expect(a4Proof).toHaveTextContent("$0 standing penalty");
    expect(a4Proof).toHaveTextContent("0 epoch penalty");

    // 4 contribution lanes + jump callback
    expect(screen.getByTestId("cyoa-contrib-split-cta")).toHaveAttribute(
      "href",
      "/create?preset=micro",
    );
    expect(screen.getByTestId("cyoa-contrib-steward-cta")).toHaveAttribute("href", "/bills");
    expect(screen.getByTestId("cyoa-contrib-portal-cta")).toHaveAttribute(
      "href",
      "https://fluxnimbusai.com/tandabill/rewards/#contribute",
    );
    fireEvent.click(screen.getByTestId("cyoa-launch-kaizen-idea"));
    expect(onJumpToKaizenIdea).toHaveBeenCalledWith("hbs-progression");

    // On-demand live Kaizen hotspot queue fetch
    fireEvent.click(screen.getByTestId("cyoa-load-live-queue"));
    const queueSummary = await screen.findByTestId("cyoa-live-queue-summary");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(queueSummary).toHaveTextContent("4 pulses · 2 PR-eligible · 3 HBS sims");
    expect(queueSummary).toHaveTextContent("hbs-progression (2) -> /try HbsContributionLab & /create Comfort Cap");

    // Contribution Passport clipboard copy
    fireEvent.click(screen.getByTestId("cyoa-copy-receipt-proof"));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(copiedTexts[0]).toContain("KZ-20261208-IDEA-BEEF01");
    expect(screen.getByTestId("cyoa-passport-copy-status")).toHaveTextContent(
      "Copied passport proof (KZ-20261208-IDEA-BEEF01) to clipboard.",
    );
  });

  it("wires HbsContributionLab into AdventureJourney, focuses Kaizen idea box on hbs-progression, and sends simulatedHbsGrowth on submit", async () => {
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      if (String(input).includes("/api/ce-kaizen") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            ok: true,
            status: 200,
            deduped: false,
            record: {
              receiptId: "KZ-20261208-IDEA-HBS007",
              evidenceSha256: "d".repeat(64),
              immediateHbsPoints: 0,
              stewardshipEligibility: "eligible_on_merged_kaizen_pr",
              createdAtIso: "2026-12-08T19:15:00.000Z",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<AdventureJourney signedIn userHandle="vpgwave2" />);

    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("cyoa-hbs-preset-B3"));
    expect(screen.getByTestId("cyoa-hbs-readout")).toHaveTextContent("Comfort Cap: $1,500 USDC");

    const detailsBox = screen.getByTestId("kaizen-feedback-box") as HTMLDetailsElement;
    expect(detailsBox.open).toBe(false);

    fireEvent.click(screen.getByTestId("cyoa-launch-kaizen-idea"));
    expect(detailsBox.open).toBe(true);
    expect(screen.getByTestId("kaizen-react-idea")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("kaizen-topic-hbs-progression")).toHaveAttribute("aria-pressed", "true");
    expect(document.activeElement).toBe(screen.getByTestId("kaizen-note-input"));

    fireEvent.change(screen.getByTestId("kaizen-note-input"), {
      target: { value: "Show my next B3 clean epoch countdown directly on the /create card." },
    });
    fireEvent.click(screen.getByTestId("kaizen-submit-direct"));

    const copyBtn = await screen.findByTestId("cyoa-copy-receipt-proof");
    expect(copyBtn).toHaveTextContent("KZ-20261208-IDEA-HBS007");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, reqInit] = fetchMock.mock.calls[0] as [unknown, RequestInit];
    const body = JSON.parse(String(reqInit.body));
    expect(body.frictionTopic).toBe("hbs-progression");
    expect(body.interaction.simulatedHbsGrowth).toBe(true);
  });
});

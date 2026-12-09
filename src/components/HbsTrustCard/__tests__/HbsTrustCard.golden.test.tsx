// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { CONFIG } from "@/lib/config";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("HbsTrustCard golden UI [TandaHBS v0.3]", () => {
  it("renders Verified Human B1 cold start ($50) cleanly on /profile when verified", () => {
    render(<HbsTrustCard variant="profile" verified />);
    const root = screen.getByTestId("hbs-trust-card-profile");
    expect(root.tagName).toBe("ARTICLE");
    expect(screen.getByTestId("hbs-active-band").textContent).toContain("B1 · first trust · up to $50 USDC");
  });

  it("defaults signed-out /profile users to calm B1 first trust ($25) with zero-judgment $500 ceiling explanation", () => {
    render(<HbsTrustCard variant="profile" verified={false} />);
    expect(screen.getByTestId("hbs-active-band").textContent).toContain("B1 · first trust · up to $25 USDC");
    expect(screen.getByTestId("hbs-class-summary").textContent).toContain("zero judgment and equal escrow safety");
    expect(screen.getByTestId("hbs-class-summary").textContent).toContain("$500 USDC");
  });

  it("mounts clean on /create variant and displays PSTI + A4 refundExpired zero-penalty guarantee", () => {
    render(<HbsTrustCard variant="create" billTotalUsdc={40} initialClass="verified_human" />);
    expect(screen.getByTestId("hbs-trust-card-create")).toBeInTheDocument();
    expect(screen.getByTestId("hbs-comfort-line").textContent).toContain("Within B1");
    expect(screen.getByTestId("hbs-a4-safety").textContent).toContain("refundExpired()");
    expect(screen.getByTestId("hbs-a4-safety").textContent).toContain("zero TandaHBS penalty");
  });

  it("switches to Bounded HBA and drops effective cap to $0 immediately on revoke toggle", () => {
    render(<HbsTrustCard variant="create" verified />);
    fireEvent.click(screen.getByTestId("hbs-class-hba"));
    expect(screen.getByTestId("hbs-active-band").textContent).toContain("up to $150 USDC");

    fireEvent.click(screen.getByTestId("hbs-hba-revoke-toggle"));
    expect(screen.getByTestId("hbs-active-band").textContent).toContain("up to $0 USDC");
  });

  it("exposes B1..B5 canonical band table inside collapsible native <details>", () => {
    render(<HbsTrustCard variant="profile" verified />);
    const details = screen.getByTestId("hbs-band-details");
    expect(details.tagName).toBe("DETAILS");
    const text = details.textContent ?? "";
    expect(text).toContain("15,000");
    expect(text).toContain("25");
    expect(text).toContain("300");
    expect(text).toContain("500");
    expect(text).toContain("2,500");
    expect(text).toContain("250 USDC");
  });

  it("never renders retired naming or forbidden yield phrasing", () => {
    render(<HbsTrustCard variant="profile" verified />);
    const text = screen.getByTestId("hbs-trust-card-profile").textContent ?? "";
    expect(text).toContain("TandaHBS");
    const banned = new RegExp(["TB" + "TS", "\\$WL" + "D", "APY", "passive income", "stre" + "aks", "loyalty" + " perks"].join("|"), "i");
    expect(text).not.toMatch(banned);
  });

  it("surfaces a Contributions Portal CTA in the next-steps view (FB-20261209-UX-246F00)", () => {
    render(<HbsTrustCard variant="profile" verified />);
    const cta = screen.getByTestId("hbs-contributions-portal-link");
    expect(cta.tagName).toBe("A");
    expect(cta).toHaveAttribute("href", CONFIG.rewardsGuideUrl);
    expect(cta).toHaveAttribute("target", "_blank");
    expect(cta.textContent).toContain("Contributions Portal");
  });

  it("starts signed-out /create cold start truthfully at B1 first trust ($25 Guest) rather than B4", () => {
    render(<HbsTrustCard variant="create" verified={false} />);
    expect(screen.getByTestId("hbs-active-band").textContent).toContain("B1 · first trust · up to $25 USDC");
  });

  it("renders subject classification badge, caution indicators, and syncs guest band on vitalik.eth lookup", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
        verified: false,
        band: { id: "B1", label: "first trust", maxUsdc: 25 },
        metrics: {
          settledBills: 0,
          distinctCounterparties: 0,
          refundedSelfRescues: 0,
        },
        pillars: [
          { id: "settlement", label: "Settlement Track Record", score: 28, detail: "0 bills" },
        ],
        trustScore: {
          score100: 28,
          classification: "risky_caution",
          classificationLabel: "Caution",
        },
        cautionIndicators: [
          {
            id: "eip7702_delegation",
            severity: "high",
            label: "External EOA Delegation Code Detected",
            detail: "Active delegation code detected.",
          },
          {
            id: "public_sink_low_poh_usage",
            severity: "medium",
            label: "Public Token Sink · Zero Personal PoH Usage",
            detail: "Zero personal Chain-480 transfers.",
          },
        ],
      }),
    } as unknown as Response);

    try {
      render(<HbsTrustCard variant="profile" verified />);
      const btn = screen.getByRole("button", { name: /Caution · vitalik\.eth/i });
      fireEvent.click(btn);

      await waitFor(() => {
        expect(screen.getByTestId("hbs-classification-badge").textContent).toContain("Caution");
      });
      const indicators = screen.getByTestId("hbs-caution-indicators");
      expect(indicators.textContent).toContain("External EOA Delegation Code Detected");
      expect(indicators.textContent).toContain("Public Token Sink · Zero Personal PoH Usage");
      expect(screen.getByTestId("hbs-active-band").textContent).toContain("up to $25 USDC");
    } finally {
      fetchMock.mockRestore();
    }
  });
});

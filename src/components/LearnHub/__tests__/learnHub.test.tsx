// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/learn",
}));

import { LearnHub, formatExactLearnSplit } from "@/components/LearnHub";

beforeEach(() => {
  nav.push.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("LearnHub Scientific HCI, BigInt Math & Calibrated Web3 UX", () => {
  it("applies /try query-param preselection (initialRole, initialPillar) and highlights active locale guide", () => {
    render(
      <LearnHub
        lang="es"
        initialLocale="es"
        initialRole="agent"
        initialPillar={1}
      />,
    );

    expect(screen.getByTestId("learn-hub")).toHaveAttribute("data-lang", "es");
    expect(screen.getByTestId("learn-role-agent")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("learn-pillar-hbs")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("learn-pillar-panel")).toHaveTextContent("TandaHBS Trust");

    const guidesDrawer = screen.getByTestId("learn-drawer-guides");
    const activeRow = guidesDrawer.querySelector('[data-active-locale="true"]');
    expect(activeRow).not.toBeNull();
    expect(activeRow?.textContent).toContain("ES");
  });

  it("computes integer-only BigInt split previews without floating-point rounding drift", () => {
    const s50x4 = formatExactLearnSplit(50, 4);
    expect(s50x4.exact).toBe(true);
    expect(s50x4.sumVerified).toBe(true);
    expect(s50x4.summary).toBe("$12.50 each · exact split");

    const s20x3 = formatExactLearnSplit(20, 3);
    expect(s20x3.exact).toBe(false);
    expect(s20x3.sumVerified).toBe(true);
    expect(s20x3.summary).toBe(
      "Seats 1 to 2: $6.67 · Seat 3: $6.66 · exact $20.00 sum, zero rounding drift",
    );

    const s100x3 = formatExactLearnSplit(100, 3);
    expect(s100x3.exact).toBe(false);
    expect(s100x3.sumVerified).toBe(true);
    expect(s100x3.summary).toBe(
      "Seat 1: $33.33 · Seats 2 to 3: $33.33 · exact $100.00 sum, zero rounding drift",
    );

    const s500x3 = formatExactLearnSplit(500, 3);
    expect(s500x3.exact).toBe(false);
    expect(s500x3.sumVerified).toBe(true);
    expect(s500x3.summary).toBe(
      "Seats 1 to 2: $166.67 · Seat 3: $166.66 · exact $500.00 sum, zero rounding drift",
    );

    const s500x4 = formatExactLearnSplit(500, 4);
    expect(s500x4.exact).toBe(true);
    expect(s500x4.sumVerified).toBe(true);
    expect(s500x4.summary).toBe("$125.00 each · exact split");
  });

  it("toggles presets, seats, scenarios, and pillars while keeping 48px primary CTA routing to /create", () => {
    render(<LearnHub lang="en" initialLocale="en" />);

    expect(screen.getByTestId("learn-split-exact")).toHaveTextContent(
      "Seats 1 to 2: $6.67 · Seat 3: $6.66",
    );

    fireEvent.click(screen.getByTestId("learn-role-freelance"));
    fireEvent.click(screen.getByTestId("learn-scenario-ghosts"));
    fireEvent.click(screen.getByTestId("learn-preset-100"));
    fireEvent.click(screen.getByTestId("learn-seats-4"));

    expect(screen.getByTestId("learn-split-exact")).toHaveTextContent(
      "$25.00 each · exact split",
    );
    expect(screen.getByTestId("learn-walkthrough")).toHaveTextContent("72h self-rescue");
    expect(screen.getByTestId("learn-walkthrough")).toHaveTextContent(
      "0-penalty 72h refund receipt: standing stays intact.",
    );

    fireEvent.click(screen.getByTestId("learn-pillar-save"));
    expect(screen.getByTestId("learn-pillar-panel")).toHaveTextContent("TandaSave");

    const cta = screen.getByTestId("learn-try-split");
    expect(cta.className).toContain("min-h-[48px]");
    fireEvent.click(cta);
    expect(nav.push).toHaveBeenCalledWith("/create?amount=100");
  });

  it("preserves non-EN lang query param when routing to /create", () => {
    render(<LearnHub lang="es" initialLocale="es" />);
    fireEvent.click(screen.getByTestId("learn-preset-50"));
    fireEvent.click(screen.getByTestId("learn-try-split"));
    expect(nav.push).toHaveBeenCalledWith("/create?amount=50&lang=es");
  });

  it("progressive-discloses 1.2s Hold-to-Confirm friction only on $500+ splits and resets on preset switch", () => {
    vi.useFakeTimers();
    render(<LearnHub lang="en" initialLocale="en" />);

    expect(screen.queryByTestId("learn-hold-rehearsal")).toBeNull();
    fireEvent.click(screen.getByTestId("learn-preset-20"));
    expect(screen.queryByTestId("learn-hold-rehearsal")).toBeNull();
    fireEvent.click(screen.getByTestId("learn-preset-100"));
    expect(screen.queryByTestId("learn-hold-rehearsal")).toBeNull();

    fireEvent.click(screen.getByTestId("learn-preset-500"));
    const holdBtn = screen.getByTestId("learn-hold-rehearsal");
    expect(holdBtn).toBeInTheDocument();
    expect(screen.queryByTestId("learn-hold-confirmed")).toBeNull();

    // Early release cancels hold cleanly without confirming.
    fireEvent.pointerDown(holdBtn);
    act(() => {
      vi.advanceTimersByTime(450);
    });
    fireEvent.pointerUp(holdBtn);
    expect(screen.queryByTestId("learn-hold-confirmed")).toBeNull();

    // Full 1200ms hold confirms protected split.
    fireEvent.pointerDown(holdBtn);
    act(() => {
      vi.advanceTimersByTime(1250);
    });
    expect(screen.getByTestId("learn-hold-confirmed")).toHaveTextContent(
      "Confirmed $500 split safely",
    );

    // Switching back to $20 hides and resets confirmation state.
    fireEvent.click(screen.getByTestId("learn-preset-20"));
    expect(screen.queryByTestId("learn-hold-rehearsal")).toBeNull();
    fireEvent.click(screen.getByTestId("learn-preset-500"));
    expect(screen.queryByTestId("learn-hold-confirmed")).toBeNull();
  });

  it("enforces Invisible-Chain copy, SSOT rules, and zero inline SVGs across LearnHub", () => {
    const { container } = render(<LearnHub lang="en" initialLocale="en" />);
    expect(container.querySelectorAll("svg").length).toBe(0);

    for (const pillarId of ["escrow", "hbs", "save", "tanda"] as const) {
      fireEvent.click(screen.getByTestId(`learn-pillar-${pillarId}`));
      const text = screen.getByTestId("learn-hub").textContent ?? "";
      expect(text).not.toMatch(
        /\b(gas|gwei|nonce|seed phrases?|rpc|smart contracts?|revert|MVP)\b/i,
      );
      expect(text).not.toMatch(/\$WLD|TBTS|\bloyalty perks\b|\bstreaks\b/i);
      expect(text).not.toMatch(/0x[0-9a-fA-F]{6,}/);
    }
  });
});

// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "unauthenticated", data: null }),
  SessionContext: React.createContext(null),
}));

vi.mock("@/lib/useVaultRates", () => ({
  useVaultRates: () => ({
    rates: { usdcNetApy: 0.0736, wldNetApy: 0.0142, asOf: "2026-12-23T04:00:00.000Z" },
  }),
}));

vi.mock("@/lib/useSavePositions", () => ({
  useSavePositions: () => ({ positions: null, refetch: vi.fn() }),
}));

vi.mock("@/lib/saveMode", () => ({
  isSaveWritesLive: () => false,
}));

import { V3SaveInstrument } from "@/components/ReserveDesk/V3SaveInstrument";

describe("V3SaveInstrument Card 1 non-custodial Morpho risk banner", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders unclipped third-party protocol risk disclosure inside Card 1 without banned copy", () => {
    render(<V3SaveInstrument />);
    const card1 = screen.getByTestId("save-live-rate-card");
    const banner = within(card1).getByTestId("save-card1-risk-banner");
    const text = banner.textContent ?? "";

    expect(text).toMatch(/Morpho Re7/i);
    expect(text).toMatch(/third-party protocol risk/i);
    expect(text).toMatch(/never holds user principal/i);
    expect(text).not.toMatch(/\bAPY\b/i);
    expect(text).not.toMatch(/[\u2013\u2014]|\s-\s|--/);
    expect(text).not.toMatch(/\b(enclave|spline|unlock|seamless)\b/i);
  });
});

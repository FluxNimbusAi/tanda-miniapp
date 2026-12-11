// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AdventureJourney } from "@/components/AdventureJourney";
import { WelcomeConciergeView } from "@/components/WelcomeConciergeView";
import { UserConciergeCard } from "@/components/UserConciergeCard";
import { WorldCircleStudio } from "@/components/WorldCircleStudio";
import { HowItWorks } from "@/components/Home/HowItWorks";

afterEach(cleanup);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/try",
}));

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("VPGVD Wave 107 44px disclosures, /try fold drawer, unclipped 2x3 concierge grid & /circles containment", () => {
  it("collapses /try steppedScreens preamble into cyoa-context-drawer and localizes track + 3-step pills across ES/PT/ID", () => {
    render(<AdventureJourney defaultOpen steppedScreens />);

    const drawer = screen.getByTestId("cyoa-context-drawer") as HTMLDetailsElement;
    expect(drawer.open).toBe(false);
    expect(screen.getByTestId("ce-progress-strip").className).toContain("min-h-[44px]");
    expect(screen.getByTestId("track-quick").textContent).toContain("Show Me More");
    expect(screen.getByTestId("cyoa-step-btn-1").textContent).toBe("1 · Character");

    for (const loc of ["en", "es", "pt", "id"]) {
      const btn = screen.getByTestId(`cyoa-locale-${loc}`);
      expect(btn.getAttribute("aria-label") ?? "").toContain(btn.textContent ?? "");
    }

    fireEvent.click(screen.getByTestId("cyoa-locale-id"));
    expect(screen.getByTestId("track-quick").textContent).toContain("Jelajahi 60d");
    expect(screen.getByTestId("cyoa-step-btn-1").textContent).toBe("1 · Peran");
    expect(screen.getByTestId("cyoa-step-btn-2").textContent).toBe("2 · Misi");
    expect(screen.getByTestId("cyoa-step-btn-3").textContent).toBe("3 · Simulasi");
  });

  it("enforces 44x44px Welcome locale buttons and 44px Door-2 sample chips", () => {
    render(
      <WelcomeConciergeView
        door="both"
        who={null}
        lang="pt"
        signedIn={false}
        userHandle={null}
        walletAddress={null}
      />,
    );

    for (const loc of ["en", "es", "pt", "id"]) {
      const cls = screen.getByTestId(`welcome-lang-${loc}`).className;
      expect(cls).toContain("min-h-[44px]");
      expect(cls).toContain("min-w-[44px]");
    }
    expect(screen.getByTestId("welcome-sample-chip-settled").className).toContain("min-h-[44px]");
    expect(screen.getByTestId("welcome-sample-chip-alice").className).toContain("min-h-[44px]");
  });

  it("renders UserConciergeCard 6-stage lifecycle rail as an unclipped grid-cols-3 and keeps reset control >=44px", () => {
    render(<UserConciergeCard variant="profile" initialLocale="pt" />);

    const step4 = screen.getByTestId("concierge-stage-step-4");
    expect(step4.parentElement?.className).toContain("grid-cols-3");
    expect(step4.parentElement?.className).not.toContain("overflow-x-auto");

    fireEvent.click(step4);
    expect(screen.getByTestId("concierge-reset-preview").className).toContain("min-h-[44px]");
  });

  it("renders WorldCircleStudio cultural presets in a 2x2 grid and enforces 44px disclosure summaries on /circles and Home HowItWorks", () => {
    const { container } = render(
      <>
        <WorldCircleStudio signedIn={false} walletAddress={null} />
        <HowItWorks />
      </>,
    );

    const presetEn = screen.getByTestId("preset-en_roommates");
    expect(presetEn.parentElement?.className).toContain("grid-cols-2");

    const summaries = Array.from(container.querySelectorAll("summary"));
    expect(summaries.length).toBeGreaterThanOrEqual(6);
    for (const s of summaries) {
      expect(s.className).toContain("min-h-[44px]");
    }
  });

  it("enforces >=44x44px touch targets on /create token/quick controls and /bill/[address] open-tandabill", () => {
    const createSrc = readFileSync(
      resolve(process.cwd(), "src/components/CreateBillForm/index.tsx"),
      "utf8",
    );
    expect(createSrc).not.toContain("min-h-[36px]");
    expect(createSrc).toContain("min-h-[44px] min-w-[64px]");
    expect(createSrc).toContain("min-h-[44px] min-w-[44px]");

    const globalsSrc = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
    expect(globalsSrc).toMatch(/create-quick-chips[\s\S]*min-height:\s*44px;\s*min-width:\s*44px;/);

    const billAddrSrc = readFileSync(
      resolve(process.cwd(), "src/app/bill/[address]/page.tsx"),
      "utf8",
    );
    expect(billAddrSrc).toMatch(/open-tandabill[\s\S]*min-h-\[44px\]/);
  });
});

// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const BANNED_DASH_RE = /[\u2013\u2014]|\s-\s|--/;
const QUARANTINED_ADDR = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { V3HomeView } from "@/components/Home/V3HomeView";
import { V3SaveInstrument } from "@/components/ReserveDesk/V3SaveInstrument";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Wave V3.0 Trophy Case Layout & Rubric v3.0", () => {
  it("leads Home with TandaHBS Crown, dual above-the-fold launchers (/create + /save), and collapses Score-0 radar to 58,52 with zero Band B1", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/morpho-save")) {
          return new Response(
            JSON.stringify({
              vaults: [
                { assetSymbol: "USDC", openApy: 7.15 },
                { assetSymbol: "WLD", openApy: 1.42 },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            address: QUARANTINED_ADDR,
            quarantined: true,
            registryVeto: true,
            trustScore100: 0,
            band: { id: "B1", label: "Blocked" },
            trustScore: { score100: 0, ci90Halfwidth: 0 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    render(
      <V3HomeView
        signedIn={false}
        username={null}
        walletAddress={null}
        initialScan={QUARANTINED_ADDR}
        activeTableSlot={<div>Active slot</div>}
      />,
    );

    expect(screen.getByTestId("home-tandahbs-crown")).toBeInTheDocument();
    expect(screen.getByTestId("home-crown-gauge")).toBeInTheDocument();
    expect(screen.getByTestId("home-launch-tandabill-new")).toHaveAttribute("href", "/create");
    expect(screen.getByTestId("home-launch-tandasave-save")).toHaveAttribute("href", "/save");

    await waitFor(() => {
      expect(screen.getByTestId("home-crown-verdict").textContent).toMatch(/^(?:Restricted|Quarantined) 0\/100/);
    });
    expect(screen.getByTestId("home-tandahbs-crown").textContent ?? "").not.toContain("Band B1");
    expect(screen.getByTestId("home-launch-tandasave-save").textContent ?? "").toContain("7.15% USDC");

    fireEvent.click(screen.getByTestId("home-inspect-signals-btn"));
    const poly = screen.getByTestId("sheet-radar-polygon");
    expect(poly.getAttribute("points")).toBe("58,52 58,52 58,52 58,52 58,52 58,52 58,52 58,52");
  });

  it("renders V3SaveInstrument with 2 Trophy cards, zero APY strings, and zero disabled deposit buttons", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            vaults: [
              { assetSymbol: "USDC", openApy: 7.2 },
              { assetSymbol: "WLD", openApy: 1.5 },
            ],
            asOfUtc: "2026-12-19T16:00:00Z",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const { container } = render(<V3SaveInstrument writesLive={false} />);
    await waitFor(() => {
      expect(screen.getByTestId("save-rate-usdc")).toHaveTextContent("7.20%");
    });
    fireEvent.click(screen.getByRole("button", { name: "World WLD" }));
    await waitFor(() => {
      expect(screen.getByTestId("save-rate-wld")).toHaveTextContent("1.50%");
    });
    expect(screen.getByTestId("save-projection-slider")).toBeInTheDocument();
    expect(container.querySelectorAll("button[disabled]")).toHaveLength(0);
    expect(container.textContent ?? "").not.toMatch(/\bAPY\b/i);
    expect(container.textContent ?? "").not.toMatch(BANNED_DASH_RE);
  });

  it("decouples LiveExplorer from /create, exports all 6 primitives, and keeps v3.0 files Law S0 clean", () => {
    const createSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(protected)/create/page.tsx"),
      "utf8",
    );
    expect(createSrc).not.toContain("<LiveExplorer");
    expect(createSrc).toContain('permanentRedirect("/proofs")');

    const proofsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(protected)/proofs/page.tsx"),
      "utf8",
    );
    expect(proofsSrc).toContain("https://tandabill.world/proofs/");
    expect(proofsSrc).not.toContain("OpenInWorldApp");

    const profileSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(protected)/profile/page.tsx"),
      "utf8",
    );
    expect(profileSrc).toContain("isAgentPersona");
    expect(profileSrc).toContain("profile-signals-sheet");

    const primSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/v3/V3Primitives.tsx"),
      "utf8",
    );
    for (const fn of ["AppTabShell", "InstrumentCard", "SegmentedControl", "MetricDisplay", "PrimaryButton", "DetailSheet"]) {
      expect(primSrc).toContain(`export function ${fn}`);
    }

    for (const rel of [
      "src/styles/v3-tokens.css",
      "src/components/v3/V3Primitives.tsx",
      "src/components/Home/V3HomeView.tsx",
      "src/components/ReserveDesk/V3SaveInstrument.tsx",
      "src/components/CreateBillForm/V3SplitComposer.tsx",
      "src/components/try/TryDinnerTableHero.tsx",
    ]) {
      const txt = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(txt).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

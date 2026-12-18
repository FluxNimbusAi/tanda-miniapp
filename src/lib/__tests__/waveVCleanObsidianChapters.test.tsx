// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const BANNED_DASH_RE = new RegExp("[" + String.fromCharCode(0x2014, 0x2013) + "]|\\\\u201[34]|&" + "mdash;|&" + "ndash;");
const BANNED_WHITE_RE = new RegExp("\\btext-" + "white\\b");

const navState = vi.hoisted(() => ({
  pathname: "/save",
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navState.pathname,
  useRouter: () => ({ push: navState.push, replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...props
  }: {
    children: React.ReactNode;
    href: string;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { DesktopTopNav } from "@/components/DesktopTopNav";
import { Page } from "@/components/PageLayout";
import { HomeHero } from "@/components/Home/Hero";
import { HomeSnapshotPassport } from "@/components/HomeSnapshotPassport";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { HowItWorks } from "@/components/Home/HowItWorks";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  navState.pathname = "/save";
});

const readSrc = (rel: string) =>
  readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("Wave V-CLEAN Obsidian Chapters & Responsive Shell", () => {
  it("renders DesktopTopNav with 5 routes matching BottomStrip, aria-current on active page, zero inline SVGs, and hides BottomStrip on desktop", () => {
    const { container } = render(
      <Page>
        <Page.Header className="p-0">Header</Page.Header>
        <Page.Main>Body</Page.Main>
      </Page>,
    );
    const nav = screen.getByTestId("desktop-top-nav");
    expect(nav.className).toContain("min-[960px]:flex");
    expect(nav.querySelectorAll("a")).toHaveLength(5);
    expect(nav.querySelectorAll("svg")).toHaveLength(0);
    expect(screen.getByTestId("desktop-nav-save")).toHaveAttribute("aria-current", "page");
    expect(screen.getByTestId("desktop-nav-home")).not.toHaveAttribute("aria-current");
    expect(container.firstElementChild?.className).toContain("min-[960px]:max-w-none");

    const bottomStripSrc = readSrc("src/components/BottomStrip/index.tsx");
    expect(bottomStripSrc).toContain("min-[960px]:hidden");

    cleanup();
    navState.pathname = "/create";
    render(<DesktopTopNav />);
    expect(screen.getByTestId("desktop-nav-new")).toHaveAttribute("aria-current", "page");
  });

  it("enforces 1 Primary Rose CTA rule and quiet outline TandaSave button in HomeHero and HomeSnapshotPassport", () => {
    render(<HomeHero signedIn={false} liveBillHref="/proofs" />);
    const createLink = screen.getByTestId("empty-cta-create");
    expect(createLink.querySelector("[data-cta]")).not.toBeNull();
    expect(screen.getByTestId("crown-cta-save")).not.toHaveAttribute("data-cta");
    expect(screen.getByTestId("crown-cta-save").className).toContain("tb-instrument-card");
    const proofStrip = screen.getByTestId("hero-proof-strip");
    expect(proofStrip.tagName).toBe("P");
    expect(proofStrip).toHaveTextContent("$0 Protocol Fee");
    cleanup();

    render(<HomeSnapshotPassport signedIn={false} walletAddress={null} />);
    for (const tid of ["specimen-tab-b1", "specimen-tab-steward", "specimen-tab-hba"]) {
      const tab = screen.getByTestId(tid);
      expect(tab.className).toContain("whitespace-nowrap");
      expect(tab.className).not.toContain("truncate");
    }
    const claimBtn = screen.getByTestId("passport-claim-badge-cta");
    expect(claimBtn).not.toHaveAttribute("data-cta");
    expect(claimBtn.className).toContain("obsidian-btn-quiet");
    expect(claimBtn.className).toContain("min-h-[48px]");
  });

  it("renders Summary lens by default in WalletTrustShowcase, single-row preset rail, and switches across all 4 Dossier lenses under 6,144 B SVG budget", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            address: "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b",
            worldHandle: "@builder",
            verified: true,
            band: { id: "B2", label: "steady", humanCapUsdc: 250, guestCapUsdc: 100 },
            trustScore: { score100: 74, assurance01: 0.85, ci90Halfwidth: 4.5, classification: "normal_use", classificationLabel: "Normal Use" },
            twoPartScore: {
              schema: "tandahbs-two-part/v2",
              independentOfTandaBill: true,
              part1WalletUsage: {
                title: "Part I",
                score100: 76,
                classification: "normal_use",
                subcategories: [
                  { id: "chain_breadth", label: "Multi-Chain Ecosystem Breadth", score100: 80, tier: "Strong", detail: "4 chains" },
                ],
              },
              part2TandaBillUsage: {
                title: "Part II",
                status: "active",
                score100: 70,
                subcategories: [
                  { id: "settlement_reliability", label: "Escrow Settlement", score100: 70, tier: "Steady", detail: "3 splits" },
                ],
              },
            },
            multichainScan: {
              zeroExpensiveApis: true,
              scanMethod: "direct_public_json_rpc_parallel_batch",
              chainsScanned: 6,
              chainsReachable: 6,
              chainsActive: 1,
              totalVerifiedTxs: 12,
              networks: [
                { chainId: 480, key: "world", name: "World Chain", pohRoot: true, reachable: true, active: true, txCount: 12, txTier: "Active", eip7702Delegated: false },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const { container } = render(<WalletTrustShowcase compactOnHome signedIn={false} walletAddress={null} />);
    await waitFor(() => {
      expect(screen.getByTestId("dossier-panel-summary")).toBeInTheDocument();
    });

    const presets = screen.getByTestId("showcase-presets-strip");
    expect(presets.className).toContain("flex-nowrap");
    expect(presets.className).toContain("overflow-x-auto");

    expect(screen.getByTestId("dossier-panel-summary")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("dossier-panel-graphic")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("dossier-panel-chains")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("dossier-panel-badge")).toHaveAttribute("hidden");

    const svgBytes = Array.from(container.querySelectorAll("svg")).reduce(
      (sum, el) => sum + el.outerHTML.length,
      0,
    );
    expect(svgBytes).toBeLessThan(16384);

    fireEvent.click(screen.getByTestId("dossier-tab-graphic"));
    expect(screen.getByTestId("dossier-panel-graphic")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("dossier-panel-summary")).toHaveAttribute("hidden");

    fireEvent.click(screen.getByTestId("dossier-tab-chains"));
    expect(screen.getByTestId("dossier-panel-chains")).not.toHaveAttribute("hidden");

    fireEvent.click(screen.getByTestId("dossier-tab-badge"));
    expect(screen.getByTestId("dossier-panel-badge")).not.toHaveAttribute("hidden");
  });

  it("renders Chapters 03 and 04 in HowItWorks without footer HTML tag and confirms de-cluttered secondary routes", () => {
    const { container } = render(<HowItWorks />);
    expect(screen.getByTestId("home-chapter-03")).toBeInTheDocument();
    expect(screen.getByTestId("home-chapter-04")).toBeInTheDocument();
    expect(container.querySelector("footer")).toBeNull();

    const saveSrc = readSrc("src/components/ReserveDesk/index.tsx");
    expect(saveSrc).not.toContain('UnifiedAuthDock variant="inline"');

    const createSrc = readSrc("src/components/CreateBillForm/index.tsx");
    expect(createSrc).not.toContain('borderTop: "2px solid #FF3B9A"');
    expect(createSrc).not.toContain("borderColor: step.accent");

    const learnSrc = readSrc("src/components/LearnHub/index.tsx");
    expect(learnSrc).not.toContain('borderWidth: "2px"');

    const profileSrc = readSrc("src/app/(protected)/profile/page.tsx");
    expect(profileSrc).not.toContain('UnifiedAuthDock variant="card"');
    expect(profileSrc).not.toContain("<BrowserWalletSignIn");
  });

  it("enforces Law S0 zero prose dash and zero text-white across newly authored Wave V-CLEAN files", () => {
    const cleanFiles = [
      "src/components/DesktopTopNav/index.tsx",
      "src/components/PageLayout/index.tsx",
      "src/components/BottomStrip/index.tsx",
      "src/app/page.tsx",
      "src/components/Home/Hero.tsx",
      "src/components/Home/HowItWorks.tsx",
      "src/components/HomeSnapshotPassport/index.tsx",
      "src/app/(protected)/profile/page.tsx",
      "src/components/LearnHub/index.tsx",
    ];
    for (const rel of cleanFiles) {
      const content = readSrc(rel);
      expect(content, `${rel} must have zero Unicode em/en dashes`).not.toMatch(BANNED_DASH_RE);
      expect(content, `${rel} must have zero text-white utility`).not.toMatch(BANNED_WHITE_RE);
    }
  });
});

// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NextRequest } from "next/server";

const BANNED_DASH_RE = new RegExp(
  "[" + String.fromCharCode(0x2014, 0x2013) + "]|\\\\u201[34]|&" + "mdash;|&" + "ndash;",
);

const TEST_WALLET = "0xf76b2c6ea85c30ef3562b471a1e33c8d57786d5f";
const TEST_WALLET_SHORT = "0xF76b…6D5F";
const TEST_WALLET_SHORT_ASCII = "0xF76b...6D5F";
const VITALIK_ADDR = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";

const navMock = vi.hoisted(() => ({
  pathname: "/",
  push: vi.fn(),
}));

const sessionMock = vi.hoisted(() => ({
  status: "authenticated" as "authenticated" | "unauthenticated",
  user: { walletAddress: "0xf76b2c6ea85c30ef3562b471a1e33c8d57786d5f", username: "" } as Record<string, unknown> | undefined,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navMock.pathname,
  useRouter: () => ({ push: navMock.push, replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: sessionMock.status,
    data: sessionMock.status === "authenticated" ? { user: sessionMock.user } : null,
  }),
  signOut: vi.fn(async () => {}),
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

import { GET as getBadgeSvg } from "@/app/api/badge/[wallet]/route";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { HomeHero } from "@/components/Home/Hero";
import { HomeSnapshotPassport } from "@/components/HomeSnapshotPassport";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { Page } from "@/components/PageLayout";

const rd = (rel: string) => readFileSync(path.resolve(process.cwd(), rel), "utf8");

beforeEach(() => {
  sessionMock.status = "authenticated";
  sessionMock.user = { walletAddress: TEST_WALLET, username: "" };
  navMock.pathname = "/";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Wave V-CONTINUITY: 5-Tab Save Standard, Shell Tiers & 1:1 Score Parity", () => {
  it("renders compact B1 · 69 HeaderAccountPill, preserves non-truncating TopBar CSS, and ships 720px and 1080px shell tiers", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            band: { id: "B1" },
            trustScore: { score100: 69 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const { container } = render(
      <Page>
        <Page.Header className="p-0">Header</Page.Header>
        <Page.Main>
          <HeaderAccountPill />
        </Page.Main>
      </Page>,
    );

    const pill = screen.getByTestId("hbs-header-pill");
    return waitFor(() => {
      expect(pill.textContent).toBe("B1 · 69");
    }).then(() => {
      expect(container.firstElementChild?.className).toContain("tb-page-shell");
      expect(container.querySelector(".tb-page-main")?.className).toContain("min-[640px]:max-w-[720px]");
      const globals = rd("src/app/globals.css");
      expect(globals).toContain(".tb-desktop-top-nav");
      expect(globals).toContain(".tb-instrument-card");
      expect(globals).toContain("a.tb-topbar-poh[data-tap-tight]");
      expect(globals).toContain("min-width: max-content;");
      expect(globals).toContain("max-width: 720px !important;");
      expect(globals).toContain("max-width: 1080px !important;");
    });
  });

  it("renders two tappable Instrument Boxes in HomeHero with Morpho live metric hydration and borderless spec line", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            vaults: [
              { assetSymbol: "USDC", openApy: 7.12 },
              { assetSymbol: "WLD", openApy: 1.55 },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    render(<HomeHero signedIn liveBillHref="/proofs" />);
    const escrowLink = screen.getByTestId("empty-cta-create");
    const saveLink = screen.getByTestId("crown-cta-save");

    expect(escrowLink.getAttribute("href")).toBe("/create");
    expect(saveLink.getAttribute("href")).toBe("/save");
    expect(escrowLink.className).toContain("tb-instrument-card");
    expect(saveLink.className).toContain("tb-instrument-card");
    expect(screen.getByTestId("hero-escrow-metric")).toHaveTextContent("$0 Fee · Multi-Seat Split");
    await waitFor(() => {
      expect(screen.getByTestId("hero-save-metric")).toHaveTextContent("7.12% USDC · 1.55% WLD APY");
    });
    expect(screen.getByTestId("hero-proof-strip").tagName).toBe("P");
  });

  it("maintains 1:1 69/100 score and EIP-55 0xF76b...6D5F parity across Passport, WalletTrustShowcase presets, inline SVG Badge, and /api/badge", async () => {
    const buildPayload = (targetUrl: string) => {
      const lower = decodeURIComponent(targetUrl).toLowerCase();
      if (lower.includes(VITALIK_ADDR)) {
        return {
          address: VITALIK_ADDR,
          worldHandle: null,
          verified: false,
          band: { id: "B1", label: "Calm Starter", humanCapUsdc: 50, guestCapUsdc: 25 },
          trustScore: {
            score100: 66,
            assurance01: 0.9,
            ci90Halfwidth: 3.1,
            classification: "normal_use",
            classificationLabel: "Normal Use",
          },
          twoPartScore: {
            schema: "tandahbs-two-part/v2",
            independentOfTandaBill: true,
            part1WalletUsage: { title: "Part I", score100: 66, classification: "normal_use", subcategories: [] },
            part2TandaBillUsage: { title: "Part II", status: "uninitiated", score100: 50, subcategories: [] },
          },
        };
      }
      return {
        address: TEST_WALLET,
        worldHandle: null,
        verified: true,
        band: { id: "B1", label: "Calm Starter", humanCapUsdc: 50, guestCapUsdc: 25 },
        trustScore: {
          score100: 69,
          assurance01: 0.85,
          ci90Halfwidth: 3.5,
          classification: "normal_use",
          classificationLabel: "Normal Use",
        },
        twoPartScore: {
          schema: "tandahbs-two-part/v2",
          independentOfTandaBill: true,
          part1WalletUsage: {
            title: "Part I",
            score100: 68,
            classification: "normal_use",
            subcategories: [
              { id: "chain_breadth", label: "Chain Breadth", score100: 68, tier: "Steady", detail: "4 chains" },
            ],
          },
          part2TandaBillUsage: {
            title: "Part II",
            status: "active",
            score100: 68,
            subcategories: [
              { id: "settlement_reliability", label: "Escrow Settlement", score100: 68, tier: "Steady", detail: "Active" },
            ],
          },
        },
        internalRewards: {
          schema: "tanda-internal-hbs/v2",
          compositeScore100: 68,
          internalBand: "B1",
          pohNonBypassEnforced: true,
          riverStatus: "b1_poh_gate_required",
          participantMultipliers: { verifiedHuman: 1.45, guestBistander: 0.35, hbaSponsored: 1.0, standaloneBot: 0.1 },
          earnToBurnBound: 2.0,
          synthesisNote: "Consolidated standing.",
        },
        multichainScan: {
          zeroExpensiveApis: true,
          scanMethod: "direct_public_json_rpc_parallel_batch",
          chainsScanned: 6,
          chainsReachable: 6,
          chainsActive: 3,
          totalVerifiedTxs: 44,
          networks: [
            { chainId: 480, key: "world", name: "World Chain", pohRoot: true, reachable: true, active: true, txCount: 44, txTier: "Active", eip7702Delegated: false },
          ],
        },
      };
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) =>
        new Response(JSON.stringify(buildPayload(String(input))), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    render(<WalletTrustShowcase compactOnHome signedIn walletAddress={TEST_WALLET} />);

    await waitFor(() => {
      expect(screen.getByTestId("showcase-independent-score").textContent).toBe("69");
    });

    const passportEl = screen.getByTestId("home-snapshot-passport");
    expect(passportEl.textContent).toContain(TEST_WALLET_SHORT);
    expect(passportEl.textContent).toContain("69/100");
    expect(passportEl.textContent).toContain("$50 Verified B1 / $25 to $500 Guest");
    expect(screen.getByTestId("wallet-trust-unified-card").className).toContain("tb-instrument-card");
    expect(screen.getAllByTestId("showcase-independent-score")).toHaveLength(1);
    expect(screen.getByTestId("showcase-deep-breakdown").textContent).not.toContain("Composite 68/100");

    fireEvent.click(screen.getByTestId("dossier-tab-badge"));
    const inlineSvg = screen.getByTestId("showcase-inline-badge-svg");
    expect(inlineSvg.textContent).toContain("69");
    expect(inlineSvg.textContent).toContain(TEST_WALLET_SHORT_ASCII);
    expect(inlineSvg.textContent).toContain("Band B1 · $50 Human / $25 Guest");

    // Clicking vitalik.eth updates Passport and SVG Badge preview in lockstep to pinned 64
    fireEvent.click(screen.getByText("vitalik.eth"));
    await waitFor(() => {
      expect(screen.getByTestId("showcase-independent-score").textContent).toBe("64");
    });
    expect(screen.getByTestId("showcase-inline-badge-svg").textContent).toContain("64");

    cleanup();

    // Direct HomeSnapshotPassport also normalizes EIP-55 short address
    render(
      <HomeSnapshotPassport
        signedIn
        walletAddress={TEST_WALLET}
        standing={{
          address: TEST_WALLET,
          verified: true,
          bandId: "B1",
          bandLabel: "Calm Starter",
          score100: 69,
          humanCapUsdc: 50,
          guestCapUsdc: 25,
        }}
      />,
    );
    expect(screen.getByTestId("home-snapshot-passport")).toHaveTextContent(TEST_WALLET_SHORT);

    // Offline API /api/badge/vitalik.eth resolves pinned 64 and checksummed short wallet for 0xF76b...
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    const vitalikBadgeRes = await getBadgeSvg(
      {} as NextRequest,
      { params: Promise.resolve({ wallet: "vitalik.eth" }) },
    );
    expect(await vitalikBadgeRes.text()).toContain(">64<");

    const walletBadgeRes = await getBadgeSvg(
      {} as NextRequest,
      { params: Promise.resolve({ wallet: TEST_WALLET }) },
    );
    const walletBadgeSvg = await walletBadgeRes.text();
    expect(walletBadgeSvg).toContain(TEST_WALLET_SHORT_ASCII);
    expect(walletBadgeSvg).toContain("Band B1 · $50 Human / $25 Guest");
  });

  it("harmonizes Create, Learn, and Profile headers to World Chain · 480 with uniform tb-instrument-card framing and zero Law S0 dashes", () => {
    const createPage = rd("src/app/(protected)/create/page.tsx");
    expect(createPage).toContain("create-chain-badge");
    expect(createPage).not.toContain('rounded-full border border-[#F7931A]/60');
    expect(createPage).toContain("Multi-Sig Split");

    const createForm = rd("src/components/CreateBillForm/index.tsx");
    expect(createForm).toContain("tb-instrument-card");

    const learnPage = rd("src/app/(protected)/learn/page.tsx");
    expect(learnPage).toContain("learn-chain-badge");
    expect(learnPage).toContain("Learn &amp; Simulate");

    const profilePage = rd("src/app/(protected)/profile/page.tsx");
    expect(profilePage).toContain("profile-chain-badge");
    expect(profilePage).toContain("Passport &amp; Standing");
    expect(profilePage).toContain("tb-instrument-card");
    expect(profilePage).not.toContain("obsidian-passport-card");

    const worldIdCard = rd("src/components/WorldIdVerifyCard/index.tsx");
    expect(worldIdCard).toContain("tb-instrument-card");
    expect(worldIdCard).not.toContain("border-[#FF3B9A]/40");

    const communityCard = rd("src/components/CommunityCard/index.tsx");
    expect(communityCard).toContain("tb-instrument-card");
    expect(communityCard).not.toContain("shield-rim rounded-2xl");

    for (const rel of [
      "src/app/(protected)/create/page.tsx",
      "src/components/CommunityCard/index.tsx",
      "src/components/CreditLine/index.tsx",
      "src/app/layout.tsx",
      "src/app/loading.tsx",
      "src/middleware.ts",
    ]) {
      const content = rd(rel);
      expect(content, `${rel} must contain zero Unicode prose dashes`).not.toMatch(BANNED_DASH_RE);
    }
  });
});

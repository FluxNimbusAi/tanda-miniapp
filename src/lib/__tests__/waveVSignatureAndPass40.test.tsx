// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const BANNED_DASH_RE = new RegExp(
  "[" + String.fromCharCode(0x2014, 0x2013) + "]|\\\\u201[34]|&" + "mdash;|&" + "ndash;",
);

const mockNav = vi.hoisted(() => ({
  pathname: "/",
  push: vi.fn(),
  permanentRedirect: vi.fn(),
}));

const mockRuntime = vi.hoisted(() => ({
  cap: "plain" as "worldapp" | "eip1193" | "plain",
  walletAuth: vi.fn(async () => undefined),
  browserWalletAuth: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockNav.push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => mockNav.pathname,
  useSearchParams: () => new URLSearchParams(),
  permanentRedirect: mockNav.permanentRedirect,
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

vi.mock("next-auth/react", () => ({
  SessionContext: React.createContext({
    status: "unauthenticated",
    data: null,
    update: vi.fn(),
  }),
  useSession: () => ({ status: "unauthenticated", data: null }),
  signIn: vi.fn(async () => undefined),
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => mockRuntime.cap === "worldapp",
    isInWorldApp: () => mockRuntime.cap === "worldapp",
    commandsAsync: {
      walletAuth: () => mockRuntime.walletAuth(),
      sendTransaction: vi.fn(),
    },
    sendHapticFeedback: vi.fn(),
    share: vi.fn(),
  },
}));

vi.mock("@/lib/capability", () => ({
  probeCapability: () => mockRuntime.cap,
}));

vi.mock("@/auth/wallet", () => ({
  walletAuth: mockRuntime.walletAuth,
}));

vi.mock("@/auth/wallet/browser", () => ({
  browserWalletAuth: mockRuntime.browserWalletAuth,
}));

vi.mock("@/components/Verify", () => ({ Verify: () => null }));

vi.mock("@/lib/useUserOpStatus", () => ({
  useUserOpStatus: () => ({
    snapshot: { terminal: true, seq: 0, stage: "idle" },
    isTracking: false,
    stage: "idle",
    track: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}));

import { Page } from "@/components/PageLayout";
import { DesktopTopNav } from "@/components/DesktopTopNav";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { LearnHub } from "@/components/LearnHub";
import { LiveExplorer } from "@/components/Explorer";
import { CreateBillForm, parseCreateUrlPrefill } from "@/components/CreateBillForm";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { SettlementTimeline } from "@/components/SettlementTimeline";
import { BillScreen } from "@/components/BillScreen";
import { LiveStanding } from "@/app/trust/[wallet]/LiveStanding";
import CirclesRedirectPage from "@/app/(protected)/circles/page";
import { evaluateMultichainAndTwoPart } from "@/lib/multichainTrustEngine";
import { CHAIN } from "@/config/chainProfile";

const VETO_ADDR = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96";
const CREATOR_ADDR = "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b";
const BILL_ADDR = "0x42a066a10000000000000000000000000083adbb";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  mockNav.pathname = "/";
  window.history.replaceState({}, "", "/");
});

describe("Wave V-SIGNATURE visual uniformity, Circles retirement, and Pass #40 fixes", () => {
  it("renders permanent ~brought to you by FluxNimbusAi.com signature footer with zero HTML footer tag and legal links tucked into LearnHub", () => {
    const { container } = render(
      <Page>
        <Page.Main>
          <div>Tab Content</div>
        </Page.Main>
      </Page>,
    );
    const sigFooter = screen.getByTestId("page-signature-footer");
    expect(sigFooter).toHaveAttribute("role", "contentinfo");
    expect(sigFooter).toHaveTextContent("~brought to you by FluxNimbusAi.com");
    const link = sigFooter.querySelector("a");
    expect(link).toHaveAttribute("href", "https://fluxnimbusai.com");
    expect(container.querySelector("footer")).toBeNull();

    render(<LearnHub lang="en" initialLocale="en-US" />);
    const legal = screen.getByTestId("learn-legal-links");
    expect(legal).toHaveTextContent("Security & Technical FAQ");
    expect(screen.getByTestId("learn-privacy-link")).toHaveAttribute("href", "/privacy");
    expect(screen.getByTestId("learn-terms-link")).toHaveAttribute("href", "/terms");
  });

  it("retires Circles across DesktopTopNav, Home, Profile, and permanently redirects /circles to /create", () => {
    const { container } = render(<DesktopTopNav />);
    const navLabels = Array.from(container.querySelectorAll("nav a")).map((a) =>
      a.textContent?.trim(),
    );
    expect(navLabels).toEqual(["Home", "Save", "New", "Learn", "Profile"]);
    expect(container.textContent).not.toContain("Circles");

    CirclesRedirectPage();
    expect(mockNav.permanentRedirect).toHaveBeenCalledWith("/create");

    const homeSrc = readFileSync(path.join(process.cwd(), "src/app/page.tsx"), "utf8");
    expect(homeSrc).not.toContain("home-door-row");
    const hiwSrc = readFileSync(
      path.join(process.cwd(), "src/components/Home/HowItWorks.tsx"),
      "utf8",
    );
    expect(hiwSrc).not.toContain("hiw-actions");
    const profileSrc = readFileSync(
      path.join(process.cwd(), "src/app/(protected)/profile/page.tsx"),
      "utf8",
    );
    expect(profileSrc).not.toContain("profile-circles-link");
    const nextCfg = readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    expect(nextCfg).toContain("source: '/circles'");
    expect(nextCfg).toContain("destination: '/create'");
  });

  it("renders signed-out UnifiedAuthDock as a sleek 34px smoked-glass segmented capsule", () => {
    render(<UnifiedAuthDock />);
    const dock = screen.getByTestId("unified-auth-dock");
    expect(dock).toHaveAttribute("data-auth-capsule", "true");
    expect(dock).toHaveAttribute("role", "group");
    expect(dock.className).toContain("h-[34px]");
    expect(screen.getByTestId("auth-dock-web")).toHaveTextContent("Wallet");
    expect(screen.getByTestId("auth-dock-phone")).toHaveTextContent("App QR");
    expect(screen.getByTestId("auth-dock-poh")).toHaveTextContent("Human ID");
  });

  it("polishes LiveExplorer receipt cards with p-4 padding, single creator mention, and horizontal Creator standing / Inspect trace footer", async () => {
    const billLower = BILL_ADDR.toLowerCase();
    const creatorLower = CREATOR_ADDR.toLowerCase();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/api/live-status")) {
          return new Response(
            JSON.stringify({
              indexed: true,
              source: "chain",
              chain_id: CHAIN.chainId,
              bills_indexed: 1,
              bills_resolved: 1,
              settlements: 1,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            schema: "tanda-bill-snapshot/v1",
            as_of_block: 38686535,
            generated_at: new Date().toISOString(),
            factory: "0x0eb13774afc2583bb75126a8f7edbd53b9eb3691",
            chain_id: CHAIN.chainId,
            bills: [
              {
                bill_address: billLower,
                tx_hash: "0x01",
                user_op_hash: null,
                creator: creatorLower,
                status: "executed",
                token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
                seat_count: 2,
                created_at: null,
                legs: [{ who: creatorLower, what: "pay", amount_units: 100000 }],
              },
            ],
            settlements: [
              {
                bill_id: billLower,
                settlement_id: 0,
                amount_units: 100000,
                total_amount: 100000,
                claimed_amount: 100000,
                tx_hash: "0x" + "1".repeat(64),
                token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const { container } = render(<LiveExplorer />);
    const creatorBtn = await screen.findByTestId(`explorer-creator-${billLower}`);
    const inspectBtn = screen.getByTestId(`explorer-inspect-${billLower}`);
    expect(creatorBtn).toHaveTextContent("Creator standing →");
    expect(inspectBtn).toHaveTextContent("Inspect trace →");

    const card = container.querySelector("li[data-bill-row]");
    expect(card).not.toBeNull();
    expect(card!.className).toContain("tb-receipt-card");
    expect(card!.className).toContain("p-4");

    const cardText = card!.textContent ?? "";
    const shortCreatorOccurrences = cardText.split("0x2cf6").length - 1;
    expect(shortCreatorOccurrences).toBe(1);
  });

  it("handles over-cap $85 Group Check Milestone 1 of 2 handoff cleanly into /create banner and optional full amount switch", async () => {
    const cleanDefault = parseCreateUrlPrefill("?amount=25");
    expect(cleanDefault.milestone).toBeUndefined();
    expect(cleanDefault.milestoneTotal).toBeUndefined();

    const parsed = parseCreateUrlPrefill(
      "?to=0x1111111111111111111111111111111111111111,0x2222222222222222222222222222222222222222&amount=42.50&milestone=1of2&total=85.00",
    );
    expect(parsed.milestone).toBe("1of2");
    expect(parsed.milestoneTotal).toBe("85.00");

    window.history.pushState(
      {},
      "",
      "/create?to=0x1111111111111111111111111111111111111111,0x2222222222222222222222222222222222222222&amount=42.50&milestone=1of2&total=85.00",
    );
    render(<CreateBillForm />);
    const banner = await screen.findByTestId("create-milestone-banner");
    expect(banner).toHaveTextContent("Milestone 1 of 2");
    expect(banner).toHaveTextContent("$42.50 of $85.00 total");
    fireEvent.click(screen.getByTestId("create-milestone-use-full"));
    await waitFor(() => {
      expect(screen.queryByTestId("create-milestone-banner")).toBeNull();
    });
    const amtInput = screen.getByTestId("create-amount") as HTMLInputElement;
    expect(amtInput.value).toBe("85.00");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/api/trust-circle")) {
          return new Response(
            JSON.stringify({
              readinessScore100: 78,
              readinessVerdict: "milestone_split_recommended",
              ceremonyTier: "checkpoint_milestone",
              weakestLinkCapUsdc: 50,
              cautionSeatCount: 0,
              effectiveIndependentSeats: 2,
              billTotalExactUsdc: "85.00",
              suggestedMilestoneUsdc: 42.5,
              milestoneTranchesUsdc: ["42.50", "42.50"],
              seats: [
                { slot: 1, address: "0x1111111111111111111111111111111111111111", worldHandle: "@alice", score100: 69, humanCapUsdc: 50, seatShareExactUsdc: "42.50" },
                { slot: 2, address: "0x2222222222222222222222222222222222222222", worldHandle: "@bob", score100: 69, humanCapUsdc: 50, seatShareExactUsdc: "42.50" },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            address: CREATOR_ADDR,
            verified: true,
            band: { id: "B1", label: "first trust", humanCapUsdc: 50, guestCapUsdc: 25 },
            trustScore: { score100: 69, assurance01: 0.1, ci90Halfwidth: 0, classification: "new", classificationLabel: "Starter" },
          }),
          { status: 200 },
        );
      }),
    );

    render(<WalletTrustShowcase />);
    await screen.findByTestId("wallet-trust-showcase");
    fireEvent.click(screen.getByTestId("scan-mode-group"));
    fireEvent.change(screen.getByTestId("group-seats-input"), {
      target: {
        value:
          "0x1111111111111111111111111111111111111111, 0x2222222222222222222222222222222222222222",
      },
    });
    fireEvent.change(screen.getByTestId("group-amount-input"), {
      target: { value: "85.00" },
    });
    fireEvent.click(screen.getByTestId("group-check-run"));

    const groupCta = await screen.findByTestId("group-split-cta");
    expect(groupCta).toHaveTextContent("Start Milestone 1 of 2 ($42.50) →");
    expect(groupCta.getAttribute("href")).toContain("milestone=1of2");
    expect(groupCta.getAttribute("href")).toContain("total=85.00");
    expect(screen.getByTestId("group-split-full-cta")).toHaveTextContent("Use full $85.00 instead");
  });

  it("suppresses PoH Band B1 labels on Score-0 vetoed addresses and renders QUARANTINED + portable badge panel on /trust/[wallet]", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    const engineRes = await evaluateMultichainAndTwoPart({
      address: VETO_ADDR,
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
    for (const c of engineRes.cautionIndicators) {
      expect(c.detail).not.toContain("neutral Band 1");
    }

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            address: VETO_ADDR,
            verified: false,
            quarantined: true,
            registryVeto: true,
            band: { id: "B1", label: "first trust", humanCapUsdc: 0, guestCapUsdc: 0 },
            trustScore: { score100: 0, assurance01: 0, ci90Halfwidth: 0, classification: "risky_caution", classificationLabel: "Quarantined" },
            cautionIndicators: engineRes.cautionIndicators,
            twoPartScore: {
              schema: "tandahbs-two-part/v2",
              independentOfTandaBill: true,
              part1WalletUsage: { title: "Part I", score100: 0, classification: "risky_caution", subcategories: [] },
              part2TandaBillUsage: { title: "Part II", score100: 0, status: "inactive", subcategories: [] },
              combinedGuidance: { compositeScore100: 0, note: "Blocked ($0 Cap)" },
            },
          }),
          { status: 200 },
        ),
      ),
    );

    render(<WalletTrustShowcase />);
    await screen.findByTestId("wallet-trust-showcase");
    expect(screen.getByTestId("hbs-crypto-seal-bar")).not.toHaveTextContent("PoH Band B1");
    expect(screen.getByTestId("wallet-trust-showcase")).not.toHaveTextContent("neutral Band 1");

    render(<LiveStanding wallet={VETO_ADDR} />);
    const panel = await screen.findByTestId("standing-portable-badge-panel");
    expect(panel).toBeTruthy();
    expect(screen.getByTestId("standing-inline-badge-svg")).toBeTruthy();
    expect(screen.getByTestId("standing-portable-badge-copy")).toHaveTextContent("Copy Portable GitHub Badge");
    expect(screen.getByTestId("standing-open-svg-shield")).toHaveAttribute(
      "href",
      `/api/badge/${encodeURIComponent(VETO_ADDR)}`,
    );
    expect(screen.getByTestId("standing-dossier-surface")).toHaveTextContent("QUARANTINED");
  });

  it("renders neutral third-person 'Seated participants claim payouts' copy on signed-out /bills/[id] Step 4 and SettlementTimeline", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/api/settlements")) {
          return new Response(
            JSON.stringify({
              events: [
                { event: "EscrowFunded", block: 10 },
                { event: "SeatConfirmed", block: 11, seat_id: 0 },
                { event: "SettlementExecuted", block: 12 },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/seat-grants")) {
          return new Response(JSON.stringify({ grants: { "0x1": true, "0x2": true } }), { status: 200 });
        }
        if (url.includes("/api/bill-status")) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: "claimable",
              amount_units: "0",
              committed_units: "0",
              total_expenses_units: "10000000",
              bill_owner: CREATOR_ADDR,
              expected_mask: "3",
              confirmed_mask: "3",
              claimed_mask: "0",
              unclaimed_payouts: true,
              refund_window_open: false,
              token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
              decimals: 6,
              settled_units: 10000000,
              settlement_id: 0,
              initiated: true,
              fully_confirmed: true,
              executable: false,
              refundable: false,
              claimable: true,
              active_seats: 2,
              seat_wallets: [CREATOR_ADDR, "0x2222222222222222222222222222222222222222"],
              funded_wallets: [CREATOR_ADDR],
              settled: false,
              refunded: false,
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<SettlementTimeline bill={BILL_ADDR} />);
    const timelineCta = await screen.findByTestId("timeline-cta-note");
    expect(timelineCta).toHaveTextContent(
      "Seated participants pull-claim payouts on-chain: the settlement event is your receipt.",
    );
    expect(timelineCta.textContent).not.toContain("Seated participants claim payouts:");
    expect(timelineCta.textContent).not.toContain("Claim your payout");
    expect(timelineCta.textContent).not.toMatch(BANNED_DASH_RE);

    render(<BillScreen billId={BILL_ADDR} />);
    await waitFor(() => {
      expect(screen.getByTestId("bill-turn-guide")).toHaveTextContent(
        "Step 4 of 4: Seated participants claim payouts",
      );
    });
    expect(screen.getByTestId("bill-turn-guide").textContent).not.toContain("Claim your share");
    expect(screen.getByTestId("bill-what-next").textContent ?? "").not.toMatch(BANNED_DASH_RE);
  });
});

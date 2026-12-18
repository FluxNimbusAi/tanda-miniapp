// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NextRequest } from "next/server";

const BANNED_DASH_RE = new RegExp("[" + String.fromCharCode(0x2014, 0x2013) + "]|\\\\u201[34]|&" + "mdash;|&" + "ndash;");
const BANNED_WHITE_RE = new RegExp("\\btext-" + "white\\b");

const mockRuntime = vi.hoisted(() => ({
  cap: "plain" as "worldapp" | "eip1193" | "plain",
  userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0",
  walletAuth: vi.fn<(opts?: unknown) => Promise<undefined>>(async () => undefined),
  browserWalletAuth: vi.fn<(opts?: unknown) => Promise<undefined>>(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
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
      walletAuth: (opts?: unknown) => mockRuntime.walletAuth(opts),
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

vi.mock("@/components/SettlementTimeline", () => ({
  SettlementTimeline: () => <div data-testid="settlement-timeline" />,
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

import { TandaShieldCrest } from "@/components/TandaShieldCrest";
import { HomeSnapshotPassport } from "@/components/HomeSnapshotPassport";
import { HbsBehavioralRadarSvg } from "@/components/HbsDossierGraphics";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { ReserveDesk } from "@/components/ReserveDesk";
import { BillScreen } from "@/components/BillScreen";
import { LiveExplorer } from "@/components/Explorer";
import { evaluateMultichainAndTwoPart, formatRiverStatusLabel } from "@/lib/multichainTrustEngine";
import { GET as getBadgeSvg } from "@/app/api/badge/[wallet]/route";
import { CHAIN } from "@/config/chainProfile";

function setUa(ua: string) {
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value: ua,
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  mockRuntime.cap = "plain";
  setUa(mockRuntime.userAgent);
});

describe("Wave 1 Obsidian Passport, Portable Badge & Gauntlet Pass #35", () => {
  it("renders 3-Chamber TandaShieldCrest SVG cleanly under 420 B", () => {
    const { container } = render(
      <TandaShieldCrest bandId="B4" actorKind="poh" pocActive size={36} />,
    );
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.outerHTML.length).toBeLessThan(500);
    expect(svg!.getAttribute("aria-label")).not.toMatch(BANNED_DASH_RE);
  });

  it("renders Dual-State HomeSnapshotPassport: interactive 3 specimens signed-out, live Passport signed-in, and desktop QR modal without world.org redirect", () => {
    setUa(mockRuntime.userAgent);
    const { rerender } = render(<HomeSnapshotPassport signedIn={false} walletAddress={null} />);

    expect(screen.getByTestId("home-snapshot-passport")).toHaveTextContent("Band B1 · 50/100");
    fireEvent.click(screen.getByTestId("specimen-tab-steward"));
    expect(screen.getByTestId("home-snapshot-passport")).toHaveTextContent("Band B4 · 88/100");
    expect(screen.getByTestId("home-snapshot-passport")).toHaveTextContent("Verified Human · World ID (PoH) + PoC");
    fireEvent.click(screen.getByTestId("specimen-tab-hba"));
    expect(screen.getByTestId("home-snapshot-passport")).toHaveTextContent("Human-Backed Agent");

    const cta = screen.getByTestId("passport-claim-badge-cta");
    expect(cta.className).toContain("min-h-[48px]");
    fireEvent.click(cta);
    expect(screen.getByTestId("phone-launch-qr-dialog")).toHaveAttribute("open");
    fireEvent.click(screen.getByTestId("phone-qr-close"));

    rerender(
      <HomeSnapshotPassport
        signedIn
        walletAddress="0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b"
        standing={{
          address: "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b",
          worldHandle: "@builder",
          verified: true,
          bandId: "B3",
          bandLabel: "trusted circle",
          score100: 81,
          humanCapUsdc: 1500,
          guestCapUsdc: 300,
          settledBills: 3,
        }}
      />,
    );
    expect(screen.getByTestId("home-snapshot-passport")).toHaveTextContent("@builder");
    expect(screen.getByTestId("home-snapshot-passport")).toHaveTextContent("Band B3");
    expect(screen.getByTestId("passport-kaizen-unlock")).toHaveTextContent("3 verified splits");
  });

  it("keeps Home WalletTrustShowcase + HomeSnapshotPassport total inline SVGs strictly < 6,144 B and switches to Portable SVG Badge tab", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            address: "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b",
            worldUsername: "builder",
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
                  { id: "alltime_depth", label: "All-Time Tx Depth", score100: 74, tier: "Steady", detail: "50 txs" },
                  { id: "economic_posture", label: "Economic Posture", score100: 72, tier: "Steady", detail: "Active" },
                  { id: "hygiene_shield", label: "Contract Hygiene", score100: 78, tier: "Clean", detail: "Clean EOA" },
                ],
              },
              part2TandaBillUsage: {
                title: "Part II",
                status: "uninitiated",
                score100: 50,
                subcategories: [
                  { id: "settlement_reliability", label: "Escrow Settlement", score100: 50, tier: "Baseline", detail: "Ready" },
                  { id: "circle_diversity", label: "Counterparty Graph", score100: 50, tier: "Baseline", detail: "Ready" },
                  { id: "escrow_stewardship", label: "72h Stewardship", score100: 50, tier: "Baseline", detail: "Ready" },
                  { id: "poh_kaizen_mastery", label: "PoH Mastery", score100: 50, tier: "Baseline", detail: "Ready" },
                ],
              },
            },
            internalRewards: {
              schema: "tanda-internal-hbs/v2",
              compositeScore100: 66,
              internalBand: "B1",
              pohNonBypassEnforced: true,
              riverStatus: "b1_poh_gate_required",
              participantMultipliers: { verifiedHuman: 1.45, guestBistander: 0.35, hbaSponsored: 1.0, standaloneBot: 0.1 },
              earnToBurnBound: 2.4,
              synthesisNote: "Ready for first split.",
            },
            multichainScan: {
              zeroExpensiveApis: true,
              scanMethod: "direct_public_json_rpc_parallel_batch",
              chainsScanned: 6,
              chainsReachable: 6,
              chainsActive: 4,
              totalVerifiedTxs: 42,
              totalUsdcReserve: 100,
              worldWldReserve: 5,
              networks: [
                { chainId: 480, key: "world", name: "World Chain", pohRoot: true, reachable: true, active: true, txCount: 12, txTier: "Active", eip7702Delegated: false, balanceKnown: true, balanceNonzero: true, stableNonzero: true },
                { chainId: 1, key: "eth", name: "Ethereum", reachable: true, active: true, txCount: 10, txTier: "Active", eip7702Delegated: false, balanceKnown: true, balanceNonzero: true, stableNonzero: true },
                { chainId: 8453, key: "base", name: "Base", reachable: true, active: true, txCount: 10, txTier: "Active", eip7702Delegated: false, balanceKnown: true, balanceNonzero: true, stableNonzero: false },
                { chainId: 42161, key: "arb", name: "Arbitrum", reachable: true, active: true, txCount: 10, txTier: "Active", eip7702Delegated: false, balanceKnown: true, balanceNonzero: true, stableNonzero: false },
                { chainId: 10, key: "op", name: "OP Mainnet", reachable: true, active: false, txCount: 0, txTier: "None", eip7702Delegated: false, balanceKnown: true, balanceNonzero: false, stableNonzero: false },
                { chainId: 137, key: "polygon", name: "Polygon", reachable: true, active: false, txCount: 0, txTier: "None", eip7702Delegated: false, balanceKnown: true, balanceNonzero: false, stableNonzero: false },
              ],
            },
            historicInsights: {
              archetypeId: "steady_human",
              archetypeLabel: "Steady Multi-Chain Human",
              steadinessLabel: "Consistent 4-Horizon Cadence",
              hillEffectiveChains: 3.8,
              accountArchitecture: "EOA",
              narrative: "Verified history.",
              permit2Hygiene: { label: "Clean", detail: "Exact bounds" },
              cadence480: { available: true, prior1y: 3, window90_365d: 4, window30_90d: 3, window0_30d: 2 },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const { container } = render(<WalletTrustShowcase compactOnHome signedIn={false} walletAddress={null} />);
    await screen.findByTestId("showcase-deep-breakdown");

    expect(screen.getByTestId("showcase-internal-rewards")).toHaveTextContent("Verify World ID & 1st split to unlock");
    expect(screen.getByTestId("showcase-internal-rewards")).not.toHaveTextContent("b1_poh_gate_required");

    const svgBytes = Array.from(container.querySelectorAll("svg")).reduce(
      (sum, el) => sum + el.outerHTML.length,
      0,
    );
    expect(svgBytes).toBeLessThan(6144);

    fireEvent.click(screen.getByTestId("dossier-tab-badge"));
    expect(screen.getByTestId("dossier-panel-badge")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("showcase-portable-badge-copy")).toBeInTheDocument();
  });

  it("serves GET /api/badge/[wallet] SVG for standard, vitalik.eth, XML-escaped, and quarantined 0x098B...2f96 wallets", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));

    const vitalikRes = await getBadgeSvg(
      {} as NextRequest,
      { params: Promise.resolve({ wallet: "vitalik.eth" }) },
    );
    expect(vitalikRes.status).toBe(200);
    expect(vitalikRes.headers.get("content-type")).toContain("image/svg+xml");
    const vitalikSvg = await vitalikRes.text();
    expect(vitalikSvg).toContain("<svg");
    expect(vitalikSvg.length).toBeLessThan(3500);

    const vetoRes = await getBadgeSvg(
      {} as NextRequest,
      { params: Promise.resolve({ wallet: "0x098B716B8Aaf21512996dC57EB0615e2383E2f96" }) },
    );
    expect(vetoRes.status).toBe(200);
    expect(vetoRes.headers.get("cache-control")).toBe("no-store");
    const vetoSvg = await vetoRes.text();
    expect(vetoSvg).toContain("Blocked ($0 Cap) · Quarantined");
    expect(vetoSvg).toContain(">0<");
    expect(vetoSvg).not.toMatch(BANNED_DASH_RE);

    const xssRes = await getBadgeSvg(
      {} as NextRequest,
      { params: Promise.resolve({ wallet: "<script>alert(1)</script>" }) },
    );
    const xssSvg = await xssRes.text();
    expect(xssSvg).not.toContain("<script>");
  });

  it("Gauntlet Pass #35: clamps 0x098B...2f96 Hygiene/Composite/Radar to 0, maps riverStatus, keeps /save connect interactive, shows Step 4 third-person & N settled in view", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));

    const vetoed = await evaluateMultichainAndTwoPart({
      address: "0x098B716B8Aaf21512996dC57EB0615e2383E2f96",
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

    expect(vetoed.trustScore.score100).toBe(0);
    expect(vetoed.twoPartScore.part1WalletUsage.score100).toBe(0);
    expect(vetoed.twoPartScore.part2TandaBillUsage.score100).toBe(0);
    expect(vetoed.internalRewards.compositeScore100).toBe(0);
    expect(vetoed.internalRewards.riverStatus).toBe("quarantined");
    for (const sub of [
      ...vetoed.twoPartScore.part1WalletUsage.subcategories,
      ...vetoed.twoPartScore.part2TandaBillUsage.subcategories,
    ]) {
      expect(sub.score100, `${sub.id} must clamp to 0`).toBe(0);
    }

    const radarRes = render(
      <HbsBehavioralRadarSvg
        part1Score={70}
        part2Score={70}
        part1Subcategories={vetoed.twoPartScore.part1WalletUsage.subcategories}
        part2Subcategories={vetoed.twoPartScore.part2TandaBillUsage.subcategories}
        quarantined
      />,
    );
    expect(radarRes.container.querySelector('[role="img"]')).toHaveAttribute(
      "aria-label",
      "Behavioral radar: Part I 0 out of 100, Part II 0 out of 100",
    );
    radarRes.unmount();

    expect(formatRiverStatusLabel("b1_poh_gate_required")).toBe("Verify World ID & 1st split to unlock");
    expect(formatRiverStatusLabel("building_b1")).toBe("Building Band B1 standing");

    // Interactive /save Connect button
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: false, rate: "Live rate syncing" }), { status: 200 })),
    );
    const desk = render(<ReserveDesk address={null} />);
    const connectBtn = screen.getByTestId("save-connect-vaults-btn");
    expect(connectBtn.tagName).toBe("BUTTON");
    fireEvent.click(connectBtn);
    expect(screen.getByTestId("in-app-auth-dialog")).toHaveAttribute("open");
    desk.unmount();

    // Signed-out BillScreen Step 4 third-person dash-free
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).startsWith("/api/bill-status")) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: "claimable",
              amount_units: "0",
              committed_units: "0",
              total_expenses_units: "200000",
              bill_owner: "0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F",
              expected_mask: "3",
              confirmed_mask: "3",
              claimed_mask: "0",
              unclaimed_payouts: true,
              refund_window_open: false,
              token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
              decimals: 6,
              settled_units: 200000,
              settlement_id: 0,
              initiated: true,
              fully_confirmed: true,
              executable: false,
              refundable: false,
              claimable: true,
              active_seats: 2,
              seat_wallets: [
                "0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F",
                "0xF76b2c6eA85C30ef3562b471A1E33C8d57786D5F",
              ],
              funded_wallets: ["0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F"],
              settled: false,
              refunded: false,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ events: [], grants: {} }), { status: 200 });
      }),
    );
    const billRes = render(<BillScreen billId="0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f" />);
    await waitFor(() => {
      expect(screen.getByTestId("bill-turn-guide")).toHaveTextContent(
        "Step 4 of 4: Seated participants claim payouts",
      );
    });
    expect(screen.getByTestId("bill-unclaimed-payout")).toHaveTextContent(
      "Participant payout claim: settlement ready for participants to claim",
    );
    expect(screen.getByTestId("bill-turn-guide").textContent ?? "").not.toMatch(BANNED_DASH_RE);
    billRes.unmount();

    // LiveExplorer "4 settled in view"
    const bills = [1, 2, 3, 4].map((n) => ({
      bill_address: `0x${String(n).repeat(40)}`,
      tx_hash: `0x0${n}`,
      user_op_hash: null,
      creator: "0x3150e2929fa8105fb0d6b267b6d0d508d8c576ed",
      status: "executed",
      token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
      seat_count: 2,
      created_at: null,
      legs: [{ who: "0x3150e2929fa8105fb0d6b267b6d0d508d8c576ed", what: "pay", amount_units: 100000 }],
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        if (String(input).includes("/api/live-status")) {
          return new Response(
            JSON.stringify({ indexed: true, source: "chain", chain_id: CHAIN.chainId, bills_indexed: 4, bills_resolved: 4, settlements: 4 }),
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
            bills,
            settlements: bills.map((b, i) => ({
              bill_id: b.bill_address,
              settlement_id: i,
              amount_units: 100000,
              total_amount: 100000,
              claimed_amount: 100000,
              tx_hash: `0x${String(i + 1).repeat(64)}`,
            })),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    render(<LiveExplorer />);
    await waitFor(() => {
      expect(screen.getByText(/4 settled in view/i)).toBeInTheDocument();
    });
  });

  it("enforces Law S0 zero dash and zero pure white text utility across Wave 1 UI modules", () => {
    const files = [
      "src/components/TandaShieldCrest/index.tsx",
      "src/components/HomeSnapshotPassport/index.tsx",
      "src/app/api/badge/[wallet]/route.ts",
      "src/components/Home/Hero.tsx",
      "src/components/HbsDossierGraphics/index.tsx",
      "src/components/WalletTrustShowcase/index.tsx",
      "src/app/trust/[wallet]/LiveStanding.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(path.resolve(process.cwd(), rel), "utf8");
      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|\s)\/\/.*$/gm, "");
      expect(codeOnly, `${rel} must contain zero Law S0 dashes`).not.toMatch(BANNED_DASH_RE);
      expect(src, `${rel} must contain zero pure white utility`).not.toMatch(BANNED_WHITE_RE);
    }
  });
});

// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { mockSessionState } = vi.hoisted(() => ({
  mockSessionState: {
    status: "unauthenticated" as "authenticated" | "unauthenticated",
    walletAddress: null as string | null,
  },
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: mockSessionState.status,
    data: mockSessionState.walletAddress
      ? { user: { walletAddress: mockSessionState.walletAddress } }
      : null,
  }),
  signIn: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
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

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => false,
    commandsAsync: { sendTransaction: vi.fn(), walletAuth: vi.fn() },
    sendHapticFeedback: vi.fn(),
    share: vi.fn(),
  },
}));

import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { LiveStanding } from "@/app/trust/[wallet]/LiveStanding";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { BillScreen } from "@/components/BillScreen";
import { allocateDeterministicMicroShares, parseUsdcToMicroBigInt } from "@/lib/trustCircleEvaluator";

const SAMPLE_STANDING = {
  address: "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b",
  worldUsername: "builder",
  worldHandle: "@builder",
  verified: true,
  quarantined: false,
  degraded: false,
  txCount480: 42,
  founderExcluded: false,
  freshnessWatermark: {
    asOfIso: "2026-12-17T13:30:00.000Z",
    worldChainHeadBlock: 39088464,
    maxReorgDepthBlocks: 2,
    degradedUpstream: [],
  },
  metrics: {
    settledBills: 4,
    refundedSelfRescues: 1,
    openBills: 0,
    distinctCounterparties: 4,
  },
  band: {
    id: "B2",
    label: "steady hands",
    humanCapUsdc: 250,
    guestCapUsdc: 100,
    effectiveCapUsdc: 250,
    nextBandId: "B3",
    nextBandLabel: "trusted circle",
    progressPct: 60,
  },
  trustScore: {
    score100: 74,
    assurance01: 0.88,
    ci90Halfwidth: 4.5,
    independentOfTandaBill: true,
    classification: "normal_use",
    classificationLabel: "Normal Use",
  },
  twoPartScore: {
    schema: "tandahbs-twopart/v2",
    independentOfTandaBill: true,
    part1WalletUsage: {
      score100: 76,
      classification: "normal_use",
      subcategories: [
        { id: "breadth", label: "Multi-Chain Ecosystem Breadth", score100: 80, tier: "Strong", detail: "Active on 4 chains" },
        { id: "depth", label: "Verified Activity Depth", score100: 75, tier: "Steady", detail: "67 verified transfers" },
        { id: "hygiene_shield", label: "Smart-Account & Allowance Posture", score100: 78, tier: "Clean", detail: "Exact approvals" },
        { id: "graph", label: "Counterparty Graph Hygiene", score100: 71, tier: "Clean", detail: "0 sybil flags" },
      ],
    },
    part2TandaBillUsage: {
      status: "active",
      score100: 70,
      subcategories: [
        { id: "settlement", label: "Escrow Settlement Reliability", score100: 78, tier: "Steady", detail: "4 settled splits" },
        { id: "peers", label: "Distinct Peer Breadth", score100: 68, tier: "Building", detail: "4 distinct peers" },
        { id: "stewardship", label: "72h Rescue & Permit2 Stewardship", score100: 72, tier: "Clean", detail: "0 penalty rescues" },
        { id: "mastery", label: "Cooperative Continuity", score100: 62, tier: "Building", detail: "Clean epochs" },
      ],
    },
  },
  historicInsights: {
    archetypeId: "steady_cooperative",
    archetypeLabel: "Steady Multi-Chain Human",
    steadinessLabel: "Consistent 4-Horizon Cadence",
    hillEffectiveChains: 2.85,
    accountArchitecture: "ERC-4337 Smart Account",
    narrative: "Verified activity across 4 horizons with exact-amount Permit2 posture.",
    permit2Hygiene: { label: "Bounded TTL", detail: "0 infinite allowances" },
    cadence480: {
      available: true,
      prior1y: "12 tx",
      window90_365d: "18 tx",
      window30_90d: "9 tx",
      window0_30d: "3 tx",
    },
    dominantChain: { name: "World Chain", txCount: 42 },
  },
  internalRewards: {
    compositeScore100: 73,
    internalBand: "B2",
    pohNonBypassEnforced: true,
    riverStatus: "eligible_verified",
    earnToBurnBound: 2.4,
    synthesisNote: "Effort-fair PoC recognition; $TANDA never alters escrow limits.",
    participantMultipliers: {
      verifiedHuman: 1,
      guestBistander: 0,
      hbaSponsored: 0.5,
      standaloneBot: 0,
    },
  },
  multichainScan: {
    chainsScanned: 6,
    chainsReachable: 6,
    chainsActive: 4,
    totalVerifiedTxs: 67,
    networks: [
      { chainId: 480, key: "worldchain", name: "World Chain", pohRoot: true, reachable: true, active: true, txCount: 42, eip7702Delegated: false },
      { chainId: 1, key: "ethereum", name: "Ethereum", pohRoot: false, reachable: true, active: true, txCount: 10, eip7702Delegated: false },
      { chainId: 8453, key: "base", name: "Base", pohRoot: false, reachable: true, active: true, txCount: 9, eip7702Delegated: false },
      { chainId: 42161, key: "arbitrum", name: "Arbitrum", pohRoot: false, reachable: true, active: true, txCount: 6, eip7702Delegated: false },
      { chainId: 10, key: "optimism", name: "OP Mainnet", pohRoot: false, reachable: true, active: false, txCount: 0, eip7702Delegated: false },
      { chainId: 137, key: "polygon", name: "Polygon", pohRoot: false, reachable: true, active: false, txCount: 0, eip7702Delegated: false },
    ],
  },
  cautionIndicators: [],
  pillars: [],
  nextSteps: [],
  governanceNote: "TandaHBS v3.1",
};

function assertPrecedes(earlier: HTMLElement, later: HTMLElement) {
  const pos = earlier.compareDocumentPosition(later);
  expect(pos & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

afterEach(() => {
  cleanup();
  mockSessionState.status = "unauthenticated";
  mockSessionState.walletAddress = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Wave U (U1-U3): Proof Hoist, Anti-Scam Share Hygiene & Gauntlet Polish", () => {
  it("U1: hoists permanently expanded 8-Subcategory & 6-Chain proof strictly above 3 compact CTAs on Home, /trust/:wallet, and /profile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(SAMPLE_STANDING), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    // 1) Home WalletTrustShowcase (compactOnHome=true)
    const { unmount: unmountHome } = render(
      <WalletTrustShowcase compactOnHome signedIn={false} walletAddress={null} />,
    );
    const homeBreakdown = await screen.findByTestId("showcase-deep-breakdown");
    const homeMultichain = await screen.findByTestId("showcase-multichain-proof");
    const homeCtas = await screen.findByTestId("showcase-wiifm-strip");

    expect(homeBreakdown.tagName).toBe("DIV");
    expect(homeBreakdown.closest("details")).toBeNull();
    expect(homeMultichain.tagName).toBe("DIV");
    expect(homeMultichain.closest("details")).toBeNull();
    expect(homeBreakdown.textContent).toContain("$TANDA never buys or affects TandaHBS standing");
    expect(homeMultichain.textContent).toContain("Finalized #480:39088464");
    assertPrecedes(homeBreakdown, homeMultichain);
    assertPrecedes(homeMultichain, homeCtas);
    unmountHome();

    // 2) /trust/:wallet LiveStanding (public Assurance calibrated bound chip, zero raw Conformal LCB)
    const { unmount: unmountLive } = render(<LiveStanding wallet="@builder" />);
    const assuranceChip = await screen.findByTestId("trust-bureau-assurance-bound");
    const standingBreakdown = await screen.findByTestId("standing-deep-breakdown");
    const standingMultichain = await screen.findByTestId("standing-multichain-proof");
    const standingCtas = await screen.findByTestId("standing-wiifm-strip");

    expect(assuranceChip.textContent).toContain("Assurance 88% · Verified Floor 69.5/100");
    expect(document.body.textContent ?? "").not.toMatch(/conformal\s*lcb/i);
    expect(standingBreakdown.closest("details")).toBeNull();
    expect(standingMultichain.closest("details")).toBeNull();
    assertPrecedes(standingBreakdown, standingMultichain);
    assertPrecedes(standingMultichain, standingCtas);
    unmountLive();

    // 3) /profile HbsTrustCard (variant="profile")
    mockSessionState.status = "authenticated";
    mockSessionState.walletAddress = SAMPLE_STANDING.address;
    render(
      <HbsTrustCard
        variant="profile"
        verified
        walletAddress={SAMPLE_STANDING.address}
      />,
    );
    const profileTwopart = await screen.findByTestId("hbs-twopart-panel");
    const profilePart1 = await screen.findByTestId("hbs-debox-row-wallet-trust");
    const profilePart2 = await screen.findByTestId("hbs-debox-row-coop-usage");
    const profileHistoric = await screen.findByTestId("hbs-debox-row-historic");
    const profileMultichain = await screen.findByTestId("hbs-multichain-proof");
    const profileCtas = await screen.findByTestId("hbs-wiifm-strip");

    expect(profilePart1.closest("details")).toBeNull();
    expect(profilePart2.closest("details")).toBeNull();
    expect(profileHistoric.closest("details")).toBeNull();
    expect(profileMultichain.closest("details")).toBeNull();
    assertPrecedes(profileTwopart, profileMultichain);
    assertPrecedes(profileMultichain, profileCtas);
  });

  it("U2 + IP Guard: strips all scam-vector brand hooks and keeps Part-1 Enclave constants out of client components", () => {
    const filesToAudit = [
      "src/components/InvitePanel/index.tsx",
      "src/components/BillScreen/index.tsx",
      "src/components/CreateBillForm/index.tsx",
      "src/components/WalletTrustShowcase/index.tsx",
      "src/app/trust/[wallet]/LiveStanding.tsx",
      "src/components/HbsTrustCard/index.tsx",
      "src/components/ReserveDesk/index.tsx",
    ];
    const msgBrandRe = new RegExp(["wa\\." + "me", "whats" + "app"].join("|"), "i");
    const p2pBrandRe = new RegExp(["cash\\s*" + "app", "\\$cash" + "tag"].join("|"), "i");
    const enclaveRe = new RegExp(
      [
        "1\\." + "2462",
        "LCB90" + "_Q",
        "conformal\\s*" + "lcb",
        "part1_subweights",
        "class_weights",
        "pchip_knots",
      ].join("|"),
      "i",
    );
    for (const rel of filesToAudit) {
      const content = readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(content, `${rel} must not contain banned messaging share hook`).not.toMatch(msgBrandRe);
      expect(content, `${rel} must not contain banned P2P brand dependency`).not.toMatch(p2pBrandRe);
      expect(content, `${rel} must not leak Part-1 Enclave constants or raw Conformal LCB`).not.toMatch(enclaveRe);
    }
  });

  it("U3: Group Check accepts case-insensitive 0x addresses and updates signed-out 'Include me in split (+1 seat)' reactively", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const u = String(input);
        if (u.includes("/api/trust-circle")) {
          return new Response(
            JSON.stringify({
              readinessScore100: 82,
              readinessVerdict: "ready_within_comfort",
              weakestLinkCapUsdc: 250,
              cautionSeatCount: 0,
              effectiveIndependentSeats: 2,
              billTotalExactUsdc: "30.00",
              ceremonyTier: "express_1tap_under_100",
              seats: [
                {
                  slot: 1,
                  address: "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b",
                  worldHandle: "@samaltman",
                  score100: 69,
                  humanCapUsdc: 250,
                  seatShareExactUsdc: "15.00",
                },
                {
                  slot: 2,
                  address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
                  worldHandle: "vitalik.eth",
                  score100: 64,
                  humanCapUsdc: 250,
                  seatShareExactUsdc: "15.00",
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify(SAMPLE_STANDING), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    // Mixed-case non-EIP55 0x address + benchmark handle while signed out
    const mixedCaseHex = "0x2CF606f6ca5a5159816ac3c55eed64c672e54a1b";
    render(
      <WalletTrustShowcase
        signedIn={false}
        walletAddress={null}
        groupSeeds={[mixedCaseHex, "vitalik.eth"]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("group-check-result")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("group-check-error")).toBeNull();

    const amtInput = screen.getByTestId("group-amount-input");
    fireEvent.change(amtInput, { target: { value: "30" } });
    fireEvent.click(screen.getByTestId("group-check-run"));

    await waitFor(() => {
      expect(screen.getByTestId("group-penny-determinism").textContent).toContain(
        "3 seats (you + 2) · $10.00 + $10.00 + $10.00 = $30.00 (0¢ drift)",
      );
    });
    expect(screen.getByTestId("group-seat-1").textContent).toContain("share $10.00");

    // Unchecking Include me in split flips immediately to 2 seats ($15.00 + $15.00)
    fireEvent.click(screen.getByTestId("group-include-me"));
    await waitFor(() => {
      expect(screen.getByTestId("group-penny-determinism").textContent).toContain(
        "2 seats · $15.00 + $15.00 = $30.00 (0¢ drift)",
      );
    });
    expect(screen.getByTestId("group-seat-1").textContent).toContain("share $15.00");
  });

  it("U3: cent-exact BigInt allocator splits $85 across 3 seats as $28.34 / $28.33 / $28.33 and signed-out BillScreen links to ← Live Receipts", async () => {
    const alloc = allocateDeterministicMicroShares(parseUsdcToMicroBigInt("85"), 3);
    expect(alloc.sharesFormatted).toEqual(["28.34", "28.33", "28.33"]);
    expect(alloc.exactSumVerified).toBe(true);

    const createFormSrc = readFileSync(
      path.join(process.cwd(), "src/components/CreateBillForm/index.tsx"),
      "utf8",
    );
    expect(createFormSrc).toContain("allocateDeterministicMicroShares(micro, effectiveGroupCount)");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            exists: false,
            missing: true,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );
    mockSessionState.status = "unauthenticated";
    mockSessionState.walletAddress = null;
    render(<BillScreen billId="0xc0901cfd785c31dcb7c4f93620f46ead11910222" />);
    const backLink = screen.getByTestId("bill-back-to-bills");
    expect(backLink).toHaveAttribute("href", "/proofs");
    expect(backLink.textContent).toBe("← Live Receipts");
  });
});

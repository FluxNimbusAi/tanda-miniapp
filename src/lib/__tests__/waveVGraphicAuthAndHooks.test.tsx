// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const { mockMiniKitState, mockSessionState } = vi.hoisted(() => ({
  mockMiniKitState: {
    inWorldApp: false,
    sendTransaction: vi.fn(),
    walletAuth: vi.fn(),
  },
  mockSessionState: {
    status: "unauthenticated" as "authenticated" | "unauthenticated",
    walletAddress: null as string | null,
  },
}));

vi.mock("next-auth/react", () => ({
  SessionContext: React.createContext({
    status: "unauthenticated",
    data: null,
    update: vi.fn(),
  }),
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
    isInstalled: () => mockMiniKitState.inWorldApp,
    isInWorldApp: () => mockMiniKitState.inWorldApp,
    commandsAsync: {
      sendTransaction: (...args: unknown[]) => mockMiniKitState.sendTransaction(...args),
      walletAuth: (...args: unknown[]) => mockMiniKitState.walletAuth(...args),
    },
    sendHapticFeedback: vi.fn(),
    share: vi.fn(),
  },
}));

import {
  ChainNetworkMarkSvg,
  ChainNetworkSpriteDefs,
  HbsCadenceHistogram,
  HbsCredentialHero,
  WIIFMIconSvg,
} from "@/components/HbsDossierGraphics";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { LiveStanding } from "@/app/trust/[wallet]/LiveStanding";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import { R_FUND_FROM, fundEscrowBatch, pollWriteConfirmation } from "@/lib/world/hooks";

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

const ORIG_UA = navigator.userAgent;

function setUserAgent(ua: string) {
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value: ua,
  });
}

afterEach(() => {
  cleanup();
  mockMiniKitState.inWorldApp = false;
  mockSessionState.status = "unauthenticated";
  mockSessionState.walletAddress = null;
  setUserAgent(ORIG_UA);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Wave V-GRAPHIC: HbsDossierGraphics, Law S0, UnifiedAuthDock & World Hooks", () => {
  it("renders HbsDossierGraphics SVG DOM strictly < 6,144 B with 0 Law S0 dashes across all 3 surfaces", async () => {
    const { container, unmount } = render(
      <div>
        <ChainNetworkSpriteDefs prefix="test" />
        <HbsCredentialHero
          score={74}
          lcb100={69.5}
          dialBandLabel="B2"
          scoreTestId="gfx-score"
          ringTestId="gfx-ring"
          part1Score={76}
          part2Score={70}
          part1Subcategories={SAMPLE_STANDING.twoPartScore.part1WalletUsage.subcategories}
          part2Subcategories={SAMPLE_STANDING.twoPartScore.part2TandaBillUsage.subcategories}
        >
          <span>Standing Detail</span>
        </HbsCredentialHero>
        {[480, 1, 8453, 42161, 10, 137].map((id) => (
          <ChainNetworkMarkSvg key={id} chainId={id} prefix="test" active={id === 480} />
        ))}
        <HbsCadenceHistogram cadence={{ prior1y: 12, window90_365d: 18, window30_90d: 9, window0_30d: 3 }} />
        <WIIFMIconSvg kind="split" />
        <WIIFMIconSvg kind="save" />
        <WIIFMIconSvg kind="tanda" />
      </div>,
    );

    const svgBytes = Array.from(container.querySelectorAll("svg")).reduce(
      (sum, el) => sum + el.outerHTML.length,
      0,
    );
    expect(svgBytes).toBeGreaterThan(0);
    expect(svgBytes).toBeLessThan(6144);
    expect(container.querySelectorAll("symbol").length).toBe(6);
    expect(container.querySelectorAll("use").length).toBe(6);
    unmount();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(SAMPLE_STANDING), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    // Verify zero text-white across all 15 touched files and zero Law S0 dashes in dossier/authored/UI-cleaned modules
    const touchedFiles = [
      "src/components/HbsDossierGraphics/index.tsx",
      "src/components/WalletTrustShowcase/index.tsx",
      "src/app/trust/[wallet]/LiveStanding.tsx",
      "src/components/HbsTrustCard/index.tsx",
      "src/components/UnifiedAuthDock/index.tsx",
      "src/components/OpenInWorldApp/index.tsx",
      "src/components/AuthButton/index.tsx",
      "src/components/BrowserWalletSignIn/index.tsx",
      "src/components/WorldIdVerifyCard/index.tsx",
      "src/app/page.tsx",
      "src/app/(protected)/learn/page.tsx",
      "src/app/(protected)/profile/page.tsx",
      "src/app/(protected)/save/page.tsx",
      "src/app/(protected)/create/page.tsx",
      "src/app/(protected)/circles/page.tsx",
    ];
    const strictLawS0Files = new Set([
      "src/components/HbsDossierGraphics/index.tsx",
      "src/components/WalletTrustShowcase/index.tsx",
      "src/app/trust/[wallet]/LiveStanding.tsx",
      "src/components/HbsTrustCard/index.tsx",
      "src/components/UnifiedAuthDock/index.tsx",
      "src/app/(protected)/learn/page.tsx",
    ]);
    for (const rel of touchedFiles) {
      const src = readFileSync(path.resolve(process.cwd(), rel), "utf8");
      if (strictLawS0Files.has(rel)) {
        const codeOnly = src
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/(^|\s)\/\/.*$/gm, "");
        expect(codeOnly, `${rel} runtime/UI source must contain zero Law S0 dashes`).not.toMatch(/[\u2014\u2013]|\\u201[34]|&mdash;|&ndash;/);
      }
      expect(src, `${rel} must contain zero text-white`).not.toMatch(/\btext-white\b/);
    }

    const r1 = render(<WalletTrustShowcase compactOnHome signedIn={false} walletAddress={null} />);
    await screen.findByTestId("showcase-deep-breakdown");
    expect(document.body.textContent ?? "").not.toMatch(/[\u2014\u2013]/);
    r1.unmount();

    const r2 = render(<LiveStanding wallet="@builder" />);
    await screen.findByTestId("standing-deep-breakdown");
    expect(document.body.textContent ?? "").not.toMatch(/[\u2014\u2013]/);
    r2.unmount();

    mockSessionState.status = "authenticated";
    mockSessionState.walletAddress = SAMPLE_STANDING.address;
    render(<HbsTrustCard variant="profile" verified walletAddress={SAMPLE_STANDING.address} />);
    await screen.findByTestId("hbs-twopart-panel");
    expect(document.body.textContent ?? "").not.toMatch(/[\u2014\u2013]/);
  });

  it("renders sleek 34px smoked-glass UnifiedAuthDock capsule and opens <dialog> QR on desktop instead of navigating to world.org", () => {
    setUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0");
    mockMiniKitState.inWorldApp = false;

    const { rerender } = render(
      <div>
        <UnifiedAuthDock variant="topbar" redirectPath="/save" compact />
        <OpenInWorldApp path="/save" testId="open-in-wa" className="" />
      </div>,
    );

    const dock = screen.getByTestId("unified-auth-dock");
    expect(dock).toHaveAttribute("data-auth-capsule", "true");
    expect(dock.className).toContain("h-[34px]");

    const webBtn = screen.getByTestId("auth-dock-web");
    const phoneLink = screen.getByTestId("auth-dock-phone");
    const pohLink = screen.getByTestId("auth-dock-poh");

    for (const el of [webBtn, phoneLink, pohLink]) {
      expect(el.className).toContain("h-[32px]");
      expect(el.className).toContain("min-h-[32px]");
    }
    expect(phoneLink).toHaveAttribute("href", expect.stringMatching(/^https:\/\/world\.org\//));

    // Clicking Phone on desktop opens <dialog> QR rather than navigating out to world.org geo-block
    fireEvent.click(phoneLink);
    const dlg = screen.getByTestId("phone-launch-qr-dialog");
    expect(dlg.tagName).toBe("DIALOG");
    expect(dlg).toHaveAttribute("open");
    expect(screen.getByTestId("phone-launch-qr-svg")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("phone-qr-close"));
    expect(screen.queryByTestId("phone-launch-qr-dialog")).not.toBeInTheDocument();

    // OpenInWorldApp on desktop also pops PhoneLaunchQrDialog
    const openWa = screen.getByTestId("open-in-wa");
    expect(openWa).toHaveAttribute("href", expect.stringMatching(/^https:\/\/world\.org\//));
    fireEvent.click(openWa);
    expect(screen.getByTestId("phone-launch-qr-dialog")).toHaveAttribute("open");
    fireEvent.click(screen.getByTestId("phone-qr-close"));

    // Mobile browser outside World App also opens local QR modal with zero external world.org redirect on open
    setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile");
    rerender(<UnifiedAuthDock variant="topbar" redirectPath="/create" compact />);
    fireEvent.click(screen.getByTestId("auth-dock-phone"));
    expect(screen.getByTestId("phone-launch-qr-dialog")).toHaveAttribute("open");
    fireEvent.click(screen.getByTestId("phone-qr-close"));
  });

  it("pins R_FUND_FROM 0x35308cc2, enforces Permit2 expiration bounds, and tests pollWriteConfirmation", async () => {
    expect(R_FUND_FROM).toBe("0x35308cc2");
    const sampleBill = "0x5dbda2c3270377fa6b2552c8d09a51dcc67112ca" as const;

    expect(() =>
      fundEscrowBatch(sampleBill, BigInt(1_000_000), { expiration: 1000, nowSec: 1000 }),
    ).toThrow(RangeError);
    expect(() =>
      fundEscrowBatch(sampleBill, BigInt(1_000_000), { expiration: 1301, nowSec: 1000 }),
    ).toThrow(RangeError);

    const zeroExpOps = fundEscrowBatch(sampleBill, BigInt(1_000_000), {
      expiration: 0,
      skipTokenApprove: true,
    });
    expect(zeroExpOps).toHaveLength(2);
    const boundedOps = fundEscrowBatch(sampleBill, BigInt(1_000_000), {
      expiration: 1300,
      nowSec: 1000,
      skipTokenApprove: true,
    });
    expect(boundedOps).toHaveLength(2);

    const fetchRpc = vi.fn(async () =>
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: { status: "0x1", transactionHash: "0x" + "ab".repeat(32) },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const eipRes = await pollWriteConfirmation(
      { ok: true, hash: "0x" + "ab".repeat(32), lane: "eip1193" },
      { fetchImpl: fetchRpc as unknown as typeof fetch, intervalMs: 1, timeoutMs: 200 },
    );
    expect(eipRes.confirmed).toBe(true);
    expect(eipRes.via).toBe("chain_receipt");

    const fetchRelayer = vi.fn(async () =>
      new Response(
        JSON.stringify({
          transaction: {
            status: "completed",
            transaction_hash: "0x" + "cd".repeat(32),
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const mkRes = await pollWriteConfirmation(
      { ok: true, hash: "0xuserop_123", lane: "minikit" },
      { fetchImpl: fetchRelayer as unknown as typeof fetch, intervalMs: 1, timeoutMs: 200 },
    );
    expect(mkRes.confirmed).toBe(true);
    expect(mkRes.via).toBe("minikit_relayer");
  });
});

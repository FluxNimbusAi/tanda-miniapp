// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  sessionData: { status: "unauthenticated", data: null as null | Record<string, unknown> },
  isInstalled: false,
}));

vi.mock("next-auth/react", async () => {
  const React = await import("react");
  return {
    SessionContext: React.createContext(mocks.sessionData),
    useSession: () => mocks.sessionData,
    signOut: vi.fn(),
  };
});

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => mocks.isInstalled,
    isInWorldApp: () => mocks.isInstalled,
    user: { username: "tfhreviewer" },
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import { Page } from "@/components/PageLayout";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { ReserveDesk } from "@/components/ReserveDesk";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { nextAction } from "@/lib/billLifecycle";

const root = process.cwd();
const rd = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

afterEach(() => {
  cleanup();
  mocks.isInstalled = false;
  mocks.sessionData = { status: "unauthenticated", data: null };
  delete (window as { __TANDA_MINIKIT_SIM__?: boolean }).__TANDA_MINIKIT_SIM__;
  delete (window as { MiniKit?: unknown }).MiniKit;
  delete document.documentElement.dataset.minikitWebview;
  vi.unstubAllGlobals();
});

describe("WAVE_TFH_VERIFY & Gauntlet Pass #43", () => {
  it("hides PageSignatureFooter and external topbar auth pills with >=96px host clearance in MiniKit WebView", async () => {
    (window as { __TANDA_MINIKIT_SIM__?: boolean }).__TANDA_MINIKIT_SIM__ = true;
    render(
      <Page>
        <Page.Header>
          <UnifiedAuthDock variant="topbar" redirectPath="/" compact />
        </Page.Header>
        <Page.Main>
          <p>World App body</p>
        </Page.Main>
      </Page>,
    );

    await waitFor(() => {
      expect(screen.queryByTestId("page-signature-footer")).toBeNull();
      expect(screen.getByTestId("minikit-host-pill-clearance")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("auth-dock-web")).toBeNull();
    expect(document.documentElement.dataset.minikitWebview).toBe("true");
  });

  it("shows PageSignatureFooter in standard browsers and studio credit on /profile", async () => {
    render(
      <Page>
        <Page.Main>
          <p>Browser body</p>
        </Page.Main>
      </Page>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("page-signature-footer")).toBeInTheDocument();
    });
    expect(rd("src/app/(protected)/profile/page.tsx")).toContain("profile-studio-attribution");
  });

  it("prioritizes World @username inside MiniKit WebView in HeaderAccountPill", async () => {
    mocks.isInstalled = true;
    mocks.sessionData = {
      status: "authenticated",
      data: { user: { walletAddress: "0xF76b2c6e18fE412516A9c3A39081bA411f4A6D5F" } },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ trustScore: { score100: 69 }, band: { id: "B1" } }), { status: 200 })),
    );

    render(<HeaderAccountPill />);
    await waitFor(() => {
      expect(screen.getByTestId("header-account-username")).toHaveTextContent("@tfhreviewer");
    });
  });

  it("keeps /save Reserve & Rate Calculator interactive with World (WLD) and zero dimmed CTA under MiniKit", async () => {
    (window as { MiniKit?: unknown }).MiniKit = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            vaults: [
              { id: "0x1", asset: "USDC", apy: 6.97, name: "Re7 USDC" },
              { id: "0x2", asset: "WLD", apy: 1.43, name: "Re7 WLD" },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    render(<ReserveDesk />);
    expect(screen.getByTestId("save-program-wld")).toHaveTextContent("World (WLD)");
    expect(screen.getByTestId("save-rate-calculator-panel")).toHaveTextContent("0% principal fee");
    expect(screen.getByTestId("save-v11-rollout-badge")).toHaveTextContent("V1.1 Vault Write Rollout");

    const cta = screen.getByTestId("save-deposit-cta");
    expect(cta).not.toBeDisabled();
    fireEvent.click(cta);
    await waitFor(() => {
      expect(screen.getByTestId("save-preview-receipt")).toBeInTheDocument();
    });
  });

  it("clamps quarantined /profile lookup to 0/100 and suppresses B1 progression", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            address: "0x098B716B8Aaf21512996dC57EB0615e2383E2f96",
            quarantined: true,
            registryVeto: true,
            txCount480: 0,
            verified: false,
            founderExcluded: false,
            metrics: { settledBills: 0, refundedSelfRescues: 0, openBills: 0, distinctCounterparties: 0 },
            band: { id: "B0", label: "Quarantined", effectiveCapUsdc: 0, nextBandId: "B1", nextBandLabel: "Starter", progressPct: 0 },
            trustScore: { score100: 50, independentOfTandaBill: true, classification: "risky_caution", classificationLabel: "Quarantined" },
            twoPartScore: {
              schema: "v3",
              independentOfTandaBill: true,
              part1WalletUsage: { score100: 50, classification: "risky_caution", subcategories: [{ id: "hygiene", label: "Contract Hygiene", score100: 50, tier: "flagged", detail: "Registry veto" }] },
              part2TandaBillUsage: { status: "none", score100: 0, subcategories: [] },
            },
            pillars: [],
            nextSteps: [],
          }),
          { status: 200 },
        ),
      ),
    );

    render(<HbsTrustCard variant="profile" walletAddress="0x098B716B8Aaf21512996dC57EB0615e2383E2f96" />);
    await waitFor(() => {
      expect(screen.getByTestId("hbs-active-band")).toHaveTextContent("Blocked ($0 Cap) · Quarantined · 0/100");
    });
    expect(screen.queryByText(/Standing Progression/)).toBeNull();
    expect(screen.getByTestId("hbs-twopart-panel")).toHaveTextContent("Headline Wallet Trust 0/100");
  });

  it("enforces Step 4 verbatim receipt text, BillScreen dash scrub, Explorer canary badge, cache bump, and zero legacy contacts/URLs", () => {
    const claimed = nextAction(
      [
        { event: "EscrowFunded", block: 1 },
        { event: "SeatConfirmed", block: 2, seat_id: 0 },
        { event: "SeatConfirmed", block: 3, seat_id: 1 },
        { event: "SettlementExecuted", block: 4 },
      ],
      2,
    );
    expect(claimed.note).toBe("Seated participants pull-claim payouts on-chain: the settlement event is your receipt.");

    const billScreen = rd("src/components/BillScreen/index.tsx");
    expect(billScreen).toContain("Read-only view: this bill is shown for transparency. Sign in to fund, confirm or claim.");
    expect(billScreen).not.toContain("\u2014");

    const explorer = rd("src/components/Explorer/index.tsx");
    expect(explorer).toContain("explorer-protocol-canary");
    expect(explorer).toContain("Settled ${fmtAge");
    expect(explorer).toContain("Synced ${fmtAge");

    const createForm = rd("src/components/CreateBillForm/index.tsx");
    expect(createForm).toContain("Standard Seats");
    expect(createForm).toContain("Open Table (Claim by Link)");

    expect(rd("next.config.ts")).toContain("-nl-v2-postcss-strip-2-vendor-layer");

    for (const rel of ["src/lib/config.ts", "public/llms.txt", "public/agents.md", "public/.well-known/agent.json", "SECURITY.md"]) {
      const content = rd(rel);
      expect(content, rel).not.toContain("support@fluxnimbusai.com");
      expect(content, rel).not.toContain("fluxnimbusai.com/tandabill");
    }
  });
});

// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NextRequest } from "next/server";

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { isInstalled: vi.fn(() => true), share: vi.fn(), sendHapticFeedback: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/try",
}));
vi.mock("@/lib/signInIntent", () => ({
  signInAtIntent: vi.fn(async () => {}),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: "authenticated",
    data: { user: { walletAddress: "0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F" } },
  }),
}));
vi.mock("@/components/TxLane", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/TxLane")>();
  return { ...actual, sendOps: vi.fn(async () => ({ ok: true, hash: "0xdeadbeef" })) };
});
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
vi.mock("@worldcoin/mini-apps-ui-kit-react", () => ({
  Button: ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
    <button onClick={onClick}>{children}</button>
  ),
}));

import { BillScreen } from "@/components/BillScreen";
import { StewardshipCloseoutCard } from "@/components/StewardshipCloseoutCard";
import { AdventureJourney } from "@/components/AdventureJourney";
import { GET as getQcFixOffer } from "@/app/api/qcfix-offer/route";
import { DEPLOY_STATE } from "@/config/deployState";
import { TANDA_ROUTER } from "@/config/router2a";

const OWNER = "0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F";
const PEER = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
const BILL_5D = "0x5dbda2c3270377fa6b2552c8d09a51dcc67112ca";
const BILL_40 = "0x409553ad09660a2b500be7bef563158e0d714f7f";
const BILL_5E = "0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f";
const BILL_CD = "0xcdcf3689dcd5ec478967a757e48945f38ae2d733";
const ROUTER_ADDR = TANDA_ROUTER ?? "0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("World Chain Open-Bill Stewardship & Unfunded Draft Truth", () => {
  it("suppresses reverting Refund button and shows calm 'Window closed · No funds were escrowed' on expired unfunded drafts", async () => {
    const pastExpiry = Math.floor(Date.now() / 1000) - 3600;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).startsWith("/api/bill-status")) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: "open",
              amount_units: "0",
              committed_units: "0",
              settled_units: 0,
              bill_router: "0x0000000000000000000000000000000000000000",
              bill_owner: OWNER,
              expires_at: pastExpiry,
              initiated: false,
              settled: false,
              refunded: false,
              token: DEPLOY_STATE.usdc,
              decimals: 6,
              seat_wallets: [OWNER, PEER],
              funded_wallets: [],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ events: [], grants: {} }), { status: 200 });
      }),
    );

    render(<BillScreen billId={BILL_5D} />);

    await waitFor(() => {
      expect(screen.getByTestId("bill-state").textContent).toContain("Window closed · No funds were escrowed");
    });
    expect(screen.getByTestId("bill-what-next").textContent).toContain("0.00 escrowed");
    expect(screen.queryByTestId("refund-1tap")).toBeNull();
    expect(screen.queryByTestId("action-refundExpired")).toBeNull();
    expect(screen.getByTestId("closed-receipt-proof")).toBeInTheDocument();
  });

  it("shows Community Stewardship callout and 1-tap Refund now via TandaRouter.refundExpired on funded 72h bill (0xcdcf3689...)", async () => {
    const prevChain = process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
    process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = "480";
    vi.resetModules();
    try {
      const { BillScreen: MainnetBillScreen } = await import("@/components/BillScreen");
      const { sendOps } = await import("@/components/TxLane");
      const { DEPLOY_STATE_480 } = await import("@/config/deployState");
      const pastExpiry = Math.floor(Date.now() / 1000) - 7200;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: unknown) => {
          if (String(url).startsWith("/api/bill-status")) {
            return new Response(
              JSON.stringify({
                exists: true,
                state: "funded",
                amount_units: "50000",
                committed_units: "0",
                settled_units: 0,
                bill_router: DEPLOY_STATE_480.router,
                bill_owner: OWNER,
                expires_at: pastExpiry,
                initiated: false,
                settled: false,
                refunded: false,
                token: DEPLOY_STATE_480.usdc,
                decimals: 6,
                seat_wallets: [OWNER, PEER],
                funded_wallets: [OWNER],
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
          return new Response(JSON.stringify({ events: [], grants: {} }), { status: 200 });
        }),
      );

      render(<MainnetBillScreen billId={BILL_CD} />);

      const btn = await screen.findByTestId("refund-1tap");
      expect(btn.textContent).toContain("Refund now");
      expect(screen.getByTestId("bill-stewardship-callout")).toBeInTheDocument();

      fireEvent.click(btn);
      await waitFor(() => expect(screen.getByTestId("confirm-preview")).toBeTruthy());
      fireEvent.click(screen.getByTestId("confirm-sign"));

      await waitFor(() => expect(vi.mocked(sendOps)).toHaveBeenCalledTimes(1));
      const sent = vi.mocked(sendOps).mock.calls[0][0];
      expect(sent[0].to.toLowerCase()).toBe(DEPLOY_STATE_480.router.toLowerCase());
    } finally {
      if (prevChain === undefined) delete process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
      else process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = prevChain;
      vi.resetModules();
    }
  });

  it("StewardshipCloseoutCard surfaces live actionable bills and hides settled ones", async () => {
    const pastExpiry = Math.floor(Date.now() / 1000) - 3600;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const s = String(url);
        if (s.includes(BILL_5E)) {
          return new Response(
            JSON.stringify({
              exists: true,
              executable: true,
              initiated: true,
              settled: false,
              refunded: false,
              amount_units: "0",
              committed_units: "200000",
              token: DEPLOY_STATE.usdc,
              decimals: 6,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (s.includes(BILL_CD)) {
          return new Response(
            JSON.stringify({
              exists: true,
              executable: false,
              initiated: false,
              settled: false,
              refunded: false,
              amount_units: "50000",
              expires_at: pastExpiry,
              bill_router: ROUTER_ADDR,
              token: DEPLOY_STATE.usdc,
              decimals: 6,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (s.includes(BILL_40)) {
          return new Response(
            JSON.stringify({
              exists: true,
              settled: false,
              refunded: true,
              amount_units: "0",
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            exists: true,
            initiated: false,
            settled: false,
            refunded: false,
            amount_units: "0",
            committed_units: "0",
            expires_at: Math.floor(Date.now() / 1000) + 36000,
            bill_router: "0x0000000000000000000000000000000000000000",
            token: DEPLOY_STATE.usdc,
            decimals: 6,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    render(<StewardshipCloseoutCard />);

    expect(await screen.findByTestId("stewardship-row-0x5e041ca9")).toHaveTextContent(
      "Ready to Execute · 0.20 USDC",
    );
    expect(screen.getByTestId("stewardship-row-0xcdcf3689")).toHaveTextContent(
      "72h Self-Rescue Ready · 0.05 USDC",
    );
    // Already refunded 0x409553ad must auto-omit
    expect(screen.queryByTestId("stewardship-row-0x409553ad")).toBeNull();
    // Active countdown unfunded draft 0x5dbda2c3 stays transparent as informational $0.00 row
    expect(screen.getByTestId("stewardship-row-0x5dbda2c3")).toHaveTextContent(
      "Unfunded $0.00 Draft",
    );
  });
});

describe("AdventureJourney 3-Level Graphical Arcade & 10min QCFix API", () => {
  it("renders Level 1 SVG character select, Level 2 mission grid, Level 3 node navigation, and Ungameable Boss Fork", () => {
    render(<AdventureJourney signedIn userHandle="tester" walletAddress={OWNER} />);

    const arcade = screen.getByTestId("demo-avatar-arcade");
    expect(arcade.querySelectorAll("svg").length).toBe(3);
    expect(screen.getByTestId("demo-mission-grid").querySelectorAll("svg").length).toBe(3);

    fireEvent.click(screen.getByTestId("demo-level-node-3"));
    expect(screen.getByTestId("adventure-sim-stage").textContent).toContain("one-tap claims");

    fireEvent.click(screen.getByTestId("demo-mission-2"));
    expect(screen.getByTestId("demo-boss-fork")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("demo-choice-guard"));
    expect(screen.getByTestId("demo-boss-outcome").textContent).toContain("SHIELD DEFLECTED · 0 HBS GAINED");

    fireEvent.click(screen.getByTestId("demo-choice-honest"));
    expect(screen.getByTestId("demo-boss-outcome").textContent).toContain("VALUE VERIFIED · EARN-TO-BURN UNLOCKED");
    expect(screen.getByTestId("ce-progress-strip").textContent).toContain("shield tested ✓");
    expect(screen.getByTestId("demo-stewardship-quest")).toHaveAttribute("href", "/bills");
  });

  it("GET /api/qcfix-offer rotates 10-minute slots cleanly with zero heartbeat HBS points", async () => {
    const req0 = {
      nextUrl: { searchParams: new URLSearchParams("slot=0") },
    } as unknown as NextRequest;
    const req1 = {
      nextUrl: { searchParams: new URLSearchParams("slot=1") },
    } as unknown as NextRequest;

    const r0 = await getQcFixOffer(req0);
    const r1 = await getQcFixOffer(req1);
    expect(r0.status).toBe(200);
    expect(r1.status).toBe(200);

    const b0 = await r0.json();
    const b1 = await r1.json();
    expect(b0.ok).toBe(true);
    expect(b0.immediateHeartbeatHbsPoints).toBe(0);
    expect(b0.costPolicy).toBe("local_zero_burn_first_escalate_on_defect_only");
    expect(b0.offer.qcPhaseMinutes).toBe(5);
    expect(b0.offer.fixPhaseMinutes).toBe(5);
    expect(b0.offer.surface.id).not.toBe(b1.offer.surface.id);
    expect(b0.offer.qcNode.id).not.toBe(b0.offer.fixNode.id);
  });

  it("StewardshipCloseoutCard stays collapsed on $0.00 drafts only and opens when funded action exists", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            exists: true,
            initiated: false,
            settled: false,
            refunded: false,
            amount_units: "0",
            committed_units: "0",
            expires_at: Math.floor(Date.now() / 1000) + 36000,
            bill_router: "0x0000000000000000000000000000000000000000",
            token: DEPLOY_STATE.usdc,
            decimals: 6,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    render(
      <StewardshipCloseoutCard
        candidates={[{ address: BILL_5D, label: "Bill 0x5dbd…12ca", subtitle: "Draft" }]}
      />,
    );
    await screen.findByTestId("stewardship-row-0x5dbda2c3");
    const details = screen.getByTestId("stewardship-closeout-card") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.textContent).toContain("All Funded Escrows Clear ✓");
  });

  it("AdventureJourney supports compactOnHome, progressive steppedScreens flow, and 1-tap friendly tester share", async () => {
    const { MiniKit } = await import("@worldcoin/minikit-js");
    vi.mocked(MiniKit.share).mockClear();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const { unmount } = render(<AdventureJourney signedIn compactOnHome />);
    expect(screen.getByTestId("home-launch-try")).toHaveAttribute("href", "/learn"); // U6-C: demo relocated /try -> /learn
    expect(screen.queryByTestId("demo-screen-stepper")).toBeNull();
    unmount();

    window.history.replaceState({}, "", "/try?invited=1&persona=venture");
    render(<AdventureJourney signedIn userHandle="tester" walletAddress={OWNER} defaultOpen steppedScreens />);

    expect(screen.getByTestId("demo-invited-banner")).toBeInTheDocument();
    expect(screen.getByTestId("demo-screen-stepper")).toBeInTheDocument();

    const s1 = screen.getByTestId("demo-screen-1") as HTMLDetailsElement;
    const s2 = screen.getByTestId("demo-screen-2") as HTMLDetailsElement;
    const s3 = screen.getByTestId("demo-screen-3") as HTMLDetailsElement;
    expect(s1.open).toBe(true);
    expect(s2.open).toBe(false);
    expect(s3.open).toBe(false);

    fireEvent.click(screen.getByTestId("persona-agent"));
    expect(s1.open).toBe(false);
    expect(s2.open).toBe(true);

    fireEvent.click(screen.getByTestId("demo-mission-2"));
    expect(s2.open).toBe(false);
    expect(s3.open).toBe(true);
    expect(screen.getByTestId("demo-boss-fork")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("demo-share-tester"));
    await waitFor(() => expect(screen.getByTestId("demo-share-status")).toHaveTextContent("Tester invite link ready to share ✓"));
    expect(MiniKit.share).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://app.tandabill.world/try?invited=1&persona=agent",
      }),
    );

    vi.mocked(MiniKit.isInstalled).mockReturnValueOnce(false);
    fireEvent.click(screen.getByTestId("demo-share-tester"));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const sharedText = String((writeText.mock.calls[0] as unknown[])[0] ?? "");
    expect(sharedText).toContain("https://app.tandabill.world/try?invited=1&persona=agent");
  });
});

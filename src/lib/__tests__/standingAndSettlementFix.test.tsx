// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getAddress } from "viem";
import type { NextRequest } from "next/server";

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { isInstalled: vi.fn(() => true), share: vi.fn(), sendHapticFeedback: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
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
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { DEPLOY_STATE } from "@/config/deployState";
import { GET as getHbsStanding } from "@/app/api/hbs-standing/route";

const BILL_5E = "0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f";
const OWNER = "0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F";
const PEER = "0xF76b2c6eA85C30ef3562b471A1E33C8d57786D5F";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("World Chain settlement fixes (Bill 0x5e04... & pull claim UX)", () => {
  it("shows committed 0.20 USDC escrow, hides PingUnfunded/Confirm/Refund, and routes Execute via factory.callBill", async () => {
    const { sendOps } = await import("@/components/TxLane");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).startsWith("/api/bill-status")) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: "executable",
              amount_units: "0",
              committed_units: "200000",
              total_expenses_units: "200000",
              bill_router: "0x0000000000000000000000000000000000000000",
              bill_owner: OWNER,
              expected_mask: "3",
              confirmed_mask: "3",
              claimed_mask: "0",
              unclaimed_payouts: false,
              refund_window_open: false,
              token: DEPLOY_STATE.usdc,
              decimals: 6,
              settled_units: 0,
              settlement_id: 0,
              initiated: true,
              fully_confirmed: true,
              executable: true,
              refundable: true,
              claimable: false,
              active_seats: 2,
              seat_wallets: [OWNER, PEER],
              funded_wallets: [OWNER],
              settled: false,
              refunded: false,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ events: [], grants: {} }), { status: 200 });
      }),
    );

    render(<BillScreen billId={BILL_5E} />);

    await waitFor(() => {
      expect(screen.getByTestId("bill-money").textContent).toContain("0.20 USDC committed in escrow");
    });
    expect(screen.getByTestId("bill-state").textContent).toContain("Confirmed");
    expect(screen.queryByTestId("bill-unfunded-seats")).toBeNull();
    expect(screen.queryByTestId("action-confirm")).toBeNull();
    expect(screen.queryByTestId("action-refund")).toBeNull();
    expect(screen.getByTestId("bill-roster").textContent).toContain("Confirmed ✓");

    fireEvent.click(screen.getByTestId("action-execute"));
    await waitFor(() => expect(screen.getByTestId("confirm-preview")).toBeTruthy());
    fireEvent.click(screen.getByTestId("confirm-sign"));

    await waitFor(() => expect(vi.mocked(sendOps)).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(sendOps).mock.calls[0][0];
    expect(sent[0].to.toLowerCase()).toBe(DEPLOY_STATE.factory.toLowerCase());
  });

  it("exposes Claim my payout banner when executed pull-settlement has unclaimed seats", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).startsWith("/api/bill-status")) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: "executed",
              amount_units: "0",
              committed_units: "0",
              bill_router: "0x0000000000000000000000000000000000000000",
              bill_owner: OWNER,
              expected_mask: "3",
              confirmed_mask: "3",
              claimed_mask: "0",
              unclaimed_payouts: true,
              token: DEPLOY_STATE.usdc,
              decimals: 6,
              settled_units: 200000,
              settlement_id: 0,
              initiated: true,
              fully_confirmed: true,
              executable: false,
              refundable: false,
              claimable: true,
              active_seats: 2,
              seat_wallets: [OWNER, PEER],
              funded_wallets: [OWNER],
              settled: true,
              refunded: false,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ events: [], grants: {} }), { status: 200 });
      }),
    );

    render(<BillScreen billId={BILL_5E} />);
    const btn = await screen.findByTestId("claim-payout-btn");
    expect(btn.textContent).toContain("Claim my payout");
    expect(screen.getByTestId("split-again")).toBeTruthy();
  });
});

describe("Personal TandaHBS Standing API & HbsTrustCard integration", () => {
  it("rejects malformed address with 400 and returns 5 pillars + proprietary pledge for valid address", async () => {
    const badReq = { nextUrl: { searchParams: new URLSearchParams("") } } as unknown as NextRequest;
    const badRes = await getHbsStanding(badReq);
    expect(badRes.status).toBe(400);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: "0x12" },
            { jsonrpc: "2.0", id: 2, result: "0x" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );
    const okReq = {
      nextUrl: { searchParams: new URLSearchParams(`address=${getAddress(OWNER)}&verified=1`) },
    } as unknown as NextRequest;
    const okRes = await getHbsStanding(okReq);
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      pillars: unknown[];
      nextSteps: string[];
      governanceNote: string;
    };
    expect(body.pillars).toHaveLength(5);
    expect(body.nextSteps.length).toBeGreaterThanOrEqual(1);
    expect(body.governanceNote).toMatch(/proprietary/i);
  });

  it("renders standing pillars, next-step guidance, and pre-filled wallet link on HbsTrustCard profile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            address: OWNER.toLowerCase(),
            txCount480: 18,
            verified: true,
            founderExcluded: false,
            metrics: {
              settledBills: 4,
              refundedSelfRescues: 1,
              openBills: 0,
              distinctCounterparties: 3,
            },
            band: {
              id: "B2",
              label: "steady hands",
              effectiveCapUsdc: 250,
              nextBandId: "B3",
              nextBandLabel: "proven pattern",
              progressPct: 35,
            },
            pillars: [
              {
                id: "reliability",
                label: "Settlement Reliability",
                tier: "Established",
                fillPct: 72,
                summary: "4 verified settlements completed via claimSettlement().",
              },
            ],
            nextSteps: ["Keep settling across distinct peers toward B3."],
            governanceNote: "Proprietary AI calibration.",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    render(<HbsTrustCard variant="profile" verified walletAddress={OWNER} />);
    await waitFor(() => {
      expect(screen.getByTestId("hbs-active-band").textContent).toContain("B2");
    });
    expect(screen.getByTestId("hbs-standing-pillars")).toBeTruthy();
    expect(screen.getByTestId("hbs-full-report-link").getAttribute("href")).toContain(
      `?address=${encodeURIComponent(OWNER)}`,
    );
  });

  it("supports ?target= query param alias on GET /api/hbs-standing", async () => {
    const req = {
      nextUrl: new URL("https://app.tandabill.world/api/hbs-standing?target=0xb3d6c7745d84bcd845dbbc996994fe698dd171f8"),
      headers: new Headers(),
    } as unknown as NextRequest;
    const res = await getHbsStanding(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.address).toBe("0xb3d6c7745d84bcd845dbbc996994fe698dd171f8");
    expect(body.founderExcluded).toBe(true);
  });

  it("enforces /rewards temporary redirect, Night Ledger UserInfo, accessible H1s, and protected skip-link", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const rd = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

    const nextConfig = rd("next.config.ts");
    expect(nextConfig).toMatch(/source:\s*'\/rewards'[^}]*destination:\s*'https:\/\/tandabill\.world\/whitepaper\/'[^}]*permanent:\s*false/);
    expect(nextConfig).not.toMatch(/source:\s*'\/rewards'[^}]*status:\s*307/);

    const userInfo = rd("src/components/UserInfo/index.tsx");
    expect(userInfo).toMatch(/bg-\[#171E2C\]/);
    expect(userInfo).not.toContain("border-line");
    expect(userInfo).not.toContain("border-gray-200");
    expect(userInfo).not.toContain("capitalize");
    expect(userInfo).toContain("min-h-[44px]");

    const createPage = rd("src/app/(protected)/create/page.tsx");
    expect(createPage).toMatch(/<(?:V3TopBar|AppTabShell)[\s\S]{0,120}title="(?:New|TandaBill)"/);

    const tryPage = rd("src/app/(protected)/learn/page.tsx");
    expect(tryPage).toContain("<TryDinnerTableHero");

    const protectedLayout = rd("src/app/(protected)/layout.tsx");
    expect(protectedLayout).toContain('href="#main-content"');
    expect(protectedLayout).toContain("skip-link");
  });
});


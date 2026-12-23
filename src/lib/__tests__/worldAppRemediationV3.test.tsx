// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { decodeFunctionData, getAddress, parseAbi } from "viem";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = "480";
});

const LEGACY_BILL = getAddress("0x5dbda2c3270377fa6b2552c8d09a51dcc67112ca");
const ROUTER_BILL = getAddress("0xabe5154c7dab3ef075abf656f4becabbd554208e");
const NEW_ROUTER_BILL = getAddress("0x4444000000000000000000000000000000004444");
const PEER_CREATOR = getAddress("0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F");
const VIEWER_ADDR = getAddress("0xb3d6c7745D84bCD845dbbc996994fE698Dd171F8");
const SETTLED_BILL = getAddress("0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f");
const USDC_480 = getAddress("0x79A02482A880bCE3F13e09Da970dC34db4CD24d1");
const WLD_480 = getAddress("0x2cFc85d8E48F8EAB294be644d9E25C3030863003");

const { sessionState, routerPushMock, sendOpsMock } = vi.hoisted(() => ({
  sessionState: {
    status: "authenticated" as "authenticated" | "unauthenticated" | "loading",
    walletAddress: "0xb3d6c7745D84bCD845dbbc996994fE698Dd171F8",
  },
  routerPushMock: vi.fn(),
  sendOpsMock: vi.fn<
    (ops: Array<{ to: string; data: string }>) => Promise<
      | { ok: true; hash: string }
      | { ok: false; reason: "failed" | "rejected" | "not_ready"; detail: string }
    >
  >(async () => ({
    ok: true as const,
    hash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  })),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: sessionState.status,
    data: sessionState.walletAddress
      ? { user: { walletAddress: sessionState.walletAddress } }
      : null,
  }),
  signIn: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPushMock,
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/bills",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/TxLane", () => ({
  sendOps: sendOpsMock,
}));

vi.mock("@/components/Verify", () => ({
  Verify: () => <div data-testid="verify-mock">World ID mock</div>,
}));

vi.mock("@/components/SettlementTimeline", () => ({
  SettlementTimeline: ({ bill }: { bill: string }) => (
    <div data-testid="settlement-timeline" data-bill={bill} />
  ),
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => true,
    commandsAsync: { sendTransaction: vi.fn(), walletAuth: vi.fn() },
    sendHapticFeedback: vi.fn(),
    share: vi.fn(),
  },
}));

vi.mock("@worldcoin/mini-apps-ui-kit-react", () => ({
  Button: ({ onClick, children }: { onClick?: () => void; children?: React.ReactNode }) => (
    <button onClick={onClick}>{children}</button>
  ),
}));

vi.mock("@/lib/useUserOpStatus", () => ({
  useUserOpStatus: () => {
    const [snapshot, setSnapshot] = useState<{
      stage: "idle" | "pending" | "mined" | "indexed" | "failed";
      terminal: boolean;
      seq: number;
      billAddress?: string;
    }>({
      stage: "idle",
      terminal: false,
      seq: 0,
    });
    return {
      snapshot,
      track: vi.fn((_hash: string, ctx?: { bill?: string }) => {
        setSnapshot({
          stage: "indexed",
          terminal: true,
          seq: 1,
          billAddress: ctx?.bill ?? NEW_ROUTER_BILL,
        });
      }),
      retry: vi.fn(),
      reset: vi.fn(() => {
        setSnapshot({ stage: "idle", terminal: false, seq: 0 });
      }),
      stage: snapshot.stage,
      terminal: snapshot.terminal,
      isTracking: false,
    };
  },
}));

import { BillScreen } from "@/components/BillScreen";
import { BillsDashboard } from "@/components/BillsDashboard";
import { DEPLOY_STATE_480 } from "@/config/deployState";
import { BILL_CTX_KEY, CONTACT_MEM_KEY, readBillContext } from "@/lib/billContextMemory";
import { classifyTxError, narrateTxError } from "@/lib/txErrorNarrator";
import { fundEscrowBatch } from "@/lib/world/hooks";

const PERMIT2_APPROVE_ABI = parseAbi([
  "function approve(address token, address spender, uint160 amount, uint48 expiration)",
]);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubBillFetch(
  billRouter: string,
  statusOverrides: Record<string, unknown> = {},
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/bill-status")) {
        return jsonResponse({
          exists: true,
          state: "created",
          amount_units: "0",
          committed_units: "0",
          total_expenses_units: "0",
          settled_units: "0",
          bill_router: billRouter,
          bill_owner: PEER_CREATOR,
          seat_wallets: [PEER_CREATOR, VIEWER_ADDR],
          active_seats: 2,
          token: USDC_480,
          decimals: 6,
          initiated: false,
          fully_confirmed: false,
          executable: false,
          refundable: false,
          claimable: false,
          settled: false,
          refunded: false,
          expires_at: Math.floor(Date.now() / 1000) + 3600 * 48,
          ...statusOverrides,
        });
      }
      if (url.includes("/api/bills-for")) {
        return jsonResponse({
          address: VIEWER_ADDR,
          bills: [
            {
              bill_id: SETTLED_BILL,
              status: "executed",
              amount_units: "200000",
              counterparty: PEER_CREATOR.toLowerCase(),
              token: USDC_480,
              decimals: 6,
            },
            {
              bill_id: LEGACY_BILL,
              status: "Joined",
              amount_units: "0",
              counterparty: PEER_CREATOR.toLowerCase(),
              token: USDC_480,
              decimals: 6,
            },
          ],
          source: "chain",
        });
      }
      if (url.includes("/api/usernames") || url.includes("usernames.worldcoin.org/api/v1/query")) {
        return jsonResponse([]);
      }
      if (url.includes("/api/settlements")) {
        return jsonResponse({ settlements: [], events: [], seats: [], total_settlements: 0 });
      }
      if (url.includes("/api/seat-grants")) {
        return jsonResponse({ grants: {} });
      }
      return jsonResponse({});
    }),
  );
}

describe("World App permit_deadline_too_long fix & consumer P2P UX upgrades", () => {
  beforeEach(() => {
    window.localStorage.removeItem(BILL_CTX_KEY);
    window.localStorage.removeItem(CONTACT_MEM_KEY);
    window.history.replaceState({}, "", `/bills/${LEGACY_BILL}`);
    routerPushMock.mockClear();
    sendOpsMock.mockReset();
    sendOpsMock.mockImplementation(async () => ({
      ok: true as const,
      hash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("hides CLI upgrade warning pre-emptively and routes both legacy & router bills inside World App with 2-leg expiration=0 Permit2 batch", async () => {
    for (const [billId, routerAddr] of [
      [LEGACY_BILL, "0x0000000000000000000000000000000000000000"],
      [ROUTER_BILL, DEPLOY_STATE_480.router],
    ] as const) {
      cleanup();
      sendOpsMock.mockClear();
      stubBillFetch(routerAddr);
      render(<BillScreen billId={billId} />);

      const fundInput = (await screen.findByTestId("amount-fund")) as HTMLInputElement;
      await waitFor(() => {
        expect(fundInput.value).toBe("0.10");
      });

      // Never pre-emptively block allowlisted open bills
      expect(screen.queryByTestId("bill-legacy-rail-upgrade")).toBeNull();
      expect(screen.getByTestId("bill-wayfinding-bar")).toBeInTheDocument();
      expect(screen.getByTestId("bill-back-to-bills")).toHaveAttribute("href", "/profile#splits");

      fireEvent.click(screen.getByTestId("action-fund"));
      const eip712 = await screen.findByTestId("guardian-eip712");
      expect(screen.getByRole("dialog").textContent).toContain(billId.slice(0, 10));
      expect(eip712.textContent).not.toContain("Same-transaction only");
      expect(eip712.textContent).toContain(DEPLOY_STATE_480.router);

      fireEvent.click(screen.getByRole("button", { name: /Looks right — sign/i }));

      await waitFor(() => expect(sendOpsMock).toHaveBeenCalledTimes(1));
      const ops = sendOpsMock.mock.calls[0]?.[0] ?? [];
      expect(ops).toHaveLength(3);
      expect(ops[0].to.toLowerCase()).toBe(DEPLOY_STATE_480.permit2.toLowerCase());
      expect(ops[1].to.toLowerCase()).toBe(DEPLOY_STATE_480.router.toLowerCase());
      expect(ops[2].to.toLowerCase()).toBe(DEPLOY_STATE_480.permit2.toLowerCase());

      const decoded = decodeFunctionData({
        abi: PERMIT2_APPROVE_ABI,
        data: ops[0].data as `0x${string}`,
      });
      expect(decoded.functionName).toBe("approve");
      expect((decoded.args?.[0] as string).toLowerCase()).toBe(USDC_480.toLowerCase());
      expect((decoded.args?.[1] as string).toLowerCase()).toBe(DEPLOY_STATE_480.router.toLowerCase());
      expect(Number(decoded.args?.[2])).toBe(100000);
      expect(Number(decoded.args?.[3])).toBeGreaterThan(0);

      const decodedClear = decodeFunctionData({
        abi: PERMIT2_APPROVE_ABI,
        data: ops[2].data as `0x${string}`,
      });
      expect(decodedClear.functionName).toBe("approve");
      expect((decodedClear.args?.[0] as string).toLowerCase()).toBe(USDC_480.toLowerCase());
      expect((decodedClear.args?.[1] as string).toLowerCase()).toBe(DEPLOY_STATE_480.router.toLowerCase());
      expect(Number(decodedClear.args?.[2])).toBe(0);
      expect(Number(decodedClear.args?.[3])).toBe(0);
    }
  });

  it("raises reactive invalid_contract upgrade recovery card ONLY after World App rejects with invalid_contract", async () => {
    stubBillFetch("0x0000000000000000000000000000000000000000");
    sendOpsMock
      .mockResolvedValueOnce({
        ok: false,
        reason: "failed",
        detail: "invalid_contract: target missing",
      })
      .mockResolvedValueOnce({
        ok: true,
        hash: "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
      });

    render(<BillScreen billId={LEGACY_BILL} />);
    await waitFor(() => {
      expect((screen.getByTestId("amount-fund") as HTMLInputElement).value).toBe("0.10");
    });

    expect(screen.queryByTestId("bill-legacy-rail-upgrade")).toBeNull();

    fireEvent.click(screen.getByTestId("action-fund"));
    fireEvent.click(await screen.findByRole("button", { name: /Looks right — sign/i }));

    const upgradeCard = await screen.findByTestId("bill-legacy-rail-upgrade");
    expect(upgradeCard).toBeInTheDocument();
    const launchBtn = screen.getByTestId("bill-recreate-router-cta");
    expect(launchBtn.textContent).toContain("Launch World App bill (0.20 USDC)");

    fireEvent.click(launchBtn);
    await waitFor(() => expect(sendOpsMock).toHaveBeenCalledTimes(2));
    const recreateOps = sendOpsMock.mock.calls[1]?.[0] ?? [];
    expect(recreateOps[0].to.toLowerCase()).toBe(DEPLOY_STATE_480.router.toLowerCase());
    await waitFor(() => {
      expect(routerPushMock).toHaveBeenCalledWith(`/bills/${NEW_ROUTER_BILL}?amount=0.20`);
    });
    expect(readBillContext(NEW_ROUTER_BILL)?.plannedAmount).toBe("0.20");
  });

  it("renders participant turn clarity when escrow is funded and waiting on creator, plus preserves GuardianVision DOM position and 390px wrapping", async () => {
    stubBillFetch("0x0000000000000000000000000000000000000000", {
      state: "funded",
      amount_units: "100000",
      total_expenses_units: "0",
      funded_wallets: [VIEWER_ADDR],
    });
    render(<BillScreen billId={LEGACY_BILL} />);

    const turnGuide = await screen.findByTestId("bill-turn-guide");
    expect(screen.getByTestId("bill-turn-pill").textContent).toContain("Waiting on creator");
    expect(turnGuide.textContent).toContain("0x3150…084F");
    expect(turnGuide.textContent).toContain("Step 3");

    // Viewer can still verify DOM placement of GuardianVision when tapping Fund
    fireEvent.change(screen.getByTestId("amount-fund"), { target: { value: "0.10" } });
    fireEvent.click(screen.getByTestId("action-fund"));
    const eip712 = await screen.findByTestId("guardian-eip712");
    const nextAction = screen.getByTestId("bill-next-action");
    const verifyBlock = screen.getByTestId("action-verify");
    const advDrawer = screen.getByTestId("bill-advanced-drawer");

    expect(
      Boolean(nextAction.compareDocumentPosition(eip712) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(eip712.compareDocumentPosition(verifyBlock) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(eip712.compareDocumentPosition(advDrawer) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(eip712.className).toContain("grid-cols-[auto_minmax(0,1fr)]");
    const dds = Array.from(eip712.querySelectorAll("dd"));
    expect(dds[0].className).toContain("break-all");
    expect(dds[3].className).toContain("break-all");
  });

  it("fundEscrowBatch defaults Permit2 expiration to 0 (same-tx law), supports WLD token override, and narrateTxError translates permit_deadline_too_long", () => {
    const usdcOps = fundEscrowBatch(LEGACY_BILL, BigInt(100000));
    expect(usdcOps).toHaveLength(3);
    const decodedUsdc = decodeFunctionData({
      abi: PERMIT2_APPROVE_ABI,
      data: usdcOps[1].data as `0x${string}`,
    });
    expect(decodedUsdc.functionName).toBe("approve");
    expect(Number(decodedUsdc.args?.[3])).toBe(0);

    const wldOps = fundEscrowBatch(LEGACY_BILL, BigInt("20000000000000000"), {
      token: WLD_480,
      expiration: 0,
      skipTokenApprove: true,
    });
    expect(wldOps).toHaveLength(2);
    const decodedWld = decodeFunctionData({
      abi: PERMIT2_APPROVE_ABI,
      data: wldOps[0].data as `0x${string}`,
    });
    expect((decodedWld.args?.[0] as string).toLowerCase()).toBe(WLD_480.toLowerCase());
    expect(Number(decodedWld.args?.[3])).toBe(0);

    expect(classifyTxError("failed: Transaction failed: permit_deadline_too_long")).toBe(
      "permit_deadline_too_long",
    );
    const permitMsg = narrateTxError("failed: Transaction failed: permit_deadline_too_long");
    expect(permitMsg).toMatch(/approval window/i);
    expect(permitMsg).toMatch(/zero funds moved/i);
    expect(permitMsg).not.toContain("permit_deadline_too_long");

    const invalidContractMsg = narrateTxError("invalid_contract: entrypoint missing");
    expect(invalidContractMsg).not.toMatch(/Update the World App/i);
    expect(invalidContractMsg).toMatch(/nothing was sent and zero funds moved/i);
  });

  it("BillsDashboard filters Needs action vs Completed cleanly and preserves all rows by default", async () => {
    stubBillFetch("0x0000000000000000000000000000000000000000");
    render(<BillsDashboard address={VIEWER_ADDR} />);

    const bar = await screen.findByTestId("bills-filter-bar");
    expect(within(bar).getByTestId("bills-filter-all").textContent).toBe("All (2)");
    expect(within(bar).getByTestId("bills-filter-action").textContent).toBe("Needs action (1)");
    expect(within(bar).getByTestId("bills-filter-settled").textContent).toBe("Completed (1)");

    expect(screen.getByTestId("bills-group-active")).toBeInTheDocument();
    expect(screen.getByTestId("bills-group-settled")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("bills-filter-action"));
    expect(screen.getByTestId("bills-group-active")).toBeInTheDocument();
    expect(screen.queryByTestId("bills-group-settled")).toBeNull();

    fireEvent.click(screen.getByTestId("bills-filter-settled"));
    expect(screen.queryByTestId("bills-group-active")).toBeNull();
    expect(screen.getByTestId("bills-group-settled")).toBeInTheDocument();
  });
});

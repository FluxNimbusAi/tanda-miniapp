// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const { sessionState, routerPushMock, sendOpsMock } = vi.hoisted(() => ({
  sessionState: {
    status: "authenticated" as "authenticated" | "unauthenticated" | "loading",
    walletAddress: "0xb3d6c7745D84bCD845dbbc996994fE698Dd171F8",
  },
  routerPushMock: vi.fn(),
  sendOpsMock: vi.fn<
    (ops: Array<{ to: string; data: string }>) => Promise<{ ok: true; hash: string }>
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
import { DEPLOY_STATE_480 } from "@/config/deployState";
import { BILL_CTX_KEY, CONTACT_MEM_KEY, readBillContext } from "@/lib/billContextMemory";
import { narrateTxError } from "@/lib/txErrorNarrator";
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

function stubBillFetch(billRouter: string) {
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
          ],
          source: "chain",
        });
      }
      if (url.includes("usernames.worldcoin.org/api/v1/query")) {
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

describe("World App remediation v3 — CLI draft upgrade, inline GuardianVision, 1-seat prefill, EIP-55", () => {
  beforeEach(() => {
    window.localStorage.removeItem(BILL_CTX_KEY);
    window.localStorage.removeItem(CONTACT_MEM_KEY);
    window.history.replaceState({}, "", `/bills/${LEGACY_BILL}`);
    routerPushMock.mockClear();
    sendOpsMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows 1-tap CLI draft upgrade card on unfunded bill_router=0x0, dispatches router createBill, and hides card on router-bound bills", async () => {
    stubBillFetch("0x0000000000000000000000000000000000000000");
    render(<BillScreen billId={LEGACY_BILL} />);

    const upgradeCard = await screen.findByTestId("bill-legacy-rail-upgrade");
    const nextAction = screen.getByTestId("bill-next-action");
    expect(
      Boolean(
        upgradeCard.compareDocumentPosition(nextAction) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    // Wait for 1-seat share prefill (0.10 USDC) + 0.20 full history total on upgrade CTA
    const launchBtn = screen.getByTestId("bill-recreate-router-cta");
    await waitFor(() => {
      expect(launchBtn.textContent).toContain("Launch World App bill (0.20 USDC)");
    });

    fireEvent.click(launchBtn);

    await waitFor(() => expect(sendOpsMock).toHaveBeenCalledTimes(1));
    const sentOps = sendOpsMock.mock.calls[0]?.[0] ?? [];
    expect(sentOps[0].to.toLowerCase()).toBe(DEPLOY_STATE_480.router.toLowerCase());
    expect(sentOps[0].to.toLowerCase()).not.toBe(DEPLOY_STATE_480.factory.toLowerCase());

    await waitFor(() => {
      expect(routerPushMock).toHaveBeenCalledWith(
        `/bills/${NEW_ROUTER_BILL}?amount=0.20`,
      );
    });
    expect(readBillContext(NEW_ROUTER_BILL)?.plannedAmount).toBe("0.20");

    // Router-bound bills must NOT display the legacy upgrade warning
    cleanup();
    stubBillFetch(DEPLOY_STATE_480.router);
    render(<BillScreen billId={ROUTER_BILL} />);
    await screen.findByTestId("bill-next-action");
    expect(screen.queryByTestId("bill-legacy-rail-upgrade")).toBeNull();
  });

  it("renders 1-seat share (0.10) + EIP-55 0x3150…084F, mounts GuardianVisionCard above Verify/Details, displays billId Spender, and wraps 42-char addresses", async () => {
    stubBillFetch("0x0000000000000000000000000000000000000000");
    render(<BillScreen billId={LEGACY_BILL} />);

    const fundInput = (await screen.findByTestId("amount-fund")) as HTMLInputElement;
    await waitFor(() => {
      expect(fundInput.value).toBe("0.10");
    });

    expect(screen.getByTestId("amount-prefill-source").textContent).toContain(
      "Suggested your 1-seat share (0.10 USDC) from last 0.20 USDC split with 0x3150…084F",
    );
    const presets = screen.getByTestId("fund-quick-presets");
    expect(presets.textContent).toContain("My 1-seat share (0.10 USDC)");
    expect(presets.textContent).toContain("Last w/ 0x3150…084F (0.20 USDC)");

    // Tap Fund escrow (Sign 0.10 USDC) -> GuardianVisionCard mounts directly below bill-next-action
    const signBtn = screen.getByTestId("action-fund");
    expect(signBtn.textContent).toBe("Sign 0.10 USDC");
    fireEvent.click(signBtn);

    const eip712 = await screen.findByTestId("guardian-eip712");
    const nextAction = screen.getByTestId("bill-next-action");
    const verifyBlock = screen.getByTestId("action-verify");
    const advDrawer = screen.getByTestId("bill-advanced-drawer");

    // DOM order: bill-next-action -> guardian-eip712 -> action-verify -> bill-advanced-drawer
    expect(
      Boolean(
        nextAction.compareDocumentPosition(eip712) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(
      Boolean(
        eip712.compareDocumentPosition(verifyBlock) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(
      Boolean(
        eip712.compareDocumentPosition(advDrawer) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    // Accurate Permit2 spender: legacy bill shows billId (NOT factory)
    expect(eip712.textContent).toContain(LEGACY_BILL);
    expect(eip712.textContent).not.toContain(DEPLOY_STATE_480.factory);

    // Responsive 390px wrapping guards: grid-cols-[auto_minmax(0,1fr)] + break-all + min-w-0
    expect(eip712.className).toContain("grid-cols-[auto_minmax(0,1fr)]");
    const dds = Array.from(eip712.querySelectorAll("dd"));
    expect(dds[0].className).toContain("break-all");
    expect(dds[0].className).toContain("min-w-0");
    expect(dds[3].className).toContain("break-all");
    expect(dds[3].className).toContain("min-w-0");
  });

  it("fundEscrowBatch defaults Permit2 expiration above current unix timestamp and narrateTxError never blames user World App version", () => {
    const ops = fundEscrowBatch(LEGACY_BILL, BigInt(100000));
    expect(ops).toHaveLength(3);
    const decoded = decodeFunctionData({
      abi: PERMIT2_APPROVE_ABI,
      data: ops[1].data as `0x${string}`,
    });
    expect(decoded.functionName).toBe("approve");
    const expSec = Number(decoded.args?.[3]);
    expect(expSec).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const msg = narrateTxError("invalid_contract: entrypoint missing");
    expect(msg).not.toMatch(/Update the World App/i);
    expect(msg).toMatch(/nothing was sent and zero funds moved/i);
    expect(msg).toMatch(/World App rail bill/i);
  });
});

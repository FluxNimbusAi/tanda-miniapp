// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getAddress } from "viem";

const VIEWER_ADDR = getAddress("0x315000000000000000000000000000000000084f");
const ALEX_ADDR = getAddress("0xb3d60000000000000000000000000000000071f8");
const MAYA_ADDR = getAddress("0x7777000000000000000000000000000000002222");
const BILL_SETTLED = getAddress("0x5e041ca96b963d48543d2dfed9cb6e02be762683");
const BILL_DRAFT = getAddress("0x5dbda2c3270377fa6b2552c8d09a51dcc67112ca");
const BILL_RESCUED = getAddress("0x9999000000000000000000000000000000003333");
const BILL_CREATED = getAddress("0x4444000000000000000000000000000000004444");
const USDC_ADDR = getAddress("0x79A02482A880bCE3F13e09Da970dC34db4CD24d1");

const { sessionState, routerPushMock, sendOpsMock, autoTrackBillRef } = vi.hoisted(() => ({
  sessionState: {
    status: "authenticated" as "authenticated" | "unauthenticated" | "loading",
    walletAddress: "0x315000000000000000000000000000000000084f" as string | undefined,
  },
  routerPushMock: vi.fn(),
  sendOpsMock: vi.fn(async () => ({
    ok: true as const,
    hash: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  })),
  autoTrackBillRef: {
    billAddress: "0x4444000000000000000000000000000000004444",
  },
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
  usePathname: () => "/explorer",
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

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => false,
    commandsAsync: {
      sendTransaction: vi.fn(),
      walletAuth: vi.fn(),
    },
  },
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
      track: vi.fn(() => {
        setSnapshot({
          stage: "indexed",
          terminal: true,
          seq: 1,
          billAddress: autoTrackBillRef.billAddress,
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

import { BillsDashboard } from "@/components/BillsDashboard";
import { BillScreen } from "@/components/BillScreen";
import { CreateBillForm } from "@/components/CreateBillForm";
import { LiveExplorer } from "@/components/Explorer";
import { readBillContext, saveBillContext } from "@/lib/billContextMemory";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("contact-aware prefills, signed-in bills clarity, and Explorer v2", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, "", "/");
    sessionState.status = "authenticated";
    sessionState.walletAddress = VIEWER_ADDR;
    routerPushMock.mockClear();
    sendOpsMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("BillsDashboard separates settled rows, shows enriched amounts & @handles, and renders contact quickbar", async () => {
    saveBillContext({
      billId: BILL_DRAFT,
      plannedAmount: "0.02",
      tokenSym: "USDC",
      note: "Coffee test",
      seats: [VIEWER_ADDR, ALEX_ADDR],
      handles: { [ALEX_ADDR.toLowerCase()]: "alex" },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/bills-for")) {
          return jsonResponse({
            address: VIEWER_ADDR,
            bills: [
              {
                bill_id: BILL_SETTLED,
                status: "executed",
                amount_units: "200000",
                counterparty: ALEX_ADDR,
                token: USDC_ADDR,
                decimals: 6,
                tx_hash: "0x1111111111111111111111111111111111111111111111111111111111111111",
              },
              {
                bill_id: BILL_DRAFT,
                status: "joined",
                amount_units: "0",
                counterparty: ALEX_ADDR,
                token: USDC_ADDR,
                decimals: 6,
              },
            ],
            source: "chain",
          });
        }
        if (url.includes("usernames.worldcoin.org/api/v1/query")) {
          return jsonResponse([
            { address: ALEX_ADDR, username: "alex", profile_picture_url: null },
          ]);
        }
        return jsonResponse({});
      }),
    );

    render(<BillsDashboard address={VIEWER_ADDR} />);

    const settledGroup = await screen.findByTestId("bills-group-settled");
    const activeGroup = await screen.findByTestId("bills-group-active");
    const quickbar = await screen.findByTestId("bills-contact-quickbar");

    expect(settledGroup.textContent).toContain("Paid out ✓");
    expect(settledGroup.textContent).toContain("0.20 USDC");
    expect(settledGroup.textContent).toContain("@alex");

    expect(activeGroup.textContent).toContain("Waiting on funding");
    expect(activeGroup.textContent).toContain("0.02 USDC · planned");
    expect(activeGroup.textContent).toContain("Coffee test");
    expect(activeGroup.textContent).toContain("@alex");

    expect(quickbar.textContent).toContain("@alex · 0.20 USDC");
  });

  it("BillScreen auto-populates ?amount=0.02, shows planned badge & @handle roster, and places Fund above Verify", async () => {
    window.history.replaceState({}, "", `/bills/${BILL_DRAFT}?amount=0.02`);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/bill-status")) {
          return jsonResponse({
            state: "Joined",
            amount_units: "0",
            committed_units: "0",
            total_expenses_units: "0",
            settled_units: "0",
            bill_owner: VIEWER_ADDR,
            seat_wallets: [VIEWER_ADDR, ALEX_ADDR],
            token: USDC_ADDR,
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
                bill_id: BILL_SETTLED,
                status: "executed",
                amount_units: "200000",
                counterparty: ALEX_ADDR,
                counterparty_name: "alex",
                token: USDC_ADDR,
                decimals: 6,
              },
            ],
            source: "chain",
          });
        }
        if (url.includes("usernames.worldcoin.org/api/v1/query")) {
          return jsonResponse([
            { address: ALEX_ADDR, username: "alex", profile_picture_url: null },
            { address: VIEWER_ADDR, username: "viewer", profile_picture_url: null },
          ]);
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

    render(<BillScreen billId={BILL_DRAFT} />);

    const fundInput = (await screen.findByTestId("amount-fund")) as HTMLInputElement;
    await waitFor(() => {
      expect(fundInput.value).toBe("0.02");
    });

    const fundBtn = screen.getByTestId("action-fund");
    expect(fundBtn.textContent).toBe("Sign 0.02 USDC");

    const presets = await screen.findByTestId("fund-quick-presets");
    await waitFor(() => {
      expect(presets.textContent).toContain("Planned (0.02 USDC)");
      expect(presets.textContent).toContain("Last w/ @alex (0.20 USDC)");
    });
    expect(presets.textContent).not.toContain("25 USDC");

    expect(screen.getByTestId("bill-planned-badge").textContent).toContain(
      "Planned split: 0.02 USDC",
    );

    const roster = screen.getByTestId("bill-roster");
    await waitFor(() => {
      expect(roster.textContent).toContain("@alex");
    });

    const nextAction = screen.getByTestId("bill-next-action");
    const verifyBlock = screen.getByTestId("action-verify");
    expect(
      Boolean(
        nextAction.compareDocumentPosition(verifyBlock) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
  });

  it("CreateBillForm renders recent contacts, auto-fills contact amount, shows micro/context chips, and carries ?amount= to created bill", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/bills-for")) {
          return jsonResponse({
            address: VIEWER_ADDR,
            bills: [
              {
                bill_id: BILL_SETTLED,
                status: "executed",
                amount_units: "200000",
                counterparty: ALEX_ADDR,
                token: USDC_ADDR,
                decimals: 6,
              },
            ],
            source: "chain",
          });
        }
        if (url.includes("usernames.worldcoin.org/api/v1/query")) {
          return jsonResponse([
            { address: ALEX_ADDR, username: "alex", profile_picture_url: null },
          ]);
        }
        if (url.includes("/api/hbs-standing")) {
          return jsonResponse({
            address: VIEWER_ADDR,
            worldUsername: "viewer",
            verified: true,
            band: { id: "B2", label: "Steady", humanCapUsdc: 500, guestCapUsdc: 100 },
            metrics: { settledBills: 1, refundedSelfRescues: 0, openBills: 0, distinctCounterparties: 1 },
          });
        }
        return jsonResponse({});
      }),
    );

    render(<CreateBillForm />);

    const recentSection = await screen.findByTestId("create-recent-contacts");
    const alexChip = await waitFor(() => {
      const btn = Array.from(recentSection.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("@alex"),
      );
      expect(btn).toBeTruthy();
      return btn!;
    });

    fireEvent.click(alexChip);

    const payeeInput = screen.getByTestId("create-payee") as HTMLInputElement;
    const amountInput = screen.getByTestId("create-amount") as HTMLInputElement;

    await waitFor(() => {
      expect(payeeInput.value).toBe("@alex");
      expect(amountInput.value).toBe("0.20");
    });

    expect(screen.getByTestId("create-contact-prefill-note").textContent).toContain("@alex");

    const ctxChips = screen.getByTestId("create-context-chips");
    expect(ctxChips.textContent).toContain("Last w/ @alex: 0.20");
    expect(ctxChips.textContent).toContain("Half: 0.10");

    const quickChips = screen.getByTestId("create-quick-chips");
    // Owner V1-C 12-14: quick-chips are the $5-$500 preset range ($85 chip deleted; micro $0.02/$1 trimmed).
    expect(quickChips.textContent).toContain("$5");
    expect(quickChips.textContent).toContain("$500");
    expect(quickChips.textContent).not.toContain("$0.02");

    fireEvent.click(screen.getByTestId("create-submit"));

    const openLink = await screen.findByTestId("create-open-bill");
    expect(openLink.getAttribute("href")).toBe(`/bills/${BILL_CREATED}?amount=0.20`);
    await waitFor(() => {
      expect(readBillContext(BILL_CREATED)?.plannedAmount).toBe("0.20");
    });
  });

  it("LiveExplorer supports GET-only @username dossier lookup and viewer/status filters", async () => {
    const fetchLog: Array<{ url: string; method: string }> = [];

    const mockSnapshot = {
      schema: "tanda-bill-snapshot/v1",
      generated_at: new Date().toISOString(),
      chain_id: 4801,
      as_of_block: 38700137,
      source: "test-mock",
      bills: [
        {
          bill_address: BILL_SETTLED,
          creator: VIEWER_ADDR,
          seat_count: 2,
          status: "executed",
          created_at: null,
          settled_at: "2026-12-04T15:44:01Z",
          settlement_id: 0,
          token: USDC_ADDR,
          tx_hash: "0x1111111111111111111111111111111111111111111111111111111111111111",
          user_op_hash: null,
          legs: [
            { what: "created", who: VIEWER_ADDR, amount_units: null },
            { what: "seat 1", who: ALEX_ADDR, amount_units: null },
          ],
        },
        {
          bill_address: BILL_RESCUED,
          creator: MAYA_ADDR,
          seat_count: 2,
          status: "refunded",
          created_at: null,
          settled_at: null,
          settlement_id: null,
          token: USDC_ADDR,
          tx_hash: "0x2222222222222222222222222222222222222222222222222222222222222222",
          user_op_hash: null,
          legs: [
            { what: "created", who: MAYA_ADDR, amount_units: null },
            { what: "seat 1", who: ALEX_ADDR, amount_units: null },
          ],
        },
      ],
      seat_grants: [
        { bill_address: BILL_SETTLED, wallet_address: VIEWER_ADDR, nullifier: "0x1:0", signal: null, verified_at: null },
        { bill_address: BILL_SETTLED, wallet_address: ALEX_ADDR, nullifier: "0x1:1", signal: null, verified_at: null },
        { bill_address: BILL_RESCUED, wallet_address: MAYA_ADDR, nullifier: "0x2:0", signal: null, verified_at: null },
        { bill_address: BILL_RESCUED, wallet_address: ALEX_ADDR, nullifier: "0x2:1", signal: null, verified_at: null },
      ],
      settlements: [
        {
          bill_id: BILL_SETTLED,
          block: 38531701,
          claimed_amount: 200000,
          claimed_count: 2,
          confirmed_at: null,
          fully_confirmed_at: null,
          initiated_block: null,
          refunded: false,
          settled_at: "2026-12-04T15:44:01Z",
          settlement_id: 0,
          total_amount: 200000,
          tx_hash: "0x1111111111111111111111111111111111111111111111111111111111111111",
          user_op_hash: null,
        },
      ],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        fetchLog.push({ url, method });

        if (url.includes("snapshot")) {
          return jsonResponse(mockSnapshot);
        }
        if (url.includes("/api/live-status")) {
          return jsonResponse({
            indexed: true,
            chain_id: 480,
            bills_indexed: 2,
            bills_resolved: 2,
            seat_grants: 2,
            settlements: 2,
            verifications: 1,
            source: "chain",
          });
        }
        if (url.includes("/api/usernames")) {
          const q = url.split("addresses=")[1]?.split("&")[0] ?? "";
          const addrs = decodeURIComponent(q).split(",").map((s) => s.toLowerCase());
          const usernames: Record<string, string> = {};
          if (addrs.includes(ALEX_ADDR.toLowerCase())) usernames[ALEX_ADDR.toLowerCase()] = "alex";
          if (addrs.includes(VIEWER_ADDR.toLowerCase())) usernames[VIEWER_ADDR.toLowerCase()] = "viewer";
          if (addrs.includes(MAYA_ADDR.toLowerCase())) usernames[MAYA_ADDR.toLowerCase()] = "maya";
          return jsonResponse({ usernames });
        }
        if (url.includes("usernames.worldcoin.org/api/v1/alex")) {
          return jsonResponse({ address: ALEX_ADDR, username: "alex" });
        }
        if (url.includes(`usernames.worldcoin.org/api/v1/${ALEX_ADDR.toLowerCase()}`)) {
          return jsonResponse({ address: ALEX_ADDR, username: "alex" });
        }
        if (url.includes(`usernames.worldcoin.org/api/v1/${VIEWER_ADDR.toLowerCase()}`)) {
          return jsonResponse({ address: VIEWER_ADDR, username: "viewer" });
        }
        if (url.includes(`usernames.worldcoin.org/api/v1/${MAYA_ADDR.toLowerCase()}`)) {
          return jsonResponse({ address: MAYA_ADDR, username: "maya" });
        }
        if (url.includes("/api/hbs-standing")) {
          return jsonResponse({
            address: ALEX_ADDR,
            worldUsername: "alex",
            worldHandle: "@alex",
            verified: true,
            band: { id: "B2", label: "Steady", humanCapUsdc: 500, guestCapUsdc: 100 },
            metrics: {
              settledBills: 4,
              refundedSelfRescues: 0,
              openBills: 0,
              distinctCounterparties: 3,
            },
            backgroundCheck: { entityLabel: "World App human" },
            trustBureauUrl: "https://fluxnimbusai.com/tandabill/trust/?q=alex",
          });
        }
        if (url.includes("/api/bills-for")) {
          return jsonResponse({
            address: ALEX_ADDR,
            bills: [
              {
                bill_id: BILL_SETTLED,
                status: "executed",
                amount_units: "200000",
                counterparty: VIEWER_ADDR,
                counterparty_name: "viewer",
                token: USDC_ADDR,
              },
            ],
            source: "chain",
          });
        }
        return jsonResponse({}, 404);
      }),
    );

    render(<LiveExplorer viewerAddress={VIEWER_ADDR} viewerUsername="viewer" />);

    expect(await screen.findByTestId("explorer-quick-picks")).toBeTruthy();
    const filterBar = await screen.findByTestId("explorer-filter-bar");
    expect(filterBar.textContent).toContain("My Splits");
    expect(filterBar.textContent).toContain("Paid Out");
    expect(filterBar.textContent).toContain("72h Rescued");
    expect(filterBar.textContent).toContain("Open");

    // Verify filter buttons actually narrow rendered rows
    const settledId = `explorer-inspect-${BILL_SETTLED.toLowerCase()}`;
    const rescuedId = `explorer-inspect-${BILL_RESCUED.toLowerCase()}`;

    const mySplitsBtn = Array.from(filterBar.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("My Splits"),
    )!;
    fireEvent.click(mySplitsBtn);
    await waitFor(() => {
      expect(screen.queryByTestId(settledId)).toBeTruthy();
      expect(screen.queryByTestId(rescuedId)).toBeNull();
    });

    const rescuedBtn = Array.from(filterBar.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("72h Rescued"),
    )!;
    fireEvent.click(rescuedBtn);
    await waitFor(() => {
      expect(screen.queryByTestId(rescuedId)).toBeTruthy();
      expect(screen.queryByTestId(settledId)).toBeNull();
    });

    const paidOutBtn = Array.from(filterBar.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Paid Out"),
    )!;
    fireEvent.click(paidOutBtn);
    await waitFor(() => {
      expect(screen.queryByTestId(settledId)).toBeTruthy();
      expect(screen.queryByTestId(rescuedId)).toBeNull();
    });

    const openBtn = Array.from(filterBar.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Open"),
    )!;
    fireEvent.click(openBtn);
    await waitFor(() => {
      expect(screen.queryByTestId(settledId)).toBeNull();
      expect(screen.queryByTestId(rescuedId)).toBeNull();
    });

    // Submit @alex in the search form and inspect dossier
    const searchInput = screen.getByRole("searchbox");
    fireEvent.change(searchInput, { target: { value: "@alex" } });
    fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));

    const dossier = await screen.findByTestId("explorer-wallet-dossier");
    expect(dossier.textContent).toContain("@alex");
    expect(dossier.textContent).toContain("B2 · Steady");
    expect(dossier.textContent).toContain("Draft split with @alex →");

    // Also submit a raw 0x wallet address and verify wallet dossier resolution
    fireEvent.change(searchInput, { target: { value: MAYA_ADDR } });
    fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));

    await waitFor(() => {
      expect(screen.getByTestId("explorer-wallet-dossier").textContent).toContain("@maya");
    });

    // Hard invariant: every fetch issued by LiveExplorer is strictly GET
    expect(fetchLog.length).toBeGreaterThan(0);
    for (const call of fetchLog) {
      expect(call.method).toBe("GET");
    }
  });
});

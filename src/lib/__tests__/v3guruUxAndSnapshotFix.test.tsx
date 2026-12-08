// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { billsForPayee } from "@/lib/snapshot-view";
import type { Snapshot } from "@/lib/snapshot";

const WALLET = "0x3150e2929fa8105fb0d6b267b6d0d508d8c576ed";
const BILL_ADDR = "0xcdcf3689dcd5ec478967a757e48945f38ae2d733";
const PEER = "0x2222222222222222222222222222222222222222";

const mockSession = {
  status: "authenticated" as const,
  data: { user: { walletAddress: WALLET } },
};

vi.mock("next-auth/react", () => ({
  useSession: () => mockSession,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("V3Guru 2026-12-08 Kaizen fixes: D1 snapshot parity + BillScreen + live HBS comfort", () => {
  it("preserves terminal 'refunded' status in billsForPayee when settlements array is empty (D1 parity)", () => {
    const d1 = "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe";
    const snap: Snapshot = {
      schema: "tanda-bill-snapshot/v1",
      as_of_block: 38685229,
      generated_at: "2026-12-08T05:00:00Z",
      factory: "0x0eb13774afc2583bb75126a8f7edbd53b9eb3691",
      chain_id: 480,
      bills: [
        {
          bill_address: d1,
          tx_hash: "0xaaaa",
          user_op_hash: null,
          creator: WALLET,
          status: "refunded",
          token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
          seat_count: 2,
          created_at: "2026-12-04T00:00:00Z",
          legs: [{ who: PEER, what: "pay", amount_units: 100000 }],
        },
        {
          bill_address: "0x1111111111111111111111111111111111111111",
          tx_hash: "0xbbbb",
          user_op_hash: null,
          creator: WALLET,
          status: "success",
          token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
          seat_count: 2,
          created_at: "2026-12-04T00:00:00Z",
          legs: [{ who: PEER, what: "pay", amount_units: 100000 }],
        },
      ],
      settlements: [],
      seat_grants: [],
    };
    const rows = billsForPayee(snap, PEER);
    expect(rows.find((r) => r.bill_id === d1)?.status).toBe("refunded");
    expect(
      rows.find((r) => r.bill_id === "0x1111111111111111111111111111111111111111")?.status,
    ).toBe("joined");
  });

  it("promotes Log expense + 1-tap Match escrowed chip and hides Start settlement when escrow is funded with total_expenses=0", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        state: "funded",
        amount_units: "50000",
        committed_units: "0",
        total_expenses_units: "0",
        bill_owner: WALLET,
        seat_wallets: [WALLET, PEER],
        funded_wallets: [WALLET],
        active_seats: 2,
        initiated: false,
        fully_confirmed: false,
        executable: false,
        refundable: false,
        claimable: false,
        settled: false,
        refunded: false,
        expires_at: nowSec + 3600,
        decimals: 6,
        token: "USDC",
        chainId: 480,
      }),
    } as Response);

    const { BillScreen } = await import("@/components/BillScreen");
    render(<BillScreen billId={BILL_ADDR} />);

    const nextAction = await screen.findByTestId("bill-next-action");
    expect(nextAction).toBeInTheDocument();
    expect(within(nextAction).getByTestId("action-expense")).toBeInTheDocument();
    expect(within(nextAction).queryByTestId("action-fund")).not.toBeInTheDocument();
    expect(screen.queryByTestId("action-initiate")).not.toBeInTheDocument();

    const matchChip = screen.getByRole("button", { name: /Match escrowed \(0\.05 USDC\)/i });
    fireEvent.click(matchChip);
    expect((screen.getByTestId("amount-expense") as HTMLInputElement).value).toBe("0.05");
  });

  it("hides Fund escrow and Start settlement on uninitiated expired bills so 72h rescue stays primary", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        state: "funded",
        amount_units: "50000",
        committed_units: "0",
        total_expenses_units: "0",
        bill_owner: WALLET,
        seat_wallets: [WALLET, PEER],
        funded_wallets: [WALLET],
        active_seats: 2,
        initiated: false,
        fully_confirmed: false,
        executable: false,
        refundable: true,
        refund_window_open: false,
        claimable: false,
        settled: false,
        refunded: false,
        expires_at: 1000,
        decimals: 6,
        token: "USDC",
        chainId: 480,
      }),
    } as Response);

    const { BillScreen } = await import("@/components/BillScreen");
    render(<BillScreen billId={BILL_ADDR} />);

    await waitFor(() => {
      expect(screen.getByText(/72-hour hold ended/i)).toBeInTheDocument();
    });
    expect(screen.queryByTestId("action-fund")).not.toBeInTheDocument();
    expect(screen.queryByTestId("action-initiate")).not.toBeInTheDocument();
  });

  it("hydrates live TandaHBS standing in CreateBillForm from /api/hbs-standing", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/hbs-standing")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            schema: "tanda-hbs-standing/v1",
            verified: true,
            metrics: {
              settledBills: 3,
              distinctCounterparties: 2,
              refundedSelfRescues: 0,
              openBills: 0,
            },
          }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    const { CreateBillForm } = await import("@/components/CreateBillForm");
    render(<CreateBillForm />);

    fireEvent.click(screen.getByTestId("create-quick-100"));
    await waitFor(() => {
      expect(screen.getByTestId("create-hbs-comfort").textContent).toContain("Within B2");
    });
  });
});

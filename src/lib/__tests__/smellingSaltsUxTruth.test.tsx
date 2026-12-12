// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BillScreen } from "@/components/BillScreen";
import { CreateBillForm } from "@/components/CreateBillForm";

const USDC_480 = "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1";

const WALLET = "0x2cf606f6ca5a5159816ac3c55eed64c672e54a1b";
const PEER = "0xdb96ca9fbccd91defc27f3b3fd998c9d56ae22ac";
const UNFUNDED_EXPIRED_BILL = "0x409553ad09660a2b500be7bef563158e0d714f7f";

let sessionState: {
  status: "authenticated" | "unauthenticated";
  data: { user: { walletAddress: string } } | null;
} = {
  status: "unauthenticated",
  data: null,
};

vi.mock("next-auth/react", () => ({
  useSession: () => sessionState,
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
  sessionState = { status: "unauthenticated", data: null };
  window.history.replaceState({}, "", "/");
});

describe("Smelling-Salts 390x844 live UX truth alignment", () => {
  it("BillScreen suppresses false Refund-now CTA on expired bills with 0.00 escrowed (Mainnet 0x409553ad...)", async () => {
    const liveNow = Math.floor(Date.now() / 1000);
    sessionState = {
      status: "authenticated",
      data: { user: { walletAddress: WALLET } },
    };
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
              token: USDC_480,
              decimals: 6,
              initiated: false,
              initiated_at: null,
              max_hold: 72 * 3600,
              expires_at: liveNow - 3600,
              settled: false,
              refunded: false,
              executable: false,
              refundable: false,
              claimable: false,
              seat_wallets: [WALLET, PEER],
              bill_owner: WALLET,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ events: [], grants: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    render(<BillScreen billId={UNFUNDED_EXPIRED_BILL} />);
    await waitFor(() => {
      expect(screen.getByTestId("bill-state")).toHaveTextContent(
        "Window closed · No funds were escrowed",
      );
    });
    expect(screen.getByTestId("bill-what-next")).toHaveTextContent(
      "The 72-hour window closed with 0.00 escrowed — no funds were locked and nothing needs refunding.",
    );
    expect(screen.queryByTestId("refund-1tap")).toBeNull();
    expect(screen.queryByTestId("hold-countdown")).toBeNull();
    expect(screen.getByTestId("bill-roster")).not.toHaveTextContent("Pending");
    expect(screen.getByTestId("bill-roster")).toHaveTextContent("Closed");
  });

  it("BillScreen D1 refunded receipt never shows Pending seats in Circle Roster (#312)", async () => {
    const D1_BILL = "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe";
    const liveNow = Math.floor(Date.now() / 1000);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).startsWith("/api/bill-status")) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: "refunded",
              amount_units: "0",
              committed_units: "0",
              settled_units: 0,
              token: USDC_480,
              decimals: 6,
              initiated: false,
              initiated_at: null,
              max_hold: 72 * 3600,
              expires_at: liveNow - 100,
              settled: false,
              refunded: true,
              executable: false,
              refundable: false,
              claimable: false,
              expected_mask: "0",
              confirmed_mask: "0",
              claimed_mask: null,
              seat_wallets: [WALLET, PEER],
              funded_wallets: [],
              bill_owner: WALLET,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ events: [], grants: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    render(<BillScreen billId={D1_BILL} />);
    await waitFor(() => {
      expect(screen.getByTestId("bill-state")).toHaveTextContent(
        "Refunded via 72h self-rescue ✓",
      );
    });
    const roster = screen.getByTestId("bill-roster");
    expect(roster).not.toHaveTextContent("Pending");
    expect(roster).toHaveTextContent("Returned ✓");
    expect(roster).toHaveTextContent("Closed");
    expect(roster).toHaveTextContent("Returned via self-rescue refund");
  });

  it("BillScreen reports honest unavailable state instead of 'Created · Waiting on funding' when chain plane returns 503 degraded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).startsWith("/api/bill-status")) {
          return new Response(JSON.stringify({ plane: "degraded" }), {
            status: 503,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ events: [], grants: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    render(<BillScreen billId={UNFUNDED_EXPIRED_BILL} />);
    await waitFor(() => {
      expect(screen.getByTestId("bill-state")).toHaveTextContent(
        "Chain state temporarily unavailable",
      );
    });
    expect(screen.getByTestId("bill-what-next")).toHaveTextContent(
      "Chain state could not be read right now — refresh in a moment before signing anything.",
    );
    expect(screen.getByTestId("stage-created")).toHaveAttribute("data-done", "no");
  });

  it("CreateBillForm ?preset=micro shows honest Band 1 Guest baseline when signed out and reconciles form-filled amount/roster into LiveReceipt", async () => {
    window.history.replaceState({}, "", "/create?preset=micro&persona=everyday");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({}), {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    render(<CreateBillForm />);
    await waitFor(() => {
      expect(screen.getByTestId("create-amount")).toHaveValue("0.02");
    });

    // Signed-out newcomers start calmly at Band 1 (never fake B4 $500 anchor status)
    expect(screen.getByTestId("create-hbs-comfort")).toHaveTextContent("Within B1");
    expect(screen.getByTestId("create-hbs-comfort")).not.toHaveTextContent("B4");

    // Amount=0.02 is already filled in the form, so LiveReceipt must NOT complain "amount not stated"
    expect(screen.getByTestId("live-receipt-what")).toHaveTextContent("0.02 USDC split");
    const initialChips = screen
      .queryAllByTestId("live-receipt-ambiguity")
      .map((n) => n.textContent);
    expect(initialChips.join(" | ")).not.toContain("amount not stated");
    expect(initialChips.join(" | ")).toContain("who is splitting");

    // Once a valid counterparty 0x address is entered, "who is splitting" resolves automatically to high confidence
    fireEvent.change(screen.getByTestId("create-payee"), {
      target: { value: PEER },
    });
    await waitFor(() => {
      expect(screen.queryAllByTestId("live-receipt-ambiguity")).toHaveLength(0);
    });
    expect(screen.getByTestId("live-receipt-tier")).toHaveTextContent("Tier 1 · high");
  });
});

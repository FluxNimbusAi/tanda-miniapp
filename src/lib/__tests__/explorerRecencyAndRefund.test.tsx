// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHAIN } from "@/config/chainProfile";
import { LiveExplorer } from "@/components/Explorer";
import { newestFirst } from "@/lib/feedSelector";
import { billRows } from "@/lib/snapshot-view";
import type { Snapshot } from "@/lib/snapshot";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const OWNER = "0x3150e2929fa8105fb0d6b267b6d0d508d8c576ed";
const USDC = "0x79a02482a880bce3f13e09da970dc34db4cd24d1";
const WLD = "0x2cfc85d8e48f8eab294be644d9e25c3030863003";

function makeSnapshotFixture(): Snapshot {
  return {
    schema: "tanda-bill-snapshot/v1",
    as_of_block: 38686535,
    generated_at: new Date().toISOString(),
    factory: "0x0eb13774afc2583bb75126a8f7edbd53b9eb3691",
    chain_id: CHAIN.chainId,
    // Ordered lowest-hex first (exactly like bill_snapshot.json before sorting):
    // open drafts sit at 0x4095..0xabe5 ahead of settled/refunded 0xb900..0xfc58.
    bills: [
      {
        bill_address: "0x4095111111111111111111111111111111111111",
        tx_hash: "0x4095",
        user_op_hash: null,
        creator: OWNER,
        status: "open",
        token: USDC,
        seat_count: 2,
        created_at: null as unknown as string,
        legs: [],
      },
      {
        bill_address: "0x5dbd111111111111111111111111111111111111",
        tx_hash: "0x5dbd",
        user_op_hash: null,
        creator: OWNER,
        status: "open",
        token: USDC,
        seat_count: 2,
        created_at: null as unknown as string,
        legs: [],
      },
      {
        bill_address: "0x5e04111111111111111111111111111111111111",
        tx_hash: "0x5e04",
        user_op_hash: null,
        creator: OWNER,
        status: "open",
        token: USDC,
        seat_count: 2,
        created_at: null as unknown as string,
        legs: [],
      },
      {
        bill_address: "0xabe5111111111111111111111111111111111111",
        tx_hash: "0xabe5",
        user_op_hash: null,
        creator: OWNER,
        status: "open",
        token: USDC,
        seat_count: 2,
        created_at: null as unknown as string,
        legs: [],
      },
      {
        bill_address: "0xb900111111111111111111111111111111111111",
        tx_hash: "0xb900",
        user_op_hash: null,
        creator: OWNER,
        status: "executed",
        token: WLD,
        seat_count: 2,
        created_at: null as unknown as string,
        legs: [{ who: OWNER, what: "pay", amount_units: 200000000000000000 }],
      },
      {
        bill_address: "0xc090111111111111111111111111111111111111",
        tx_hash: "0xc090",
        user_op_hash: null,
        creator: OWNER,
        status: "executed",
        token: USDC,
        seat_count: 2,
        created_at: null as unknown as string,
        legs: [{ who: OWNER, what: "pay", amount_units: 500000 }],
      },
      {
        bill_address: "0xd100111111111111111111111111111111111111",
        tx_hash: "0xd100",
        user_op_hash: null,
        creator: OWNER,
        status: "executed",
        token: USDC,
        seat_count: 2,
        created_at: null as unknown as string,
        legs: [{ who: OWNER, what: "pay", amount_units: 100000 }],
      },
      {
        bill_address: "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe",
        tx_hash: "0xfc58",
        user_op_hash: null,
        creator: OWNER,
        status: "refunded",
        token: USDC,
        seat_count: 2,
        created_at: null as unknown as string,
        legs: [{ who: OWNER, what: "pay", amount_units: 100000 }],
      },
    ],
    settlements: [
      {
        tx_hash: "0xs1",
        bill_id: "0xc090111111111111111111111111111111111111",
        payer: OWNER,
        amount_units: 500000,
        block: 38589365,
        settled_at: 1796581000,
      },
      {
        tx_hash: "0xs2",
        bill_id: "0xb900111111111111111111111111111111111111",
        payer: OWNER,
        amount_units: 200000000000000000,
        block: 38510000,
        settled_at: 1796420000,
      },
      {
        tx_hash: "0xs3",
        bill_id: "0xd100111111111111111111111111111111111111",
        payer: OWNER,
        amount_units: 100000,
        block: 38450000,
        settled_at: 1796300000,
      },
    ],
    seat_grants: [],
  };
}

describe("Explorer recency fallback and 72h self-rescue truth", () => {
  it("ranks settled bills and refunded D1 ahead of empty open drafts when created_at is null", () => {
    const snap = makeSnapshotFixture();
    const top5 = newestFirst(billRows(snap)).slice(0, 5);

    expect(top5.slice(0, 4).map((r) => r.bill_id)).toEqual([
      "0xc090111111111111111111111111111111111111",
      "0xb900111111111111111111111111111111111111",
      "0xd100111111111111111111111111111111111111",
      "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe",
    ]);
  });

  it("renders settled amounts, Refunded via 72h self-rescue ✓, and expands from 5 to 8 bills on click", async () => {
    const snap = makeSnapshotFixture();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/api/live-status")) {
        return new Response(
          JSON.stringify({
            indexed: true,
            source: "chain",
            chain_id: CHAIN.chainId,
            bills_indexed: 8,
            bills_resolved: 4,
            settlements: 3,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(snap), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const { container } = render(<LiveExplorer />);

    await waitFor(() => {
      expect(screen.getByText(/showing 5 of 8 bills/i)).toBeInTheDocument();
    });

    expect(screen.getByText("0.50 USDC")).toBeInTheDocument();
    expect(screen.getByText("0.20 WLD")).toBeInTheDocument();
    expect(screen.getByText("0.10 USDC")).toBeInTheDocument();
    expect(screen.getByText("Refunded via 72h self-rescue ✓")).toBeInTheDocument();
    expect(screen.getByText("72h self-rescue")).toBeInTheDocument();
    expect(container.querySelectorAll("[data-bill-row]")).toHaveLength(5);

    const toggleBtn = screen.getByTestId("explorer-toggle-all");
    expect(toggleBtn).toHaveTextContent("Show all 8 bills ↓");
    fireEvent.click(toggleBtn);

    expect(screen.getByText(/showing 8 of 8 bills/i)).toBeInTheDocument();
    expect(container.querySelectorAll("[data-bill-row]")).toHaveLength(8);
    expect(screen.getByTestId("explorer-toggle-all")).toHaveTextContent("Show newest 5 bills ↑");
  });
});

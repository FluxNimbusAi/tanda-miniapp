// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const FLUX_HBA_V2 = "0x3339c511143da4c1654d6a5210A1BBACFa10e1f3";
const NIMBUS_HBA_V2 = "0x4edC9dd38117702303fB78Ab0Db8118b28cCfcD1";
const ORGANIC_ADDR = "0x20661570f8dEE5D4fed46D4Bc75C28ecBfC50727";
const BILL_ADDR = "0xaf224be2244653e56bdd1cb708869b3c70cfbd02";
const BRIDGED_BILL = "0x0cddc50b30d3f300e03324b83fdd8574f086a2fd";
const USDC_480 = "0x79a02482a880bce3f13e09da970dc34db4cd24d1";
const WLD_480 = "0x2cfc85d8e48f8eab294be644d9e25c3030863003";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => `/bills/${BILL_ADDR}`,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
  signIn: vi.fn(),
}));

const mockLoadSnapshot = vi.fn();
vi.mock("@/lib/snapshot", () => ({
  loadSnapshot: () => mockLoadSnapshot(),
}));

import { BillScreen } from "@/components/BillScreen";
import { GET as getRecentSplits } from "@/app/api/recent-splits/route";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  mockLoadSnapshot.mockReset();
});

function stubBillFetch(owner: string, seats: string[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes("/api/bill-status")) {
        return new Response(
          JSON.stringify({
            state: "open",
            bill: BILL_ADDR,
            bill_owner: owner,
            seat_wallets: seats,
            active_seats: seats.length,
            token: USDC_480,
            decimals: 6,
            amount_units: "100000",
            initiated: false,
            settled: false,
            refunded: false,
            chainId: 480,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/api/settlements")) {
        return new Response(JSON.stringify({ events: [], settlements: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }),
  );
}

describe("Canary HBA badge on /bills/[id] and /api/recent-splits tail bridge", () => {
  it("renders Protocol Canary · Sponsored HBA on BillScreen for Flux or Nimbus HBA v2 bills", async () => {
    stubBillFetch(FLUX_HBA_V2, [FLUX_HBA_V2, NIMBUS_HBA_V2]);
    render(<BillScreen billId={BILL_ADDR} />);
    const badge = await screen.findByTestId("bill-protocol-canary");
    expect(badge).toHaveTextContent("Protocol Canary · Sponsored HBA");
  });

  it("omits Protocol Canary badge for organic non-canary bills", async () => {
    stubBillFetch(ORGANIC_ADDR, [ORGANIC_ADDR]);
    render(<BillScreen billId={BILL_ADDR} />);
    await screen.findByTestId("bill-title");
    expect(screen.queryByTestId("bill-protocol-canary")).toBeNull();
  });

  it("normalizes walker total_amount + ISO settled_at and merges live SettlementExecuted logs above as_of_block", async () => {
    mockLoadSnapshot.mockResolvedValue({
      schema: "tanda-bill-snapshot/v1",
      as_of_block: 39162000,
      generated_at: "2026-12-19T06:00:00Z",
      factory: "0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691",
      chain_id: 480,
      bills: [
        {
          bill_address: BILL_ADDR,
          tx_hash: "0xaa",
          user_op_hash: null,
          creator: FLUX_HBA_V2.toLowerCase(),
          status: "executed",
          token: USDC_480,
          seat_count: 2,
          created_at: "2026-12-19T05:00:00Z",
          legs: [],
        },
      ],
      settlements: [
        {
          tx_hash: "0x1111",
          bill_id: BILL_ADDR,
          payer: FLUX_HBA_V2.toLowerCase(),
          total_amount: 100000,
          settlement_id: 0,
          block: 39161000,
          settled_at: "2026-12-19T05:30:00Z",
          refunded: false,
        },
      ],
      seat_grants: [],
    });

    const settledTs = 1797665000;
    const wldAmt = BigInt("500000000000000000");
    const logData =
      "0x" +
      wldAmt.toString(16).padStart(64, "0") +
      BigInt(settledTs).toString(16).padStart(64, "0");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        const req = JSON.parse(String(init?.body ?? "{}"));
        if (req.method === "eth_blockNumber") {
          return new Response(JSON.stringify({ result: "0x" + (39162050).toString(16) }));
        }
        if (req.method === "eth_getLogs") {
          const topic = req.params?.[0]?.topics?.[0];
          if (topic === "0x6e15c64adb1391003365f3c4b622f5e671638baa46af47c046068a9154f37858") {
            return new Response(
              JSON.stringify({
                result: [
                  {
                    address: BRIDGED_BILL,
                    topics: [topic, "0x" + "0".repeat(64)],
                    data: logData,
                    blockNumber: "0x" + (39162040).toString(16),
                    transactionHash: "0x2222",
                  },
                ],
              }),
            );
          }
          return new Response(
            JSON.stringify({
              result: [
                {
                  address: BRIDGED_BILL,
                  topics: [
                    topic,
                    "0x" + "0".repeat(24) + WLD_480.slice(2),
                    "0x" + "0".repeat(24) + NIMBUS_HBA_V2.slice(2).toLowerCase(),
                  ],
                },
              ],
            }),
          );
        }
        return new Response(JSON.stringify({ result: null }));
      }),
    );

    const res = await getRecentSplits();
    const json = (await res.json()) as {
      via: string;
      splits: Array<{
        bill_id: string;
        amount_units: number;
        token: string | null;
        settled_at: number | null;
        protocol_canary: boolean;
      }>;
    };

    expect(json.via).toBe("chain+bridge");
    expect(json.splits).toHaveLength(2);
    expect(json.splits[0]).toEqual({
      bill_id: BRIDGED_BILL,
      amount_units: 5e17,
      token: WLD_480,
      settled_at: settledTs,
      protocol_canary: true,
    });
    expect(json.splits[1]).toEqual({
      bill_id: BILL_ADDR,
      amount_units: 100000,
      token: USDC_480,
      settled_at: Math.floor(Date.parse("2026-12-19T05:30:00Z") / 1000),
      protocol_canary: true,
    });
  });

  it("fails open to snapshot rows when RPC bridge rejects", async () => {
    mockLoadSnapshot.mockResolvedValue({
      schema: "tanda-bill-snapshot/v1",
      as_of_block: 39162000,
      generated_at: "2026-12-19T06:00:00Z",
      factory: "0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691",
      chain_id: 480,
      bills: [],
      settlements: [
        {
          tx_hash: "0x3333",
          bill_id: BILL_ADDR,
          payer: ORGANIC_ADDR,
          total_amount: 500000,
          settlement_id: 0,
          block: 39161500,
          settled_at: "2026-12-19T05:40:00Z",
          refunded: false,
        },
      ],
      seat_grants: [],
    });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("rpc down"); }));

    const res = await getRecentSplits();
    const json = (await res.json()) as { via: string; splits: Array<{ amount_units: number; protocol_canary: boolean }> };
    expect(json.via).toBe("chain");
    expect(json.splits).toHaveLength(1);
    expect(json.splits[0]?.amount_units).toBe(500000);
    expect(json.splits[0]?.protocol_canary).toBe(false);
  });
});

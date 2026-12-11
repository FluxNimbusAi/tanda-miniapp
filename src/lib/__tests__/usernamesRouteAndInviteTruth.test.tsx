// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import type { Address } from "viem";

const BILL_D1 = "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe" as Address;
const BILL_DF1 = "0xc0901cFD785c31DCB7c4f93620f46EAd11910222" as Address;
const TOKEN_USDC = "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1" as Address;
const OWNER_ADDR = "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b" as Address;
const SEAT_B = "0xdb96ca9fbCcD91dEFc27f3b3FD998c9d56Ae22aC" as Address;

const { mockGetCode, mockGetBlock, mockReadContract, mockGetLogs } = vi.hoisted(() => ({
  mockGetCode: vi.fn(),
  mockGetBlock: vi.fn(),
  mockReadContract: vi.fn(),
  mockGetLogs: vi.fn(),
}));

vi.mock("viem", async (importOriginal) => {
  const actual = await importOriginal<typeof import("viem")>();
  return {
    ...actual,
    createPublicClient: () => ({
      getCode: mockGetCode,
      getBlock: mockGetBlock,
      readContract: mockReadContract,
      getLogs: mockGetLogs,
    }),
  };
});

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { GET as getUsernames } from "@/app/api/usernames/route";
import { TandaBill } from "@/components/TandaBill";

describe("/api/usernames batch GET route & TandaBill closed-receipt truth", () => {
  beforeEach(() => {
    cleanup();
    vi.restoreAllMocks();
    mockGetCode.mockReset();
    mockGetBlock.mockReset();
    mockReadContract.mockReset();
    mockGetLogs.mockReset();
  });

  afterEach(async () => {
    await act(async () => {});
    cleanup();
  });

  it("GET /api/usernames batches unique valid wallets via POST /api/v1/query and never returns 404", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      expect(url).toContain("https://usernames.worldcoin.org/api/v1/query");
      expect(init?.method).toBe("POST");
      return new Response(
        JSON.stringify([{ address: OWNER_ADDR, username: "alice" }]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    const req = new NextRequest(
      `http://localhost/api/usernames?addresses=${OWNER_ADDR},${OWNER_ADDR.toLowerCase()},not-an-addr,${SEAT_B}`,
    );
    const res = await getUsernames(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { usernames: Record<string, string> };
    expect(body.usernames).toEqual({ [OWNER_ADDR.toLowerCase()]: "alice" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const emptyReq = new NextRequest("http://localhost/api/usernames");
    const emptyRes = await getUsernames(emptyReq);
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({ usernames: {} });
  });

  it("TandaBill renders D1 72h self-rescue truth from /api/bill-status, hides InvitePanel, and never calls browser getLogs", async () => {
    mockGetCode.mockResolvedValue("0x363d3d373d3d3d363d73" + "0".repeat(70));
    mockGetBlock.mockResolvedValue({ timestamp: BigInt(1796750000) });
    mockReadContract.mockImplementation(async ({ functionName, args }: { functionName: string; args?: unknown[] }) => {
      switch (functionName) {
        case "isBill":
          return true;
        case "factory":
          return "0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691";
        case "token":
          return TOKEN_USDC;
        case "SETTLEMENT_WINDOW":
          return BigInt(3600);
        case "MAX_HOLD":
          return BigInt(259200);
        case "escrowBalance":
          return BigInt(0);
        case "activeSeatCount":
          return BigInt(2);
        case "totalExpenses":
          return BigInt(100000);
        case "owner":
          return OWNER_ADDR;
        case "settlements":
          throw new Error("no settlements");
        case "seats":
          return Number(args?.[0]) === 0
            ? [OWNER_ADDR, BigInt(1796394349), true]
            : [SEAT_B, BigInt(1796394349), true];
        default:
          return BigInt(0);
      }
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/bill-status")) {
          return new Response(
            JSON.stringify({ state: "refunded", refunded: true, settled: false }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url.includes("/api/settlements")) {
          return new Response(
            JSON.stringify({ settlements: [], events: [] }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url.includes("/api/seat-grants")) {
          return new Response(
            JSON.stringify({ grants: {}, indexed: false }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    render(<TandaBill initialBill={BILL_D1} hidePromo />);

    await waitFor(() => {
      expect(screen.getByText(/Bill refunded — 0\/2 had confirmed/i)).toBeTruthy();
    });
    expect(
      screen.getByText(/Closed via 72h self-rescue ✓ — every funded share returned in full\./i),
    ).toBeTruthy();
    expect(screen.queryByText(/Invite your bill/i)).toBeNull();
    const linkCard = screen.getByTestId("bill-terminal-receipt-link");
    expect(linkCard.querySelector("a")?.getAttribute("href")).toBe(`/bills/${BILL_D1}`);
    expect(mockGetLogs).not.toHaveBeenCalled();
  });

  it("TandaBill reads rotation anomalies from /api/settlements on settled bills without calling browser getLogs", async () => {
    mockGetCode.mockResolvedValue("0x363d3d373d3d3d363d73" + "0".repeat(70));
    mockGetBlock.mockResolvedValue({ timestamp: BigInt(1796750000) });
    mockReadContract.mockImplementation(async ({ functionName, args }: { functionName: string; args?: unknown[] }) => {
      switch (functionName) {
        case "isBill":
          return true;
        case "factory":
          return "0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691";
        case "token":
          return TOKEN_USDC;
        case "SETTLEMENT_WINDOW":
          return BigInt(3600);
        case "MAX_HOLD":
          return BigInt(259200);
        case "escrowBalance":
          return BigInt(0);
        case "activeSeatCount":
          return BigInt(2);
        case "totalExpenses":
          return BigInt(500000);
        case "owner":
          return OWNER_ADDR;
        case "settlements":
          return [
            BigInt(500000),
            BigInt(1796514369),
            BigInt(1796510223),
            BigInt(3),
            BigInt(3),
            BigInt(3),
            BigInt(1796510271),
            false,
          ];
        case "settlementPayouts":
          return [BigInt(250000), BigInt(250000)];
        case "seats":
          return Number(args?.[0]) === 0
            ? [OWNER_ADDR, BigInt(1796509881), true]
            : [SEAT_B, BigInt(1796509881), true];
        default:
          return BigInt(0);
      }
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/bill-status")) {
          return new Response(
            JSON.stringify({ state: "executed", refunded: false, settled: true }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url.includes("/api/settlements")) {
          return new Response(
            JSON.stringify({
              settlements: [{ id: 0, total_amount: "500000", settled_at: 1796514369 }],
              events: [],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url.includes("/api/seat-grants")) {
          return new Response(
            JSON.stringify({ grants: {}, indexed: false }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    render(<TandaBill initialBill={BILL_DF1} hidePromo />);

    await waitFor(() => {
      expect(screen.getByText(/2\/2 seats paid out/i)).toBeTruthy();
    });
    expect(screen.queryByText(/Invite your bill/i)).toBeNull();
    expect(screen.getByTestId("bill-terminal-receipt-link").textContent).toContain("Bill settled ✓");
    expect(screen.getByTestId("bill-terminal-receipt-link").textContent).not.toContain("72h self-rescue");
    expect(mockGetLogs).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
// M6-CREATE-QUICK-CHIPS-SPLIT-MATH (t_c7f2e3a5) close bar +
// M6-REPEAT-GROUP-SPLIT-AGAIN (t_d803f4b6) draft-prefill half.
// RECEIPT TRIPLE — Route: /create (src/app/(protected)/create/page.tsx renders
// CreateBillForm; the split-again hand-off lands on this same URL) ·
// Viewport: jsdom 1024×768 · Element identity:
// [data-testid="create-amount"] + [data-testid="create-receipt-share"] +
// [data-testid="create-draft-note"].
// G3: the split-math denominator is the ON-CHAIN participant count at confirm
// time (the seatAddrs wire array), never the local chip count; preview and
// settled vector agree cent-exact — pinned for the odd 7-way $100 case below
// against lib/settlementVector (the builder that mirrors the contract).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CreateBillForm } from "@/components/CreateBillForm";
import { buildSettlementVector, formatUnits6 } from "@/lib/settlementVector";
import { splitEvenly } from "@/lib/splitMath";
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ids = vi.hoisted(() => ({
  CREATOR: "0x1111111111111111111111111111111111111111",
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: "authenticated",
    data: { user: { walletAddress: ids.CREATOR } },
  }),
}));
const txlane = vi.hoisted(() => ({
  sendOps: vi.fn(),
  createBillData: vi.fn(() => ({ to: "0x0", data: "0x0" })),
}));
vi.mock("@/components/TxLane", () => txlane);
vi.mock("@/lib/useUserOpStatus", () => ({
  useUserOpStatus: () => ({
    snapshot: { terminal: true, seq: 0, stage: "idle" },
    isTracking: false,
    track: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}));
vi.mock("@/lib/worldUsernames", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/worldUsernames")>();
  return { ...mod, resolveHandle: vi.fn(async () => null) };
});

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/create");
});

const CREATOR = ids.CREATOR;
const W2 = "0x2222222222222222222222222222222222222222";
const W3 = "0x3333333333333333333333333333333333333333";
const W4 = "0x4444444444444444444444444444444444444444";
// deterministic distinct wallets for the 7-way reference vector
const WS = Array.from(
  { length: 7 },
  (_, i) => `0x${(i + 1).toString(16).padStart(40, "0")}` as const,
);

describe("t_c7f2e3a5 G3 — preview === settled, cent-exact, odd split", () => {
  it("7-way $100: splitEvenly matches buildSettlementVector payouts exactly", () => {
    const p = splitEvenly("100", 7);
    expect(p).not.toBeNull();
    const vector = buildSettlementVector({
      settlementId: BigInt(0),
      totalAmount: BigInt(100000000),
      expectedMask: BigInt(0b1111111),
      seats: WS.map((wallet, seatId) => ({ seatId, wallet })),
    });
    expect(p!.payouts.map((u) => u.toString())).toEqual(
      vector.components.map((c) => c.payout.toString()),
    );
    expect(p!.payouts.reduce((a, b) => a + b, BigInt(0))).toBe(BigInt(100000000));
    // odd figures named precisely: 2 seats at 14.285715, 5 at 14.285714
    expect(formatUnits6(p!.payouts[0])).toBe("14.285715");
    expect(formatUnits6(p!.payouts[6])).toBe("14.285714");
  });

  it("UI preview divides by the ON-CHAIN roster and prints the exact micro figures", async () => {
    render(<CreateBillForm />);
    fireEvent.change(screen.getByTestId("create-amount"), {
      target: { value: "100" },
    });
    fireEvent.change(screen.getByTestId("create-payee"), {
      target: { value: W2 },
    });
    fireEvent.click(await screen.findByTestId("create-circle-add"));
    fireEvent.change(screen.getByTestId("create-payee"), {
      target: { value: W3 },
    });
    fireEvent.click(await screen.findByTestId("create-circle-add"));
    // 3 on-chain seats (creator + 2 circle): $100 -> 33.333334 + 33.333333 x2
    const share = await screen.findByTestId("create-receipt-share");
    expect(share.textContent).toContain("33.333334 USDC");
    expect(share.textContent).toContain("33.333333 USDC");
    expect(share.textContent).toContain("whole micro-USDC");
    expect(screen.getByTestId("create-receipt-roster").textContent).toContain(
      "3 seats on-chain",
    );
    // and the printed vector equals the contract vector, seat by seat
    const vector = buildSettlementVector({
      settlementId: BigInt(0),
      totalAmount: BigInt(100000000),
      expectedMask: BigInt(0b111),
      seats: [CREATOR, W2, W3].map((wallet, seatId) => ({
        seatId,
        wallet: wallet as never,
      })),
    });
    const p = splitEvenly("100", 3)!;
    expect(p.payouts.map((u) => formatUnits6(u))).toEqual(
      vector.components.map((c) => formatUnits6(c.payout)),
    );
  });

  it("chip toggle-OFF moves nothing: the preview tracks the chain roster, not chip state", async () => {
    render(<CreateBillForm />);
    fireEvent.change(screen.getByTestId("create-amount"), {
      target: { value: "100" },
    });
    fireEvent.change(screen.getByTestId("create-payee"), {
      target: { value: W2 },
    });
    const chip = await screen.findByTestId("create-payee-chip");
    const before = screen.getByTestId("create-receipt-share").textContent;
    // single-payee wire = 1 on-chain seat, 100.000000 exactly — chip state is
    // display-only: toggling it cannot move the math.
    fireEvent.click(chip); // arm (aria-pressed true)
    fireEvent.click(chip); // toggle OFF (aria-pressed false)
    expect(screen.getByTestId("create-receipt-share").textContent).toBe(before);
    expect(before).toContain("100.000000 USDC");
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    // two real roster seats -> chainDenom 3 -> odd micro figures
    fireEvent.click(await screen.findByTestId("create-circle-add"));
    fireEvent.change(screen.getByTestId("create-payee"), {
      target: { value: W3 },
    });
    fireEvent.click(await screen.findByTestId("create-circle-add"));
    await waitFor(() =>
      expect(
        screen.getByTestId("create-receipt-roster").textContent,
      ).toContain("3 seats on-chain"),
    );
    expect(screen.getByTestId("create-receipt-share").textContent).toContain(
      "33.333334 USDC",
    );
    // remove a roster seat -> denominator follows the CHAIN array recomputed
    fireEvent.click(await screen.findByTestId("create-seat-0"));
    await waitFor(() =>
      expect(
        screen.getByTestId("create-receipt-roster").textContent,
      ).toContain("2 seats on-chain"),
    );
    expect(screen.getByTestId("create-receipt-share").textContent).toContain(
      "each of the 2 seats is paid 50.000000 USDC",
    );
  });

  it("denominator source pinned in the form source (chain array, not chips)", () => {
    // normalize-on-read (Windows CRLF trap)
    const text = readFileSync(
      resolve(process.cwd(), "src/components/CreateBillForm/index.tsx"),
      "utf8",
    ).replace(/\r\n/g, "\n");
    expect(text).toMatch(/const chainDenom = seatAddrs\.length;/);
    // PHASE 2A §3.5 law-change note: the preview carries the picked token's
    // decimals (tDec) — same chain denominator, same integer law, USDC bytes
    // unchanged (tDec === 6 renders the frozen micro-USDC sentence).
    expect(text).toMatch(/const preview = splitEvenly\(amountOk \? amount : null, chainDenom, tDec\);/);
    expect(text).not.toContain("viewShare");
  });
});

describe("t_d803f4b6 G4 — ?draft= pre-fills FORM STATE ONLY", () => {
  beforeEach(() => {
    txlane.sendOps.mockReset();
    txlane.createBillData.mockReset();
  });

  it("draft amount + circle land in the form; NO submit path fires; privacy line shown", async () => {
    const draft = encodeURIComponent(
      JSON.stringify({ amount: "25.00", seats: [W2, W3, W4] }),
    );
    window.history.replaceState({}, "", `/create?draft=${draft}`);
    render(<CreateBillForm />);
    expect((await screen.findByTestId("create-draft-note")).textContent).toContain(
      "Only people in this circle can see your splits.",
    );
    expect(screen.getByTestId("create-amount")).toHaveValue("25.00");
    await waitFor(() =>
      expect(screen.queryByTestId("create-seat-2")).not.toBeNull(),
    );
    // DRAFT-ONLY law: nothing may reach the wire without a human tap.
    await new Promise((r) => setTimeout(r, 50));
    expect(txlane.createBillData).not.toHaveBeenCalled();
    expect(txlane.sendOps).not.toHaveBeenCalled();
    expect(screen.getByTestId("create-submit").hasAttribute("data-cta")).toBe(true);
    // still needs the deliberate tap: enabled submit, untouched state
    expect(screen.getByTestId("create-submit").textContent).toContain("Create bill");
  });

  it("malformed or hostile draft content is ignored fail-closed", async () => {
    window.history.replaceState(
      {},
      "",
      `/create?draft=${encodeURIComponent('{"amount":"-5","seats":"nope"}')}`,
    );
    render(<CreateBillForm />);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId("create-amount")).toHaveValue("");
    expect(screen.queryByTestId("create-draft-note")).toBeNull();
    expect(txlane.createBillData).not.toHaveBeenCalled();
  });
});

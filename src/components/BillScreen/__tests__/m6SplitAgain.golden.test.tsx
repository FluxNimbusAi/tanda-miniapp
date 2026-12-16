// @vitest-environment jsdom
// M6-REPEAT-GROUP-SPLIT-AGAIN (t_d803f4b6) close bar + the /bills/<id> mount
// surface for M6-QR-AND-1TAP-SHARE (t_b6e1d2f4).
// RECEIPT TRIPLE — Route: /bills/[id] (src/app/(protected)/bills/[id]/page.tsx
// renders BillScreen; the protected redirect is inert, so a signed-out paste
// visit reaches this surface — G1 paste-render law) · Viewport: jsdom 1024×768 ·
// Element identity: [data-testid="split-again"] +
// [data-testid="split-again-privacy"] + [data-testid="share-url"] /
// [data-testid="invite-qr"].
// G4: 'Split again' pre-fills a DRAFT only — the receipt screen must never be
// able to spend money from that affordance: the click only navigates, and the
// payment/signature modules (TxLane) are provably never invoked.
// G8: one plain-English line states who can see the circle.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BillScreen } from "@/components/BillScreen";
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: "authenticated",
    data: { user: { walletAddress: "0x1111111111111111111111111111111111111111" } },
  }),
}));
const txlane = vi.hoisted(() => ({
  sendOps: vi.fn(),
  billActionData: vi.fn(),
  fundEscrowBatch: vi.fn(),
}));
vi.mock("@/components/TxLane", () => txlane);
vi.mock("@/components/SettlementTimeline", () => ({
  SettlementTimeline: ({ bill }: { bill: string }) => (
    <div data-testid="settlement-timeline" data-bill={bill} />
  ),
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
vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { share: vi.fn(), sendHapticFeedback: vi.fn() },
}));
vi.mock("@worldcoin/mini-apps-ui-kit-react", () => ({
  Button: ({
    onClick,
    children,
  }: {
    onClick: () => void;
    children: React.ReactNode;
  }) => <button onClick={onClick}>{children}</button>,
}));

afterEach(cleanup);

const BILL = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const W1 = "0x1111111111111111111111111111111111111111";
const W2 = "0x2222222222222222222222222222222222222222";
const W3 = "0x3333333333333333333333333333333333333333";

function mockOracle(status: Record<string, unknown> | { missing: true }) {
  globalThis.fetch = vi.fn(async (u: unknown) => ({
    ok: true,
    json: async () =>
      String(u).startsWith("/api/bill-status")
        ? status
        : { events: [], grants: {} },
  })) as never;
}

describe("t_d803f4b6 G4/G8 — settled receipt, draft-only continuation", () => {
  beforeEach(() => {
    push.mockClear();
    for (const fn of Object.values(txlane)) fn.mockReset();
  });

  it("settled bill renders Split again + the G8 privacy line and HIDES the invite block", async () => {
    mockOracle({
      exists: true,
      state: "executed",
      amount_units: "0",
      settled_units: 100000000,
      settlement_id: 0,
      initiated: true,
      fully_confirmed: true,
      executable: false,
      refundable: false,
      claimable: true,
      active_seats: 3,
      seat_wallets: [W1, W2, W3],
      as_of_block: 42,
    });
    render(<BillScreen billId={BILL} />);
    const btn = await screen.findByTestId("split-again");
    // #321: this fixture is settled-UNCLAIMED (3 seats, 0 claims) — the truthful
    // headline is 'Settled — ready to claim', NOT the old overstated 'Paid out ✓'.
    expect(screen.getByTestId("bill-state").textContent).toContain("Settled ✓ — ready to claim");
    // G8 verbatim, plain English.
    expect(screen.getByTestId("split-again-privacy").textContent).toContain(
      "Names & memos stay private; settlement status is publicly verifiable on World Chain.",
    );
    // P2A-DEVICE-1 (owner phone catch 12-15) — LAW CHANGE: once settled the
    // receipt HIDES 'Invite your bill' (QR + link + share buttons) so the
    // Split again control fits the phone screen. The canonical share/QR lane
    // is pinned live-only by m6QrShare.golden + the unsettled case below.
    expect(screen.queryByTestId("share-url")).toBeNull();
    expect(screen.queryByTestId("invite-qr")).toBeNull();
    expect(btn).toBeTruthy();
  });

  it("click = router.push('/create?draft=...') ONLY — no submit/signature path was touched", async () => {
    mockOracle({
      exists: true,
      state: "executed",
      amount_units: "100000000",
      settled_units: 100000000,
      settlement_id: 0,
      initiated: true,
      executable: false,
      refundable: false,
      claimable: true,
      active_seats: 3,
      seat_wallets: [W1, W2, W3],
      as_of_block: 42,
    });
    render(<BillScreen billId={BILL} />);
    const btn = await screen.findByTestId("split-again");
    fireEvent.click(btn);
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    const route = String(push.mock.calls[0][0]);
    expect(route.startsWith("/create?draft=")).toBe(true);
    const draft = JSON.parse(decodeURIComponent(route.slice("/create?draft=".length)));
    expect(draft).toEqual({
      from: BILL,
      amount: "100.000000",
      seats: [W1, W2, W3],
    });
    // G4 hard assertion: money modules stay silent for the whole interaction.
    expect(txlane.sendOps).not.toHaveBeenCalled();
    expect(txlane.billActionData).not.toHaveBeenCalled();
    expect(txlane.fundEscrowBatch).not.toHaveBeenCalled();
    // ConfirmPreview — the only signature gate BillScreen owns — never opened.
    expect(screen.queryByTestId("confirm-preview")).toBeNull();
  });

  it("unsettled bill: no split-again affordance (receipt state is honest)", async () => {
    mockOracle({
      exists: true,
      state: "initiated",
      amount_units: "100000000",
      settled_units: 0,
      settlement_id: 0,
      initiated: true,
      executable: false,
      refundable: true,
      claimable: false,
      active_seats: 3,
      seat_wallets: [W1, W2, W3],
      as_of_block: 42,
    });
    render(<BillScreen billId={BILL} />);
    await screen.findByTestId("bill-screen");
    await waitFor(() =>
      expect(screen.getByTestId("bill-state").textContent).toContain("Confirmed"),
    );
    expect(screen.queryByTestId("split-again")).toBeNull();
  });

  it("source law: the split-again handler imports nothing from TxLane beyond the existing lane and routes only", () => {
    // normalize-on-read (Windows CRLF trap)
    const text = readFileSync(
      resolve(process.cwd(), "src/components/BillScreen/index.tsx"),
      "utf8",
    ).replace(/\r\n/g, "\n");
    const at = text.indexOf('data-testid="split-again"');
    expect(at).toBeGreaterThan(-1);
    const handler = text.slice(at, text.indexOf("</button>", at));
    expect(handler).toMatch(/router\.push\(/);
    expect(handler).not.toMatch(/sendOps|billActionData|fundEscrowBatch/);
  });
});

describe("#321 settled-vs-paid-out receipt truth (settled ≠ claimed)", () => {
  beforeEach(() => {
    push.mockClear();
    for (const fn of Object.values(txlane)) fn.mockReset();
  });

  it("settled-unclaimed (su>0, 0 claims) reads 'ready to claim', NOT 'Paid out'", async () => {
    mockOracle({
      exists: true, state: "executed", amount_units: "0", settled_units: 100000000,
      settlement_id: 0, initiated: true, fully_confirmed: true, executable: false,
      refundable: false, claimable: true, claimed_mask: "0",
      active_seats: 3, seat_wallets: [W1, W2, W3], as_of_block: 42,
    });
    render(<BillScreen billId={BILL} />);
    await screen.findByTestId("bill-screen");
    await waitFor(() =>
      expect(screen.getByTestId("bill-state").textContent).toContain("Settled ✓ — ready to claim"),
    );
    expect(screen.getByTestId("bill-state").textContent).not.toContain("Paid out ✓");
    expect(screen.getByTestId("bill-money").textContent).toContain("ready to claim");
    expect(screen.getByTestId("bill-money").textContent).not.toContain("paid out in full");
  });

  it("all-seats-claimed (claimed_mask covers seatTotal) reads 'Paid out ✓'", async () => {
    mockOracle({
      exists: true, state: "executed", amount_units: "0", settled_units: 100000000,
      settlement_id: 0, initiated: true, fully_confirmed: true, executable: false,
      refundable: false, claimable: false, claimed_mask: "7", // 0b111 = all 3 seats claimed
      active_seats: 3, seat_wallets: [W1, W2, W3], as_of_block: 42,
    });
    render(<BillScreen billId={BILL} />);
    await screen.findByTestId("bill-screen");
    await waitFor(() =>
      expect(screen.getByTestId("bill-state").textContent).toContain("Paid out ✓"),
    );
    expect(screen.getByTestId("bill-money").textContent).toContain("paid out in full");
  });
});

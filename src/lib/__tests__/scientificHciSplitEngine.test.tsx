// @vitest-environment jsdom
import { CreateBillForm } from "@/components/CreateBillForm";
import {
  assessPositiveFrictionCeremony,
  computeProportionalItemizedSplit,
  formatNeutralSettlementPrompt,
  scanUiCopyForScienceViolations,
  simplifyDebtGraphMinCashFlow,
} from "@/lib/scientificSplitEngine";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const ids = vi.hoisted(() => ({
  CREATOR: "0x1111111111111111111111111111111111111111",
  FRIEND: "0x2222222222222222222222222222222222222222",
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: "authenticated",
    data: { user: { walletAddress: ids.CREATOR } },
  }),
}));

vi.mock("@/components/TxLane", () => ({
  sendOps: vi.fn(async () => ({ ok: true, hash: "0xabc" })),
  createBillData: vi.fn(() => ({ to: "0x0", data: "0x0" })),
}));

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

describe("Scientific HCI & BigInt Split Engine — Module B Mathematical Integrity", () => {
  it("distributes tax and tip proportionally to claimed subtotals rather than equally", () => {
    const res = computeProportionalItemizedSplit({
      members: [
        { id: "1", label: "Sam", itemsAmount: "20.00" },
        { id: "2", label: "Maya", itemsAmount: "60.00" },
      ],
      taxAmount: "6.00",
      tipAmount: "10.00",
      decimals: 2,
    });
    expect(res).not.toBeNull();
    expect(res!.formattedSubtotal).toBe("80.00");
    expect(res!.formattedTaxAndTip).toBe("16.00");
    expect(res!.formattedGrandTotal).toBe("96.00");
    // Sam claimed 25% of items -> 25% of $16.00 = $4.00 -> $24.00 total
    expect(res!.shares[0].formattedTaxTip).toBe("4.00");
    expect(res!.shares[0].formattedTotal).toBe("24.00");
    // Maya claimed 75% of items -> 75% of $16.00 = $12.00 -> $72.00 total
    expect(res!.shares[1].formattedTaxTip).toBe("12.00");
    expect(res!.shares[1].formattedTotal).toBe("72.00");
    expect(
      res!.shares.reduce((sum, s) => sum + s.totalUnits, BigInt(0)),
    ).toBe(res!.grandTotalUnits);
  });

  it("rotates indivisible remainder pennies fairly across roundIndex epochs with zero unit drift", () => {
    const members = [
      { id: "a", label: "Alice", itemsAmount: "10.00" },
      { id: "b", label: "Bob", itemsAmount: "10.00" },
      { id: "c", label: "Charlie", itemsAmount: "10.00" },
    ];
    const r0 = computeProportionalItemizedSplit({
      members,
      taxAmount: "0.01",
      tipAmount: "0",
      decimals: 2,
      roundIndex: 0,
    })!;
    const r1 = computeProportionalItemizedSplit({
      members,
      taxAmount: "0.01",
      tipAmount: "0",
      decimals: 2,
      roundIndex: 1,
    })!;
    const r2 = computeProportionalItemizedSplit({
      members,
      taxAmount: "0.01",
      tipAmount: "0",
      decimals: 2,
      roundIndex: 2,
    })!;

    expect(r0.remainderRecipientLabels).toEqual(["Alice"]);
    expect(r1.remainderRecipientLabels).toEqual(["Bob"]);
    expect(r2.remainderRecipientLabels).toEqual(["Charlie"]);
    for (const r of [r0, r1, r2]) {
      expect(r.shares.reduce((s, x) => s + x.totalUnits, BigInt(0))).toBe(
        BigInt(3001),
      );
    }
  });

  it("simplifies circular debts to 0 transfers and tangled N-member graphs to <= N-1 transfers", () => {
    const cycle = simplifyDebtGraphMinCashFlow([
      { from: "Alice", to: "Bob", amount: "20.00" },
      { from: "Bob", to: "Charlie", amount: "20.00" },
      { from: "Charlie", to: "Alice", amount: "20.00" },
    ])!;
    expect(cycle.transfers).toHaveLength(0);
    expect(cycle.eliminatedTransfers).toBe(3);

    const trip = simplifyDebtGraphMinCashFlow([
      { from: "Alice", to: "Bob", amount: "45.25" },
      { from: "Bob", to: "Charlie", amount: "30.10" },
      { from: "Charlie", to: "Dana", amount: "52.40" },
      { from: "Dana", to: "Eli", amount: "18.75" },
      { from: "Eli", to: "Alice", amount: "12.00" },
      { from: "Alice", to: "Dana", amount: "19.50" },
      { from: "Charlie", to: "Bob", amount: "11.15" },
    ])!;
    expect(trip.participantCount).toBe(5);
    expect(trip.transfers.length).toBeLessThanOrEqual(4);

    // Net balance of every participant after simplified transfers must equal raw net balance
    const rawNet = new Map<string, bigint>();
    const add = (m: Map<string, bigint>, k: string, v: bigint) =>
      m.set(k, (m.get(k) ?? BigInt(0)) + v);
    add(rawNet, "Alice", BigInt(-4525 + 1200 - 1950));
    add(rawNet, "Bob", BigInt(4525 - 3010 + 1115));
    add(rawNet, "Charlie", BigInt(3010 - 5240 - 1115));
    add(rawNet, "Dana", BigInt(5240 - 1875 + 1950));
    add(rawNet, "Eli", BigInt(1875 - 1200));

    const postNet = new Map<string, bigint>();
    for (const tr of trip.transfers) {
      add(postNet, tr.from, -tr.amountUnits);
      add(postNet, tr.to, tr.amountUnits);
    }
    for (const [person, expected] of rawNet.entries()) {
      expect(postNet.get(person) ?? BigInt(0)).toBe(expected);
    }
  });
});

describe("Calibrated Positive Friction & Loss-Aversion Copy Hygiene", () => {
  it("keeps < $100 USD-eq splits at instant_tap and triggers 1200ms hold_to_confirm at >= $100", () => {
    const micro = assessPositiveFrictionCeremony({
      amountRaw: "99.99",
      tokenSymbol: "USDC",
      seatsCount: 3,
    })!;
    expect(micro.mode).toBe("instant_tap");
    expect(micro.holdDurationMs).toBe(0);

    const macroUsdc = assessPositiveFrictionCeremony({
      amountRaw: "100",
      tokenSymbol: "USDC",
      seatsCount: 4,
    })!;
    expect(macroUsdc.mode).toBe("hold_to_confirm");
    expect(macroUsdc.holdDurationMs).toBe(1200);
    expect(macroUsdc.deterministicOutcomeLine).toContain("Protocol fee: $0.00");

    // 250 WLD * $0.40 reference = $100.00 USD-eq -> hold_to_confirm
    const macroWld = assessPositiveFrictionCeremony({
      amountRaw: "250",
      tokenSymbol: "WLD",
      seatsCount: 2,
    })!;
    expect(macroWld.mode).toBe("hold_to_confirm");
  });

  it("formats neutral closure copy and flags Web3 jargon or punitive debt shame", () => {
    const prompt = formatNeutralSettlementPrompt({
      amountFormatted: "24.00",
      tokenLabel: "USDC",
      eventTitle: "Taco Tuesday",
    });
    expect(prompt).toBe("Settle $24.00 USDC to close Taco Tuesday");
    expect(scanUiCopyForScienceViolations(prompt)).toEqual([]);

    const bad = scanUiCopyForScienceViolations(
      "OVERDUE DEBT: Transaction reverted due to nonce / gas fee limit; keep your streak!",
    );
    expect(bad).toContain("PUNITIVE_LOSS_FRAMING");
    expect(bad).toContain("WEB3_JARGON_REVERT");
    expect(bad).toContain("WEB3_JARGON_NONCE");
    expect(bad).toContain("WEB3_JARGON_RAW_GAS");
    expect(bad).toContain("DARK_PATTERN_STREAK");
  });
});

describe("CreateBillForm Progressive Disclosure & Positive Friction UI Integration", () => {
  it("starts with customization drawer closed, applies itemized & netted totals on demand, and gates >= $100 splits behind Positive Friction", async () => {
    render(<CreateBillForm />);

    // 1. Novice Default: drawer exists and starts closed
    const drawer = screen.getByTestId("create-scientific-drawer") as HTMLDetailsElement;
    expect(drawer.open).toBe(false);

    // Enter a valid friend wallet and a $25 micro amount -> instant 1-tap ready
    fireEvent.change(screen.getByTestId("create-payee"), {
      target: { value: ids.FRIEND },
    });
    fireEvent.change(screen.getByTestId("create-amount"), {
      target: { value: "25" },
    });
    expect(screen.queryByTestId("create-positive-friction")).toBeNull();
    expect(screen.getByTestId("create-submit")).not.toBeDisabled();
    expect(screen.getByTestId("create-submit")).toHaveAttribute("data-cta");

    // 2. Secondary Layer: apply proportional itemized split ($24 + $36 + $5.40 + $10.80 = $76.20)
    fireEvent.click(screen.getByTestId("scientific-apply-itemized"));
    expect(screen.getByTestId("create-amount")).toHaveValue("76.20");
    expect(
      (screen.getByTestId("create-note") as HTMLTextAreaElement).value,
    ).toContain("Settle $76.20 USDC to close Friday Dinner");

    // Switch to Min-Cash-Flow group tab simplifier (Sam -20 -> Alex +10, Maya +10) and apply net #0 ($10.00)
    fireEvent.click(screen.getByTestId("scientific-tab-netting"));
    fireEvent.click(screen.getByTestId("scientific-apply-net-0"));
    expect(screen.getByTestId("create-amount")).toHaveValue("10.00");

    // 3. Macro Split (>= $100): Positive Friction ceremony engages and gates submit until confirmed
    fireEvent.change(screen.getByTestId("create-amount"), {
      target: { value: "250" },
    });
    expect(screen.getByTestId("create-positive-friction")).toBeInTheDocument();
    expect(
      screen.getByTestId("create-positive-friction-outcome").textContent,
    ).toContain("Protocol fee: $0.00");
    expect(screen.getByTestId("create-submit")).toBeDisabled();

    // Accessible confirmation arms the ceremony -> submit unlocks
    fireEvent.click(screen.getByTestId("create-hold-a11y-check"));
    expect(screen.getByTestId("create-submit")).not.toBeDisabled();
    expect(screen.getByTestId("create-submit")).toHaveAttribute("data-cta");

    // Changing the amount automatically disarms Positive Friction so no bait-and-switch is possible
    fireEvent.change(screen.getByTestId("create-amount"), {
      target: { value: "300" },
    });
    expect(screen.getByTestId("create-submit")).toBeDisabled();
  });
});

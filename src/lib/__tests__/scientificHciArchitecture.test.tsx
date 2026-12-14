// @vitest-environment jsdom
import { execFileSync } from "node:child_process";
import path from "node:path";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HoldToConfirmButton } from "@/components/HoldToConfirmButton";
import {
  narrateCsoSafeTxError,
  sanitizeInvisibleChainLeak,
  scanInvisibleChainViolations,
} from "@/lib/invisibleChainAudit";
import {
  DOHERTY_OPTIMISTIC_BUDGET_MS,
  DOHERTY_SYSTEM_CEILING_MS,
  FITTS_PRIMARY_CTA_MIN_PX,
  HICK_MAX_PRIMARY_PATHWAYS,
  HOLD_TO_CONFIRM_DURATION_MS,
  SWELLER_MAX_PRIMARY_CHUNKS,
  evaluateHabitFunnelTargets,
  evaluatePositiveFriction,
  formatAtomicUsdcExact,
  formatNeutralSettlementReminder,
} from "@/lib/positiveFrictionPolicy";
import {
  allocateProportionalItemizedSplit,
  simplifyDebtGraphMinCashFlow,
  type DebtObligation,
} from "@/lib/csoScientificSplitGraph";

/** Deterministic LCG PRNG for reproducible property tests. */
function makePrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
}

describe("Scientific HCI, Behavioral Economics & Web3 Architecture Suite", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("enforces quantitative psychophysics constants (Sweller, Hick-Hyman, Fitts, Doherty)", () => {
    expect(SWELLER_MAX_PRIMARY_CHUNKS).toBe(4);
    expect(HICK_MAX_PRIMARY_PATHWAYS).toBe(3);
    expect(FITTS_PRIMARY_CTA_MIN_PX).toBe(48);
    expect(DOHERTY_OPTIMISTIC_BUDGET_MS).toBeLessThanOrEqual(100);
    expect(DOHERTY_SYSTEM_CEILING_MS).toBe(400);
    expect(HOLD_TO_CONFIRM_DURATION_MS).toBe(1200);
  });

  it("allocates proportional tax & tip in pure BigInt with exact sum conservation across 300 receipts", () => {
    // Concrete restaurant check: Alice $60, Bob $30, Maya $10 -> Subtotal $100, Tax $8.875, Tip $20.00
    const dinner = allocateProportionalItemizedSplit({
      seats: [
        { seatId: "alice", itemsAtomic: BigInt(60_000_000) },
        { seatId: "bob", itemsAtomic: BigInt(30_000_000) },
        { seatId: "maya", itemsAtomic: BigInt(10_000_000) },
      ],
      taxAtomic: BigInt(8_875_000),
      tipAtomic: BigInt(20_000_000),
      roundSeed: "dinner-001",
    });
    expect(dinner.grandTotalAtomic).toBe(BigInt(128_875_000));
    expect(dinner.allocations[0].totalAtomic).toBe(BigInt(77_325_000)); // 60% of 128.875
    expect(dinner.allocations[1].totalAtomic).toBe(BigInt(38_662_500)); // 30% of 128.875
    expect(dinner.allocations[2].totalAtomic).toBe(BigInt(12_887_500)); // 10% of 128.875

    // Equal 3-way indivisible split ($100.00 total = $33.333333 * 3 + 1 micro-USDC remainder)
    const winners = new Set<string>();
    for (let r = 0; r < 12; r += 1) {
      const equalThree = allocateProportionalItemizedSplit({
        seats: [
          { seatId: "alice", itemsAtomic: BigInt(33_333_333) },
          { seatId: "bob", itemsAtomic: BigInt(33_333_333) },
          { seatId: "charlie", itemsAtomic: BigInt(33_333_333) },
        ],
        taxAtomic: BigInt(1),
        tipAtomic: BigInt(0),
        roundSeed: `recurring-round-${r}`,
      });
      expect(equalThree.grandTotalAtomic).toBe(BigInt(100_000_000));
      expect(equalThree.remainderDistributedAtomic).toBe(BigInt(1));
      for (const row of equalThree.allocations) {
        if (row.remainderAtomic === BigInt(1)) winners.add(row.seatId);
      }
    }
    // Across 12 hash-rotated rounds, remainder does not stick permanently to seat 0
    expect(winners.size).toBeGreaterThan(1);

    // Randomized property test across 300 multi-seat bills (2..10 participants)
    const nextRand = makePrng(20261214);
    for (let trial = 0; trial < 300; trial += 1) {
      const seatCount = 2 + (nextRand() % 9);
      const seats = Array.from({ length: seatCount }, (_, idx) => ({
        seatId: `seat_${idx}`,
        itemsAtomic: BigInt(1 + (nextRand() % 200_000_000)),
      }));
      const taxAtomic = BigInt(nextRand() % 25_000_000);
      const tipAtomic = BigInt(nextRand() % 40_000_000);

      const res = allocateProportionalItemizedSplit({
        seats,
        taxAtomic,
        tipAtomic,
        roundSeed: `prop-${trial}`,
      });

      const sumTotals = res.allocations.reduce((acc, a) => acc + a.totalAtomic, BigInt(0));
      const expectedTotal =
        seats.reduce((acc, s) => acc + s.itemsAtomic, BigInt(0)) + taxAtomic + tipAtomic;
      expect(sumTotals).toBe(expectedTotal);
      expect(res.grandTotalAtomic).toBe(expectedTotal);
      expect(Number(res.remainderDistributedAtomic)).toBeLessThan(seatCount);
    }
  });

  it("simplifies cyclic multi-party debt graphs to <= N - 1 transfers with receipt lineage", () => {
    // Classic 3-cycle ($20 -> $20 -> $20) collapses to 0 transfers
    const closedCycle = simplifyDebtGraphMinCashFlow([
      { from: "alice", to: "bob", amountAtomic: BigInt(20_000_000), receiptId: "rcpt_hotel" },
      { from: "bob", to: "charlie", amountAtomic: BigInt(20_000_000), receiptId: "rcpt_taxi" },
      { from: "charlie", to: "alice", amountAtomic: BigInt(20_000_000), receiptId: "rcpt_dinner" },
    ]);
    expect(closedCycle.activeParticipantCount).toBe(0);
    expect(closedCycle.transfers).toHaveLength(0);

    // Randomized property test across 200 cyclic graphs (3..11 members)
    const nextRand = makePrng(4801214);
    for (let g = 0; g < 200; g += 1) {
      const nNodes = 3 + (nextRand() % 9);
      const nEdges = 3 + (nextRand() % 24);
      const edges: DebtObligation[] = [];
      for (let e = 0; e < nEdges; e += 1) {
        const u = nextRand() % nNodes;
        let v = nextRand() % nNodes;
        if (v === u) v = (u + 1) % nNodes;
        edges.push({
          from: `member_${u}`,
          to: `member_${v}`,
          amountAtomic: BigInt(10_000 + (nextRand() % 50_000_000)),
          receiptId: `rcpt_${g}_${e}`,
        });
      }

      const simplified = simplifyDebtGraphMinCashFlow(edges);
      expect(simplified.transfers.length).toBeLessThanOrEqual(
        simplified.maxTheoreticalTransfers,
      );

      // Reconstruct net vertex balances from simplified transfers and assert exact equality
      const reconstructed: Record<string, bigint> = {};
      for (const k of Object.keys(simplified.netBalancesAtomic)) {
        reconstructed[k] = BigInt(0);
      }
      for (const tr of simplified.transfers) {
        expect(tr.amountAtomic > BigInt(0)).toBe(true);
        expect(tr.sourceReceiptIds.length).toBeGreaterThanOrEqual(1);
        reconstructed[tr.from] = (reconstructed[tr.from] ?? BigInt(0)) - tr.amountAtomic;
        reconstructed[tr.to] = (reconstructed[tr.to] ?? BigInt(0)) + tr.amountAtomic;
      }
      for (const [party, netBal] of Object.entries(simplified.netBalancesAtomic)) {
        expect(reconstructed[party] ?? BigInt(0)).toBe(netBal);
      }
    }
  });

  it("enforces calibrated positive friction, $0.00 fee honesty, neutral framing, and funnel targets", () => {
    const micro = evaluatePositiveFriction({
      amountAtomic: BigInt(24_500_000),
      recipientLabel: "@maya",
    });
    expect(micro.ceremony).toBe("instant_tap");
    expect(micro.holdDurationMs).toBe(0);
    expect(micro.feeAtomic).toBe(BigInt(0));
    expect(micro.deterministicOutcomeSummary).toBe(
      "@maya receives exactly $24.50; Fee: $0.00",
    );

    const macro = evaluatePositiveFriction({
      amountAtomic: BigInt(500_000_000),
      recipientLabel: "Recipient",
    });
    expect(macro.ceremony).toBe("hold_to_confirm");
    expect(macro.riskTier).toBe("macro");
    expect(macro.holdDurationMs).toBe(1200);
    expect(macro.deterministicOutcomeSummary).toBe(
      "Recipient receives exactly $500.00; Fee: $0.00",
    );

    const smallEscrow = evaluatePositiveFriction({
      amountAtomic: BigInt(40_000_000),
      isProgrammableEscrow: true,
    });
    expect(smallEscrow.ceremony).toBe("hold_to_confirm");
    expect(smallEscrow.holdDurationMs).toBe(1200);

    expect(formatAtomicUsdcExact(BigInt(33_333_334))).toBe("$33.333334");

    const reminder = formatNeutralSettlementReminder({
      amountAtomic: BigInt(24_000_000),
      billTitle: "Friday Dinner",
      closesInHours: 4,
    });
    expect(reminder).toBe(
      "TandaBill auto-reminder: Settle $24.00 to close Friday Dinner (4h left)",
    );
    expect(reminder).not.toMatch(/overdue|debt|penalty|late fee/i);

    const healthyFunnel = evaluateHabitFunnelTargets({
      medianTtfsSeconds: 31,
      guestToVerifiedRateBps: 4100,
      settledWithin24hRateBps: 8650,
    });
    expect(healthyFunnel.allTargetsMet).toBe(true);
  });

  it("renders HoldToConfirmButton with instant 1-tap <$100, 1.2s hold >=$100, cancel-on-release, and idempotency lock", () => {
    vi.useFakeTimers();

    // 1. Instant tap (< $100) fires immediately and locks idempotencyKey against double-tap
    const onMicroConfirm = vi.fn();
    const { unmount } = render(
      <HoldToConfirmButton
        amountAtomic={BigInt(18_000_000)}
        idempotencyKey="idem_micro_1"
        label="Pay $18.00"
        recipientLabel="@sam"
        onConfirm={onMicroConfirm}
      />,
    );

    const microBtn = screen.getByRole("button", { name: "Pay $18.00" });
    expect(microBtn.className).toContain("min-h-[48px]");
    fireEvent.click(microBtn);
    fireEvent.click(microBtn);
    expect(onMicroConfirm).toHaveBeenCalledTimes(1);
    expect(onMicroConfirm).toHaveBeenCalledWith({
      idempotencyKey: "idem_micro_1",
      ceremony: "instant_tap",
    });
    unmount();

    // 2. Macro hold ($500.00): early release at 600ms cancels; full 1200ms hold commits once
    const onMacroConfirm = vi.fn();
    render(
      <HoldToConfirmButton
        amountAtomic={BigInt(500_000_000)}
        idempotencyKey="idem_macro_500"
        label="Settle Split"
        recipientLabel="Recipient"
        onConfirm={onMacroConfirm}
      />,
    );

    const macroBtn = screen.getByRole("button", {
      name: /Hold 1\.2s to confirm \$500\.00/i,
    });
    expect(
      screen.getByText("Recipient receives exactly $500.00; Fee: $0.00"),
    ).toBeTruthy();

    // Plain click without holding must NOT bypass the 1.2s hold ceremony
    fireEvent.click(macroBtn);
    expect(onMacroConfirm).not.toHaveBeenCalled();

    // Release after 600ms (< 1200ms) cancels cleanly
    fireEvent.pointerDown(macroBtn);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.pointerUp(macroBtn);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onMacroConfirm).not.toHaveBeenCalled();

    // Full 1200ms hold commits exactly once
    fireEvent.pointerDown(macroBtn);
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(onMacroConfirm).toHaveBeenCalledTimes(1);
    expect(onMacroConfirm).toHaveBeenCalledWith({
      idempotencyKey: "idem_macro_500",
      ceremony: "hold_to_confirm",
    });

    // Repeated hold with same idempotencyKey cannot double-execute
    fireEvent.pointerDown(macroBtn);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(onMacroConfirm).toHaveBeenCalledTimes(1);
  });

  it("scrubs RPC URLs, API keys, raw 0x hex calldata, and EVM jargon from unknown tx errors", () => {
    const leakedProviderError =
      "JSON-RPC error at https://worldchain-mainnet.g.alchemy.com/v2/secretApiKey999: execution reverted 0x08c379a0000000000000000000000020 max fee per gas 42 gwei nonce too low on smart contract 0x71C7656EC7ab88b098defB751B7401B5f6d8976F";

    const narrated = narrateCsoSafeTxError(leakedProviderError);
    expect(narrated).not.toContain("alchemy.com");
    expect(narrated).not.toContain("secretApiKey999");
    expect(narrated).not.toMatch(/0x[0-9a-fA-F]{6,}/);
    expect(scanInvisibleChainViolations(narrated)).toEqual([]);

    // Golden pin preserved: plain non-chain diagnostic strings & known stages pass cleanly
    expect(narrateCsoSafeTxError("panic 42")).toContain("panic 42");
    expect(
      narrateCsoSafeTxError("Stuck at relayer: eternal pending"),
    ).toBe("Stuck at relayer: eternal pending");
    expect(sanitizeInvisibleChainLeak("0xdeadbeefcafebabe")).toMatch(
      /nothing was sent/i,
    );
  });

  it("passes the standalone 4-Step Scientific HCI Pre-Commit Gate CLI", () => {
    const scriptPath = path.resolve(
      process.cwd(),
      "scripts/hci_scientific_gate.mjs",
    );
    const out = execFileSync(process.execPath, [scriptPath], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    expect(out).toContain("SCIENTIFIC HCI 4-STEP GATE PASS");
  });
});

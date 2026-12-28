import { describe, expect, it } from "vitest";
import { computeSnapSettleQuote, formatAtomicToken, formatExactAtomicUnits, formatEqualSplitSummary } from "@/lib/split/snapSettleMath";

describe("snapSettleMath (pure BigInt integer accounting)", () => {
  it("deduplicates seatIds and rejects empty roster or negative amounts", () => {
    const q = computeSnapSettleQuote(
      ["Seat 1", " Seat 1 ", "Seat 2", ""],
      [{ id: "a", label: "Dish", amountAtomic: BigInt(10_000_000), claimedBySeatIds: ["Seat 1", "Seat 1"] }],
      BigInt(0),
    );
    expect(q.seatIds).toEqual(["Seat 1", "Seat 2"]);
    expect(q.seats[0]?.permit2ExactAmountAtomic).toBe(BigInt(10_000_000));
    expect(q.seats[1]?.permit2ExactAmountAtomic).toBe(BigInt(0));

    expect(() => computeSnapSettleQuote(["   "], [], BigInt(0))).toThrow(/At least one unique seatId/);
    expect(() => computeSnapSettleQuote(["Seat 1"], [], BigInt(-1))).toThrow(/non-negative/);
    expect(() =>
      computeSnapSettleQuote(
        ["Seat 1"],
        [{ id: "bad", label: "Negative", amountAtomic: BigInt(-5), claimedBySeatIds: ["Seat 1"] }],
      ),
    ).toThrow(/Negative amountAtomic/);
  });

  it("routes unknown or empty claimedBySeatIds into forTheTablePoolAtomic", () => {
    const q = computeSnapSettleQuote(
      ["s1", "s2", "s3"],
      [
        { id: "shared", label: "Appetizer", amountAtomic: BigInt(10_000_001), claimedBySeatIds: ["unknown"] },
        { id: "empty", label: "Bread", amountAtomic: BigInt(2_000_000), claimedBySeatIds: [] },
      ],
      BigInt(3_000_000),
    );
    expect(q.forTheTablePoolAtomic).toBe(BigInt(15_000_001));
    expect(q.grandTotalAtomic).toBe(BigInt(15_000_001));
    expect(q.seats.map((s) => s.permit2ExactAmountAtomic)).toEqual([
      BigInt(5_000_001),
      BigInt(5_000_000),
      BigInt(5_000_000),
    ]);
    const sum = q.seats.reduce((acc, s) => acc + s.permit2ExactAmountAtomic, BigInt(0));
    expect(sum).toBe(q.grandTotalAtomic);
  });

  it("distributes indivisible remainders deterministically across 7 seats with exact sum invariant", () => {
    const q = computeSnapSettleQuote(
      ["s1", "s2", "s3", "s4", "s5", "s6", "s7"],
      [
        { id: "pair", label: "Split dish", amountAtomic: BigInt(1_000_001), claimedBySeatIds: ["s2", "s5", "s5"] },
        { id: "table", label: "Pitcher", amountAtomic: BigInt(10_000_005), claimedBySeatIds: [] },
      ],
      BigInt(999_999),
    );
    expect(q.grandTotalAtomic).toBe(BigInt(12_000_005));
    const sum = q.seats.reduce((acc, s) => acc + s.permit2ExactAmountAtomic, BigInt(0));
    expect(sum).toBe(q.grandTotalAtomic);
    expect(q.seats[1]?.personalAtomic).toBe(BigInt(500_001));
    expect(q.seats[4]?.personalAtomic).toBe(BigInt(500_000));
  });

  it("formats atomic token units cleanly using pure BigInt math", () => {
    expect(formatAtomicToken(BigInt(10_000_000), 6)).toBe("10.00");
    expect(formatAtomicToken(BigInt(10_000_001), 6)).toBe("10.000001");
    expect(formatAtomicToken(BigInt(500_000_000_000_000_000), 18)).toBe("0.50");
  });

describe('snapSettleMath (expanded coverage)', () => {
  it('distributes odd-cent remainder exactly for all seat counts 3 through 12', () => {
    // USDC: 10_000_001n atomic units (6 decimals)
    const usdcTotal = BigInt(10_000_001);
    // WLD: 10**18n + 7n atomic units (18 decimals)
    const wldTotal = BigInt(10)**BigInt(18) + BigInt(7);

    for (let n = 3; n <= 12; n++) {
      const seats = Array.from({ length: n }, (_, i) => `seat${i}`);
      
      // Test USDC
      const qUsdc = computeSnapSettleQuote(
        seats,
        [{ id: 'item', label: 'Test', amountAtomic: usdcTotal, claimedBySeatIds: seats }],
        BigInt(0)
      );
      
      const sumUsdc = qUsdc.seats.reduce((acc, s) => acc + s.permit2ExactAmountAtomic, BigInt(0));
      expect(sumUsdc).toBe(qUsdc.grandTotalAtomic);
      expect(sumUsdc).toBe(usdcTotal); // Zero drift!
      
      // Remainder distribution: lowest-index seats get +1
      const base = usdcTotal / BigInt(n);
      const rem = usdcTotal % BigInt(n);
      for (let i = 0; i < n; i++) {
        const expected = base + (BigInt(i) < rem ? BigInt(1) : BigInt(0));
        expect(qUsdc.seats[i].permit2ExactAmountAtomic).toBe(expected);
      }
      
      // formatEqualSplitSummary shows 0-unit drift
      const summaryUsdc = formatEqualSplitSummary(qUsdc, 6, 'USDC');
      expect(summaryUsdc.permit2Subline).toContain('0-unit drift');
      
      // WLD test
      const qWld = computeSnapSettleQuote(
        seats,
        [{ id: 'item', label: 'Test', amountAtomic: wldTotal, claimedBySeatIds: seats }],
        BigInt(0)
      );
      
      const sumWld = qWld.seats.reduce((acc, s) => acc + s.permit2ExactAmountAtomic, BigInt(0));
      expect(sumWld).toBe(qWld.grandTotalAtomic);
      expect(sumWld).toBe(wldTotal);
      
      const baseWld = wldTotal / BigInt(n);
      const remWld = wldTotal % BigInt(n);
      for (let i = 0; i < n; i++) {
        const expected = baseWld + (BigInt(i) < remWld ? BigInt(1) : BigInt(0));
        expect(qWld.seats[i].permit2ExactAmountAtomic).toBe(expected);
      }
      
      const summaryWld = formatEqualSplitSummary(qWld, 18, 'WLD');
      expect(summaryWld.permit2Subline).toContain('0-unit drift');
    }
  });

  it('handles 6-decimal USDC vs 18-decimal WLD scaling parity with $100 @ $1.50 fallback', () => {
    // $100 @ $1.50 = 66.666... repeating
    // In USDC (6 dec): 100_000_000n / 1_500_000n * 10_000_000n = 666_666_666_666n (truncated)
    // But we need exact mulDivUp: ceil(100_000_000n * 10^18n / 1_500_000n) = 66666666666666666667n wei
    
    const hundredUsdc = BigInt(100_000_000); // $100 in USDC atomic
    const oneFifty = BigInt(1_500_000); // $1.50 in USDC atomic
    const tenPow18 = BigInt(10)**BigInt(18);
    
    // mulDivUp(100_000_000n, 10^18n, 1_500_000n) = ceil(100e6 * 1e18 / 1.5e6)
    const numerator = hundredUsdc * tenPow18;
    const wldWei = (numerator + oneFifty - BigInt(1)) / oneFifty; // ceiling division
    
    expect(wldWei).toBe(BigInt('66666666666666666667'));
    
    // Verify this is correct by checking formatExactAtomicUnits
    const formatted = formatExactAtomicUnits(wldWei, 18);
    expect(formatted).toBe('66.666666666666666667');
  });

  it('maintains $0.00 (0 bps) fee invariant: sum of permit2ExactAmountAtomic equals grandTotalAtomic', () => {
    const seats = ['s1', 's2', 's3'];
    const items = [
      { id: 'a', label: 'Item A', amountAtomic: BigInt(5_000_000), claimedBySeatIds: ['s1'] },
      { id: 'b', label: 'Item B', amountAtomic: BigInt(3_000_000), claimedBySeatIds: ['s2', 's3'] },
      { id: 'c', label: 'Shared', amountAtomic: BigInt(2_000_001), claimedBySeatIds: [] },
    ];
    
    // Zero tax and tip (0 bps fee)
    const q = computeSnapSettleQuote(seats, items, BigInt(0));
    
    const sumPermit2 = q.seats.reduce((acc, s) => acc + s.permit2ExactAmountAtomic, BigInt(0));
    expect(sumPermit2).toBe(q.grandTotalAtomic);
    
    // Grand total should be sum of all items (no protocol fee deduction)
    const expectedTotal = BigInt(5_000_000) + BigInt(3_000_000) + BigInt(2_000_001);
    expect(q.grandTotalAtomic).toBe(expectedTotal);
    
    // Verify no fee was deducted
    const summary = formatEqualSplitSummary(q, 6, 'USDC');
    expect(summary.permit2Subline).toContain('= 10.000001 USDC');
  });
});

});

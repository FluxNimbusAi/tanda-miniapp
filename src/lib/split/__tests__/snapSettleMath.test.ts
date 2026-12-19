import { describe, expect, it } from "vitest";
import { computeSnapSettleQuote, formatAtomicToken } from "@/lib/split/snapSettleMath";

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
});

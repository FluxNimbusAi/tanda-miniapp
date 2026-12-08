// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BILL_CTX_KEY,
  CONTACT_MEM_KEY,
  buildSmartFundSuggestions,
  deriveContactProfiles,
  readBillContext,
  readLocalContacts,
  saveBillContext,
  saveContactInteraction,
} from "@/lib/billContextMemory";

const PEER_A = "0x31509269cfd3c227f5a7b2640bc03bd1da44084f";
const PEER_B = "0x2cf606f6ca5a5159816ac3c55eed64c672e54a1b";
const SELF = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
const BILL_1 = "0x5dbda2c3270377fa6b2552c8d09a51dcc67112ca";
const BILL_2 = "0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f";

beforeEach(() => {
  window.localStorage.removeItem(BILL_CTX_KEY);
  window.localStorage.removeItem(CONTACT_MEM_KEY);
});

afterEach(() => {
  window.localStorage.removeItem(BILL_CTX_KEY);
  window.localStorage.removeItem(CONTACT_MEM_KEY);
  vi.restoreAllMocks();
});

describe("billContextMemory & Smart Contact Prefills", () => {
  it("saves and reloads planned bill context and records per-contact memory", () => {
    saveBillContext({
      billId: BILL_1,
      plannedAmount: "0.02",
      tokenSym: "USDC",
      note: "Coffee test",
      seats: [SELF, PEER_A],
      handles: { [PEER_A]: "alice" },
    });

    const ctx = readBillContext(BILL_1.toUpperCase());
    expect(ctx).not.toBeNull();
    expect(ctx?.plannedAmount).toBe("0.02");
    expect(ctx?.note).toBe("Coffee test");

    const contacts = readLocalContacts(SELF);
    expect(contacts).toHaveLength(1);
    expect(contacts[0].address).toBe(PEER_A);
    expect(contacts[0].username).toBe("alice");
    expect(contacts[0].lastAmount).toBe("0.02");
  });

  it("derives contact prefill profiles with lastAmount, halfAmount, and settled counts", () => {
    saveContactInteraction({ address: PEER_B, username: "bob", amount: "1.5", tokenSym: "USDC" });
    const profiles = deriveContactProfiles({
      bills: [
        {
          bill_id: BILL_2,
          status: "executed",
          amount_units: "200000",
          counterparty: PEER_A,
          token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
        },
        {
          bill_id: BILL_1,
          status: "joined",
          counterparty: PEER_A,
        },
      ],
      localContacts: readLocalContacts(SELF),
      handles: new Map([[PEER_A, "creator480"]]),
      excludeWallet: SELF,
    });

    expect(profiles[0].address).toBe(PEER_A);
    expect(profiles[0].displayLabel).toBe("@creator480");
    expect(profiles[0].lastAmount).toBe("0.20");
    expect(profiles[0].halfAmount).toBe("0.10");
    expect(profiles[0].settledCount).toBe(1);
    expect(profiles[0].totalCount).toBe(2);

    const bob = profiles.find((p) => p.address === PEER_B);
    expect(bob?.lastAmount).toBe("1.50");
    expect(bob?.halfAmount).toBe("0.75");
  });

  it("orders smart Fund escrow suggestions without hardcoded $25 fallback", () => {
    // Priority 1: on-chain logged expense
    const p1 = buildSmartFundSuggestions({
      dec: 6,
      sym: "USDC",
      seatCount: 2,
      onChainExpenseUnits: 200000,
      urlAmount: "0.02",
      savedCtx: null,
      contactProfile: null,
    });
    expect(p1.autoFillAmount).toBe("0.10");
    expect(p1.chips[0].label).toContain("My share (0.10 USDC)");

    // Priority 2: URL or local draft planned amount
    const p2 = buildSmartFundSuggestions({
      dec: 6,
      sym: "USDC",
      seatCount: 2,
      onChainExpenseUnits: 0,
      urlAmount: "0.02",
      savedCtx: {
        billId: BILL_1,
        plannedAmount: "0.02",
        tokenSym: "USDC",
        note: "Micro check",
        seats: [SELF, PEER_A],
        updatedAt: Date.now(),
      },
      contactProfile: null,
    });
    expect(p2.autoFillAmount).toBe("0.02");
    expect(p2.autoFillSource).toContain("Micro check");
    expect(p2.chips.some((c) => c.amount === "0.02" && c.label.includes("Planned"))).toBe(true);
    expect(p2.chips.some((c) => c.amount === "0.01" && c.label.includes("1-seat"))).toBe(true);

    // Empty handle falls back to EIP-55 checksummed short address (never lowercase hex)
    const fallbackProfiles = deriveContactProfiles({
      bills: [
        {
          bill_id: BILL_2,
          status: "executed",
          amount_units: "200000",
          counterparty: PEER_A,
          token: "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
        },
      ],
      excludeWallet: SELF,
    });
    expect(fallbackProfiles[0].displayLabel).toBe("0x3150…084F");

    // Priority 3: Contact history on a 2-seat bill defaults to 1-seat share (0.10) with full split second
    const p3 = buildSmartFundSuggestions({
      dec: 6,
      sym: "USDC",
      seatCount: 2,
      onChainExpenseUnits: 0,
      urlAmount: null,
      savedCtx: null,
      contactProfile: {
        address: PEER_A,
        username: "creator480",
        displayLabel: "@creator480",
        lastAmount: "0.20",
        halfAmount: "0.10",
        recentAmounts: ["0.20"],
        settledCount: 1,
        totalCount: 2,
        tokenSym: "USDC",
      },
    });
    expect(p3.autoFillAmount).toBe("0.10");
    expect(p3.autoFillSource).toContain("1-seat share (0.10 USDC)");
    expect(p3.autoFillSource).toContain("@creator480");
    expect(p3.chips[0]).toEqual({ amount: "0.10", label: "My 1-seat share (0.10 USDC)" });
    expect(p3.chips.some((c) => c.amount === "0.20")).toBe(true);

    // Empty context: never auto-fills 25.00
    const pEmpty = buildSmartFundSuggestions({
      dec: 6,
      sym: "USDC",
      seatCount: 2,
      onChainExpenseUnits: 0,
      urlAmount: null,
      savedCtx: null,
      contactProfile: null,
    });
    expect(pEmpty.autoFillAmount).toBeNull();
    expect(pEmpty.placeholder).toBe("0.02 or 5.00 USDC");
    expect(pEmpty.chips.map((c) => c.amount)).toEqual(["0.02", "1", "5", "10"]);
  });
});

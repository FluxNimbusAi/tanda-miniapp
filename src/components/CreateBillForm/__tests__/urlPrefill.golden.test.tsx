import { describe, expect, it } from "vitest";
import { parseCreateUrlPrefill } from "@/lib/createUrlPrefill";

describe("CreateBillForm ?to=&amount= Trust->Create handoff prefill", () => {
  it("accepts a World @handle counterparty token and optional USDC amount", () => {
    expect(parseCreateUrlPrefill("?to=%40samaltman&amount=12.50")).toEqual({
      to: "@samaltman",
      amount: "12.50",
      presetMicroPersona: undefined,
      hasDraft: false,
    });
  });

  it("accepts a checksummed 0x EVM address counterparty token", () => {
    const addr = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
    expect(parseCreateUrlPrefill(`?to=${addr}`)).toEqual({
      to: addr,
      amount: undefined,
      presetMicroPersona: undefined,
      hasDraft: false,
    });
  });

  it("supports preset=micro alongside persona without clobbering clean drafts", () => {
    expect(parseCreateUrlPrefill("?preset=micro&persona=agent")).toEqual({
      to: undefined,
      amount: undefined,
      presetMicroPersona: "agent",
      hasDraft: false,
    });
  });

  it("fails closed on malformed recipients, negative/zero/excess-decimal amounts, and XSS payloads", () => {
    expect(parseCreateUrlPrefill("?to=javascript:alert(1)&amount=-5")).toEqual({
      to: undefined,
      amount: undefined,
      presetMicroPersona: undefined,
      hasDraft: false,
    });
    expect(parseCreateUrlPrefill("?to=0x1234&amount=0.00")).toEqual({
      to: undefined,
      amount: undefined,
      presetMicroPersona: undefined,
      hasDraft: false,
    });
    expect(parseCreateUrlPrefill("?to=@valid_user&amount=1.1234567")).toEqual({
      to: "@valid_user",
      amount: undefined,
      presetMicroPersona: undefined,
      hasDraft: false,
    });
  });

  it("defers completely when draft= is present", () => {
    expect(parseCreateUrlPrefill("?draft=abc&to=@samaltman&amount=10")).toEqual({
      hasDraft: true,
    });
  });

  describe("inviter alias resolves to canonical ref (fail-closed)", () => {
    it("aliases inviter=alice onto ref with the other prefill params", () => {
      const qs = new URLSearchParams({
        invited: "1",
        inviter: "alice",
        amount: "10",
        token: "WLD",
        seats: "3",
      }).toString();
      expect(parseCreateUrlPrefill(qs)).toMatchObject({
        invited: true,
        ref: "alice",
        amount: "10",
        token: "WLD",
        seats: 3,
        hasDraft: false,
      });
    });

    it("prefers the canonical ref param over the inviter alias", () => {
      const qs = "?invited=1&ref=bob&inviter=alice";
      expect(parseCreateUrlPrefill(qs).ref).toBe("bob");
    });

    it("fails closed when the inviter payload is not a handle", () => {
      const qs = "?invited=1&inviter=javascript:alert(1)";
      expect(parseCreateUrlPrefill(qs).ref).toBeUndefined();
    });
  });
});

// S29B-4 (t_64696f38) ZERO DEAD-END STATES — classifier golden.
// Pins the 13-code SDK vocabulary (read from minikit-js 2.0.3
// build/chunk-AH3WTRZY.js SendTransactionErrorCodes2), the UI reason mapping,
// and the copy law: every terminal failure has a headline, an honest money
// state, and a next action — and no banned marketing register.
import { describe, expect, it } from "vitest";
import {
  DEAD_END_COPY,
  SEND_TRANSACTION_CODES,
  classifySendOpsError,
  deadEndLine,
  reasonFromCode,
  type OpsFailReason,
} from "../deadEnds";

describe("deadEnds — SDK code vocabulary", () => {
  it("carries exactly the 13 codes minikit-js 2.0.3 can surface", () => {
    expect([...SEND_TRANSACTION_CODES].sort()).toEqual(
      [
        "daily_tx_limit_reached",
        "disallowed_operation",
        "generic_error",
        "input_error",
        "invalid_contract",
        "invalid_operation",
        "malicious_operation",
        "permitted_amount_exceeds_slippage",
        "permitted_amount_not_found",
        "simulation_failed",
        "transaction_failed",
        "user_rejected",
        "validation_error",
      ].sort(),
    );
  });

  it("maps the codes that need their own recovery line", () => {
    expect(reasonFromCode("user_rejected")).toBe("user_reject");
    expect(reasonFromCode("daily_tx_limit_reached")).toBe("daily_limit");
    expect(reasonFromCode("invalid_contract")).toBe("contract_not_allowed");
    expect(reasonFromCode("simulation_failed")).toBe("simulation_failed");
    expect(reasonFromCode("permitted_amount_exceeds_slippage")).toBe("simulation_failed");
    expect(reasonFromCode("permitted_amount_not_found")).toBe("simulation_failed");
    // every remaining code must still land somewhere — never undefined
    for (const c of ["input_error", "transaction_failed", "generic_error",
      "disallowed_operation", "validation_error", "malicious_operation",
      "invalid_operation"]) {
      expect(reasonFromCode(c)).toBe("failed");
    }
  });
});

describe("deadEnds — classifySendOpsError", () => {
  it("SendTransactionError with a known code classifies by code", () => {
    const e = Object.assign(new Error("User rejected the transaction"), {
      name: "SendTransactionError",
      code: "user_rejected",
    });
    const c = classifySendOpsError(e);
    expect(c.reason).toBe("user_reject");
    expect(c.code).toBe("user_rejected");
    // rank 11 law: a cancel is a decision, NOT "could not reach your wallet"
    expect(c.headline).toMatch(/cancel/i);
    expect(c.headline).not.toBe(DEAD_END_COPY.not_ready.headline);
  });

  it("EIP-1193 4001 reject reads as user cancel", () => {
    const e = Object.assign(new Error("User rejected request"), { code: 4001 });
    expect(classifySendOpsError(e).reason).toBe("user_reject");
  });

  it("4902 / unrecognized chain reads as wrong network", () => {
    const a = Object.assign(new Error("Unrecognized chain ID"), { code: 4902 });
    expect(classifySendOpsError(a).reason).toBe("wrong_network");
    const b = Object.assign(new Error("please switch network"), {});
    expect(classifySendOpsError(b).reason).toBe("wrong_network");
  });

  it("insufficient-balance messages get the fund-then-retry line", () => {
    const e = Object.assign(new Error("Insufficient funds for gas"), {});
    expect(classifySendOpsError(e).reason).toBe("insufficient_balance");
  });

  it("MiniKit-absent / fallback shapes read as not_ready, not failed", () => {
    const e = Object.assign(new Error("MiniKit is not available in this environment"), {});
    expect(classifySendOpsError(e).reason).toBe("not_ready");
  });

  it("anything unrecognised still returns a full copy block, never a raw throw", () => {
    const c = classifySendOpsError("weird string failure");
    expect(c.reason).toBe("failed");
    expect(c.headline.length).toBeGreaterThan(0);
    expect(c.nextAction.length).toBeGreaterThan(0);
  });
});

describe("deadEnds — copy law", () => {
  const reasons: OpsFailReason[] = [
    "user_reject", "insufficient_balance", "wrong_network", "daily_limit",
    "contract_not_allowed", "simulation_failed", "not_ready", "failed",
  ];
  it.each(reasons)("%s has headline + next action", (r) => {
    expect(DEAD_END_COPY[r].headline.length).toBeGreaterThan(10);
    expect(DEAD_END_COPY[r].nextAction.length).toBeGreaterThan(10);
  });
  it("no banned marketing trio anywhere in shipped copy", () => {
    const blob = reasons
      .map((r) => DEAD_END_COPY[r].headline + " " + DEAD_END_COPY[r].nextAction)
      .join(" ")
      .toLowerCase();
    expect(blob).not.toMatch(/\b(demo|beta|trial)\b/);
  });
  it("deadEndLine composes label + both sentences", () => {
    const line = deadEndLine("daily_limit", "fund");
    expect(line.startsWith("fund: ")).toBe(true);
    expect(line).toContain(DEAD_END_COPY.daily_limit.nextAction);
  });
});

// TRUST-W3 [t_9c0a71ee]: the not-signed-in case must NEVER land on the
// transaction-failure scare. Stranger law: no money affordance lies about a
// transaction that never existed.
describe("deadEnds — not-signed-in honesty [t_9c0a71ee]", () => {
  it("EIP-1193 4100 unauthorized reads as a calm invitation, not a money failure", () => {
    const e = Object.assign(new Error("Unauthorized access to requested account"), { code: 4100 });
    const c = classifySendOpsError(e);
    expect(c.reason).toBe("not_signed_in");
    expect(c.code).toBe("provider_4100");
    expect(c.headline).toBe("Sign in to split — nothing was sent.");
    expect(c.headline).not.toMatch(/didn't go through/);
    expect(c.nextAction).toMatch(/nothing can be charged/i);
  });
  it("resource-unavailable (-32002) routes to the invitation copy too", () => {
    const e = Object.assign(new Error("request already pending"), { code: -32002 });
    expect(classifySendOpsError(e).reason).toBe("not_signed_in");
    expect(classifySendOpsError(e).code).toBe("provider_32002");
  });
  it("wagmi connector-not-initialized shape lands on the invitation, not 'failed'", () => {
    const e = Object.assign(new Error("Connector is not initialized"), {});
    expect(classifySendOpsError(e).reason).toBe("not_signed_in");
  });
  it("genuine unknown failures keep the old failed copy", () => {
    const e = Object.assign(new Error("Internal JSON-RPC error"), { code: -32603 });
    expect(classifySendOpsError(e).reason).toBe("failed");
  });
  it("every taxonomy reason carries headline + next action (record exhaustive)", () => {
    const reasons: OpsFailReason[] = [
      "user_reject", "insufficient_balance", "wrong_network", "daily_limit",
      "contract_not_allowed", "simulation_failed", "not_ready", "not_signed_in", "failed",
    ];
    for (const r of reasons) {
      expect(DEAD_END_COPY[r].headline.length).toBeGreaterThan(10);
      expect(DEAD_END_COPY[r].nextAction.trim().length).toBeGreaterThan(10);
    }
  });
});

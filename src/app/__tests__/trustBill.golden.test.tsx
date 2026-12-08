// TRUST-LANE golden (t_5ee70001, owner quiet-mirror 2026-12-01): the share-link
// destination must never misstate its own money or fake per-event block facts.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { synthesizeFeed } from "@/lib/chainBill";
import { lifecycleSteps } from "@/lib/billLifecycle";

const screen = readFileSync(resolve(process.cwd(), "src/components/BillScreen/index.tsx"), "utf8");

describe("trust: bill page receipts [t_5ee70001]", () => {
  it("synthesized feed rows are flagged, so UI says bounded-not-exact", () => {
    const ev = synthesizeFeed(BigInt(0), [
      { id: 0, total_amount: 20000, confirmed_mask: 3, expected_mask: 3, claimed_mask: 3,
        initiated_at: 100, settled_at: 200, refunded: false } as never,
    ], 37793324);
    expect(ev.every((e) => e.synthetic === true)).toBe(true);
    const steps = lifecycleSteps(ev as never, 2);
    const funded = steps.find((s) => s.key === "funded");
    const executed = steps.find((s) => s.key === "executed");
    expect(funded?.detail).toContain("<= block 37793324");
    expect(executed?.detail).toContain("<= block 37793324");
  });
  it("indexed (real-block) feed keeps bare 'block N' labels", () => {
    const steps = lifecycleSteps([
      { event: "EscrowFunded", block: 37780111 },
      { event: "SeatConfirmed", block: 37780119, seat_id: 0 },
      { event: "SeatConfirmed", block: 37780122, seat_id: 1 },
      { event: "SettlementExecuted", block: 37785999 },
    ] as never, 2);
    expect(steps.find((s) => s.key === "funded")?.detail).toBe("block 37780111");
    expect(steps.find((s) => s.key === "executed")?.detail).toBe("block 37785999");
  });
  it("drained bill headlines its settled total, not 0.00", () => {
    // PHASE 2A §3.5 law-change note: the headline token label is dynamic
    // ({sym}: USDC/WLD) and the math runs through the canonical formatter at
    // bill.decimals — the pinned spirit is UNCHANGED: a drained bill still
    // headlines its settled total, never 0.00.
    // #321: 'paid out in full' only when all seats claimed; settled-unclaimed reads 'ready to claim'.
    expect(screen).toMatch(/paid out in full/);
    expect(screen).toMatch(/ready to claim/);
    expect(screen).toMatch(/allClaimed \? "paid out in full" : "ready to claim"/);
    expect(screen).toMatch(/fixedAmount\(status\.settled_units/);
    expect(screen).toMatch(/settled_units/);
  });
  it("logged-out-money actions render slate, never the rose invitation; state-unavailable actions are HIDDEN [UX-TRUST §5]", () => {
    // [t_9c0a71ee] pin follows the W3 source shape: locked === signedOut && money.
    // UX-TRUST §5: a button the bill state does not allow no longer wears a
    // gray box with 'Not available in this bill state.' — it never renders.
    // Spirit unchanged: a control that cannot honestly be tapped never glows.
    expect(screen).toMatch(/locked \? "bg-neutral-800/);
    expect(screen).toMatch(/data-cta=\{locked \|\| degraded \? undefined : true\}/);
    expect(screen).not.toMatch(/Not available in this bill state/);
    expect(screen).toMatch(/a !== primary && !\(status && !dead && a\.available && !a\.available\(status\)\)/);
  });
});

// L1b LAW GOLDENS (Flux, 2026-12-01) — red at baseline @5db164dbb per bridge/l1b_baseline_20261201.json.
// These encode the two Product Laws (t_e2e1d799) as executable assertions against the
// L1b single-selector spec. They are INTENTIONALLY RED until the selector lands:
//   R1  One Source of Truth — DOM census must agree with stated counts, and the
//       bills list must be ordered by the declared law (blockNumber-desc), not
//       accidental hex-ascending.
//   R4  Honest Affordance — a worldscan anchor is an affordance: it must carry a
//       visible affordance signal (underline or arrow) and meet the 44px touch floor.
// Baseline evidence (Chromium post-hydration, DEV_WU authed @390x844):
//   R1_sort verdict HEX-ASCENDING (not blockNumber-desc); census 8 stated vs 5 DOM rows.
//   R4: 5 anchors, 0 underlined, 0 arrowed, tap height 17px < 44px floor.
import { describe, expect, it } from "vitest";
import baseline from "./l1b_baseline_20261201.json";

const TOUCH_FLOOR_PX = 44;

describe("L1b single-selector law goldens (RED at baseline)", () => {
  it("R1: DOM settlement rows must equal the stated census (One Source of Truth)", () => {
    expect(baseline.R3_counts.dom_settlement_rows).toBe(baseline.R3_counts.stated_settlements);
  });
  it("R1: bills DOM order must be blockNumber-desc per selector law, not hex-ascending", () => {
    const hexAsc = [...baseline.R1_sort.bills_dom_order_hex].sort();
    expect(baseline.R1_sort.bills_dom_order_hex).not.toEqual(hexAsc);
  });
  it("R4: every worldscan anchor carries a visible affordance signal", () => {
    expect(baseline.R4_affordance.underlined + baseline.R4_affordance.arrowed).toBe(
      baseline.R4_affordance.worldscan_anchors,
    );
  });
  it("R4: tap height meets the 44px touch floor", () => {
    expect(baseline.R4_affordance.tap_height_px).toBeGreaterThanOrEqual(TOUCH_FLOOR_PX);
  });
});

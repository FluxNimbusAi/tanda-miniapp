// Owner directive 12-14 (TFH Block-9 parity, Harley prod finding on ead53104):
// signed-out users entering >$25 USDC or 250 WLD on /create MUST see the
// Guest B1 ($25) comfort-cap banner + Auto-Fit + 1-tap World ID upgrade.
// Prod lacked the autofit block and the verify CTA entirely when signed out.
// This suite pins the parity chain on main:
// (a) pure logic: a zero-history guest profile is capped at $25; $85 USDC and
//     250 WLD (~$100 USD-eq at the $0.40 reference) are both over cap;
// (b) source text: the hbsComfort memo computes a GUEST profile when signed
//     out, the banner+CTA gate fires on (!signedIn || !withinCap), and the
//     Auto-Fit block carries no signedIn gate at all.
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  assessBillComfort,
  COLD_START_GUEST_CAP_USDC,
  deriveHbsProfile,
} from "@/lib/hbsBand";

const WLD_USD_REFERENCE = 0.4; // pinned against the component source below

const guest = deriveHbsProfile({
  actorClass: "guest_bistander",
  settledBills: 0,
  cleanEpochs: 0,
  distinctCounterparties: 0,
  earnedStandingUsdc: 0,
});

describe("signed-out /create comfort-cap parity (Block-9)", () => {
  it("guest zero-history profile is capped at the $25 Guest B1 cold-start cap", () => {
    expect(COLD_START_GUEST_CAP_USDC).toBe(25);
    expect(guest.effectiveCapUsdc).toBe(25);
  });

  it("$85 USDC is over the $25 guest cap (banner + Auto-Fit + CTA fire)", () => {
    const c = assessBillComfort(guest, 85);
    expect(c.withinCap).toBe(false);
    expect(c.capUsdc).toBe(25);
    expect(c.headroomUsdc).toBe(0);
  });

  it("250 WLD (~$100 USD-eq) is over the $25 guest cap", () => {
    const c = assessBillComfort(guest, 250 * WLD_USD_REFERENCE);
    expect(c.withinCap).toBe(false);
    expect(c.capUsdc).toBe(25);
  });

  it("$25 exactly stays within cap (boundary)", () => {
    expect(assessBillComfort(guest, 25).withinCap).toBe(true);
  });
});

describe("CreateBillForm source pins", () => {
  const src = readFileSync(
    path.resolve(process.cwd(), "src/components/CreateBillForm/index.tsx"),
    "utf8",
  ).replace(/\r\n/g, "\n");

  it("pins the WLD USD reference feeding liveUsdcTotal", () => {
    expect(src).toContain("const WLD_USD_REFERENCE = 0.4;");
  });

  it("computes a GUEST profile when signed out (liveStanding ignored)", () => {
    const start = src.indexOf("const hbsComfort = useMemo");
    expect(start).toBeGreaterThan(0);
    const end = src.indexOf("assessBillComfort(profile, liveUsdcTotal)", start);
    expect(end).toBeGreaterThan(start);
    const memo = src.slice(start, end);
    expect(memo).toContain("actorClass: 'guest_bistander'");
    expect(memo).toContain("signedIn");
  });

  it("over-cap banner + World ID CTA fire on (!signedIn || !withinCap)", () => {
    expect(src).toContain("(!signedIn || !hbsComfort.withinCap)");
    expect(src).toContain('data-testid="create-verify-cta"');
    expect(src).toContain("/profile#worldid-verify");
  });

  it("Auto-Fit block has no signedIn gate (parity for everyone over cap)", () => {
    expect(src).toContain("{hbsComfort && !hbsComfort.withinCap && (");
    expect(src).toContain('data-testid="create-hbs-autofit"');
  });
});

// Wave V1-D N2b (t_9d121151): Door-A/B parity V9 + OFAC part1=0 + Chain-480 plane.
// Source-level pins for: ?wallet= alias, synthetic inflation removal (V9/B1 PSTI
// alignment), OFAC multiplicative veto on part1Int, and Catch-C getCode undefined fix.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const standingSrc = readFileSync(
  join(process.cwd(), "src/app/api/hbs-standing/route.ts"),
  "utf8",
);
const engineSrc = readFileSync(
  join(process.cwd(), "src/lib/multichainTrustEngine.ts"),
  "utf8",
);
const chainBillSrc = readFileSync(join(process.cwd(), "src/lib/chainBill.ts"), "utf8");

describe("N2b Door-A/B parity", () => {
  it("accepts ?wallet= as an alias in hbs-standing", () => {
    expect(standingSrc).toContain('req.nextUrl.searchParams.get("wallet")');
  });

  it("removes synthetic settledBills*180 + counterparties*60 inflation (V9 68/100, B1 PSTI)", () => {
    expect(standingSrc).not.toContain("settledBills * 180 + distinctCounterparties * 60");
    expect(standingSrc).not.toContain("reqSettled * 180 + reqPeers.size * 60");
    expect(standingSrc).toContain("const syntheticStandingUsdc = clampBandToB1");
    expect(standingSrc).toContain("Math.max(0, Math.round(snapSettledUsdc))");
  });

  it("applies the multiplicative veto to part1Int so OFAC part1 scores 0/100", () => {
    expect(engineSrc).toContain("const part1Int = multiplicativeVeto(");
    expect(engineSrc).toContain("wtsTerm.quarantined,");
  });

  it("Catch C: only a LOADED-empty getCode means missing contract (undefined no longer 503s)", () => {
    expect(chainBillSrc).toContain("let codeLoaded = false;");
    expect(chainBillSrc).toContain('codeLoaded && (!code || code === "0x" || code === "0x0")');
  });
});
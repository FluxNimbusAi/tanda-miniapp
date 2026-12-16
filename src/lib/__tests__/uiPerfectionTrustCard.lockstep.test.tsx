// UI Perfection wave (t_9d121211) lockstep #2 — HbsTrustCard lookup-submit pins.
// Lockstep contract: 45px Zima [Inspect], data-tap-tight dropped per owner wave.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const trustCard = readFileSync(
  resolve(root, "src/components/HbsTrustCard/index.tsx"),
  "utf8",
);

describe("UI Perfection HbsTrustCard lockstep (t_9d121211)", () => {
  it("hbs-lookup-submit drops data-tap-tight and lands 45px Zima rounded-xl", () => {
    const i = trustCard.indexOf('data-testid="hbs-lookup-submit"');
    expect(i).toBeGreaterThan(-1);
    const block = trustCard.slice(i, i + 350);
    expect(block).not.toContain("data-tap-tight");
    expect(block).toContain("min-h-[45px]");
    expect(block).toContain("rounded-xl");
    expect(block).toContain("bg-[#38BDF8]");
  });
});
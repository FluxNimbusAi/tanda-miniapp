// UX-CRAFT golden (t_7exp0001, phone sight 2026-12-01): receipts surface contracts.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const explorer = readFileSync(resolve(process.cwd(), "src/components/Explorer/index.tsx"), "utf8");
const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

describe("UX-CRAFT explorer receipts [t_7exp0001]", () => {
  it("L1b: sorted FIFO windows feed + snapshot (census from same selector)", () => {
    expect(explorer).toMatch(/from "@\/lib\/feedSelector"/); // L1b: window constant lives in the module;
    expect(explorer).toMatch(/from "@\/lib\/feedSelector"/); // L1b: window fn lives in the module
    expect(explorer).toContain("feedView(feed?.settlements)");
    expect(explorer).toContain("feedView(feed?.events)");
    expect(explorer).toContain("setSeedRows(billRows(snap))"); // full arrays in state; window at render (census honesty)
    expect(explorer).toContain("setSeedSettlements(settlementRows(snap))");
  });
  it("CTA flows in layout (de-stickied, owner 12-14 U7A), never floats across rows", () => {
    expect(explorer).not.toMatch(/className="sticky bottom-0/);
    expect(explorer).toMatch(/flex flex-col gap-2 bg-\[#090B10\] py-2/);
  });
  it("every tx row is a worldscan anchor through CONFIG.chains.explorerTxBase; no raw hex print", () => {
    expect(explorer).not.toMatch(/Execute tx: \{String\(r\.tx_hash\)\}/);
    const anchors = (explorer.match(/CONFIG\.chains\.explorerTxBase/g) ?? []).length;
    expect(anchors, "feed execute-tx anchor + snapshot anchor").toBeGreaterThanOrEqual(2);
  });
  it("scrollbar craft rule exists in globals.css", () => {
    expect(css).toMatch(/scrollbar-width: thin/);
    expect(css).toMatch(/::-webkit-scrollbar-thumb/);
  });
  it("shield glyph fills its 36px box", () => {
    expect(css).toMatch(/\.shield-rim (svg|img) \{ width: 36px; height: 36px;/);
  });
});

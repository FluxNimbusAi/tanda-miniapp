// UX-CRAFT golden (t_7exp0001, phone sight 2026-12-01): receipts surface contracts.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const explorer = readFileSync(resolve(process.cwd(), "src/components/Explorer/index.tsx"), "utf8");
const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

describe("UX-CRAFT explorer receipts [t_7exp0001]", () => {
  it("rolling FIFO window caps render at last 5 rows (feed + snapshot)", () => {
    expect(explorer).toMatch(/const FIFO_MAX = 5;/);
    expect(explorer).toMatch(/const fifoWindow = <T,>\(rows: T\[\]\): T\[\] => rows\.slice\(0, FIFO_MAX\);/);
    expect(explorer).toContain("fifoWindow(feed?.settlements ?? [])");
    expect(explorer).toContain("fifoWindow(feed?.events ?? [])");
    expect(explorer).toContain("fifoWindow(billRows(snap))");
    expect(explorer).toContain("fifoWindow(settlementRows(snap))");
  });
  it("CTA anchors cleanly (sticky bottom), never floats across rows", () => {
    expect(explorer).toMatch(/className="sticky bottom-0/);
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

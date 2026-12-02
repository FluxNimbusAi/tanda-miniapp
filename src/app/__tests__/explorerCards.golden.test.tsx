// t_e5c00001 golden: receipts surface is cards+pills+FIFO+visible chain anchors,
// CTA anchored not floating, no desktop scrollbar chrome.
// (surface-anchored law: /proofs only.)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const ex = readFileSync(resolve(process.cwd(), "src/components/Explorer/index.tsx"), "utf8");
const pg = readFileSync(resolve(process.cwd(), "src/app/(protected)/proofs/page.tsx"), "utf8");
const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
describe("explorer cards [t_e5c00001]", () => {
  it("bills render as capped cards with status pills", () => {
    expect(ex).toMatch(/newestFirst\(seedRows\)\.slice\(0, 5\)/); // L1b: sort-then-slice (M1)
    expect(ex).toMatch(/data-bill-row/);
    expect(ex).toMatch(/data-status-pill/);
    expect(ex).toMatch(/var\(--color-emerald-500\)/);
  });
  it("settlements capped with visible worldscan anchors, no raw hex dump", () => {
    // M4.5 (owner 12-02): settlements GROUP under their parent bill; card face
    // leads with human context (USDC total or honest "Awaiting settlement").
    expect(ex).toMatch(/newestFirst\(seedRows\)\.slice\(0, 5\)/); // L1b window survives
    expect(ex).toMatch(/String\(s\.bill_id \?\? ""\)\.toLowerCase\(\) === row\.bill_id/);
    expect(ex).toMatch(/data-bill-amount/);
    expect(ex).toMatch(/Awaiting settlement/);
    expect(ex).toMatch(/data-settlement-row/);
    expect(ex).toMatch(/CONFIG\.chains\.explorerTxBase \+ k\.tx_hash/);
    expect(ex).toMatch(/on Worldscan/);
  });
  it("proofs carries NO CTA at all (guru-mirror ruling: Home/Profile own the bridge)", () => {
    expect(pg).not.toMatch(/OpenInWorldApp|sticky bottom-0|mb-20/);
  });
  it("no double-unit strings (fmtUSDC already appends USDC) [guru-mirror]", () => {
    expect(ex).not.toMatch(/USDC\s+USDC/);
  });
  it("explorer surface carries NO wallet CTA band (Home/Profile own it)", () => {
    expect(pg).not.toMatch(/OpenInWorldApp/);
  });
  it("desktop scrollbar chrome is dead on the scroller", () => {
    expect(css).toMatch(/scrollbar-width:\s*none/);
    expect(css).toMatch(/::-webkit-scrollbar\s*\{\s*display:\s*none/);
  });
});

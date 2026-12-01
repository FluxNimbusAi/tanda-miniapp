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
    expect(ex).toMatch(/seedRows\.slice\(-5\)/);
    expect(ex).toMatch(/data-bill-row/);
    expect(ex).toMatch(/data-status-pill/);
    expect(ex).toMatch(/var\(--color-emerald-500\)/);
  });
  it("settlements capped with visible worldscan anchors, no raw hex dump", () => {
    expect(ex).toMatch(/seedSettlements\.slice\(-5\)/);
    expect(ex).toMatch(/data-settlement-row/);
    expect(ex).toMatch(/CONFIG\.chains\.explorerTxBase \+ s\.tx_hash/);
    expect(ex).toMatch(/on Worldscan/);
  });
  it("proofs CTA is sticky-anchored, old mb-20 float hack removed", () => {
    expect(pg).toMatch(/sticky bottom-0/);
    expect(pg).not.toMatch(/mb-20/);
  });
  it("rows scroll fully clear the sticky CTA band (spacer reserved)", () => {
    expect(pg).toMatch(/h-16 shrink-0" \/>\s*<div className="sticky bottom-0/);
  });
  it("desktop scrollbar chrome is dead on the scroller", () => {
    expect(css).toMatch(/scrollbar-width:\s*none/);
    expect(css).toMatch(/::-webkit-scrollbar\s*\{\s*display:\s*none/);
  });
});

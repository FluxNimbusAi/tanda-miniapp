// t_7exp0001 golden: receipts surface is cards+pills+FIFO+visible chain anchors,
// CTA anchored not floating. Source contracts (surface-anchored law: /proofs only).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const ex = readFileSync(resolve(process.cwd(), "src/components/Explorer/index.tsx"), "utf8");
const pg = readFileSync(resolve(process.cwd(), "src/app/(protected)/proofs/page.tsx"), "utf8");
describe("explorer cards [t_7exp0001]", () => {
  it("bills render as capped cards with status pills", () => {
    expect(ex).toMatch(/seedRows\.slice\(-5\)/);
    expect(ex).toMatch(/data-bill-row/);
    expect(ex).toMatch(/data-status-pill/);
    expect(ex).toMatch(/var\(--color-emerald-500\)/);
    it("desktop scrollbar chrome is dead on the scroller", () => {
    const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toMatch(/scrollbar-width:\s*none/);
    expect(css).toMatch(/::-webkit-scrollbar\s*\{\s*display:\s*none/);
  });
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
});

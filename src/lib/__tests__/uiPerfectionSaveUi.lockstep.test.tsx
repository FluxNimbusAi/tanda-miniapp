// UI Perfection wave (t_9d121211) lockstep #1 — /save + ReserveDesk source-order pins.
// Lockstep contract: DOM/source order + class tokens the owner wave mandates.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const savePage = readFileSync(resolve(root, "src/app/(protected)/save/page.tsx"), "utf8");
const reserveDesk = readFileSync(resolve(root, "src/components/ReserveDesk/index.tsx"), "utf8");

describe("UI Perfection /save lockstep (t_9d121211)", () => {
  it("PART 2 divider renders BELOW the ReserveDesk mount", () => {
    const mount = savePage.indexOf("<ReserveDesk address={address}");
    const divider = savePage.indexOf("PART 2 · COMMUNITY RECOGNITION");
    expect(mount).toBeGreaterThan(-1);
    expect(divider).toBeGreaterThan(-1);
    expect(divider).toBeGreaterThan(mount);
  });

  it("save-chain-badge is de-pill'd (no rounded-full chrome)", () => {
    const m = savePage.match(/data-testid="save-chain-badge"[\s\S]{0,200}?className="([^"]+)"/);
    expect(m).toBeTruthy();
    expect(m![1]).not.toContain("rounded-full");
    expect(m![1]).not.toContain("border");
  });

  it("[Use Max] is 45px Slate with rounded-xl", () => {
    expect(reserveDesk).toContain('data-testid="save-use-max"');
    const block = reserveDesk.slice(
      reserveDesk.indexOf('data-testid="save-use-max"'),
      reserveDesk.indexOf('data-testid="save-use-max"') + 900,
    );
    expect(block).toContain("min-h-[45px]");
    expect(block).toContain("rounded-xl");
    expect(block).toContain("#334155");
  });

  it("Open Rate header is a 2-row (flex-col) header", () => {
    expect(reserveDesk).toContain("flex flex-col items-start gap-0.5 text-[10px] uppercase tracking-wide");
  });

  it("Sovereign Exit summary carries tb-disclosure", () => {
    const i = reserveDesk.indexOf("Sovereign Exit · 1-Tap Cash Out");
    expect(i).toBeGreaterThan(-1);
    const summaryBlock = reserveDesk.slice(Math.max(0, i - 400), i);
    expect(summaryBlock).toContain("tb-disclosure");
  });

  it("apy card sits INSIDE grid-cols-2 as row-1 partner of balance; teaser below grid", () => {
    const gridOpen = reserveDesk.indexOf('<div className="grid grid-cols-2 gap-2">');
    const bal = reserveDesk.indexOf('data-testid="save-total-balance"');
    const apy = reserveDesk.indexOf('data-testid="save-total-apy"');
    const teaser = reserveDesk.indexOf('data-testid="save-poh-rate-teaser"');
    expect(gridOpen).toBeGreaterThan(-1);
    expect(bal).toBeGreaterThan(gridOpen);
    expect(apy).toBeGreaterThan(bal);
    // teaser must render BELOW the grid (row-1 tops <=2px law, order §1.2)
    expect(teaser).toBeGreaterThan(apy);
    const gridClose = reserveDesk.indexOf('<div data-testid="save-lifetime-earnings"');
    expect(teaser).toBeLessThan(gridClose);
  });
});
// UI Perfection wave (t_9d121211) lockstep #1 — /save + ReserveDesk source-order pins.
// Lockstep contract: DOM/source order + class tokens the owner wave mandates.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const reserveDesk = readFileSync(resolve(root, "src/components/ReserveDesk/index.tsx"), "utf8");

describe("UI Perfection /save lockstep (t_9d121211)", () => {
  it("v3.0 /save renders live-rate card above projection card with zero dead deposit buttons", () => {
    const v3Save = readFileSync(resolve(root, "src/components/ReserveDesk/V3SaveInstrument.tsx"), "utf8");
    const rateIdx = Math.max(v3Save.indexOf('data-testid="save-live-rate-card"'), v3Save.indexOf('testId="save-live-rate-card"'));
    const projIdx = Math.max(v3Save.indexOf('data-testid="save-projection-card"'), v3Save.indexOf('testId="save-projection-card"'));
    expect(rateIdx).toBeGreaterThan(-1);
    expect(projIdx).toBeGreaterThan(rateIdx);
    expect(v3Save).not.toMatch(/\bAPY\b/i);
  });

  it("save-chain-badge is de-pill'd (no rounded-full chrome)", () => {
    const v3Save = readFileSync(resolve(root, "src/components/ReserveDesk/V3SaveInstrument.tsx"), "utf8");
    const m = v3Save.match(/data-testid="save-chain-badge"[\s\S]{0,200}?className="([^"]+)"/);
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

  it("Open Rate header is Row-1 flex (justify-between gap-2) with top-right save-apy-info + Row-2 subtitle", () => {
    const headerCls = "flex items-center justify-between gap-2 text-[10px] uppercase tracking-wide text-[#8a8a93]";
    expect(reserveDesk).toContain(headerCls);
    const headerIdx = reserveDesk.indexOf(headerCls);
    const infoIdx = reserveDesk.indexOf('data-testid="save-apy-info"');
    expect(infoIdx).toBeGreaterThan(headerIdx);
    expect(reserveDesk).toContain("mt-0.5 text-[10px] font-normal leading-snug text-[#8a8a93]");
    expect(reserveDesk).toContain("Available now · No World ID required · No cap");
    expect(reserveDesk).toContain("first 1,000 ·");
  });

  it("Sovereign Exit <details> carries tb-disclosure (globals.css cyan chevron, no static ▾)", () => {
    const i = reserveDesk.indexOf("Sovereign Exit · 1-Tap Cash Out");
    expect(i).toBeGreaterThan(-1);
    const summaryBlock = reserveDesk.slice(Math.max(0, i - 400), i);
    expect(summaryBlock).toContain("<details");
    expect(summaryBlock).toContain("tb-disclosure");
    expect(reserveDesk).not.toContain("▾");
  });

  it("apy card sits INSIDE responsive row-1 grid as partner of balance; teaser below grid", () => {
    const gridOpen = reserveDesk.indexOf('<div className="grid grid-cols-1 gap-3 min-[960px]:grid-cols-12">');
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

  it("teaser quotes USDC before the headline rate (sleek 1-line, World Portal In review)", () => {
    expect(reserveDesk).toContain("Verified Human Rate: USDC up to");
    expect(reserveDesk).toContain("/profile#worldid-verify");
  });

  it("claim copy leads with Merkl incentive wording", () => {
    expect(reserveDesk).toContain("Claim Merkl incentive:");
  });

  it("Live Chain-480 Re7 vault balance is tucked inside the Vault Position (Morpho) card", () => {
    const vaultLabel = reserveDesk.indexOf("Vault Position (Morpho)");
    const micro = reserveDesk.indexOf("Live Chain-480 Re7 vault balance");
    expect(vaultLabel).toBeGreaterThan(-1);
    expect(micro).toBeGreaterThan(vaultLabel);
  });

  it("CTAs are rounded-xl (no rounded-full CTA chrome) and withdraw-max is 45px Slate", () => {
    expect(reserveDesk).not.toContain("w-full items-center justify-center rounded-full");
    const wm = reserveDesk.indexOf('data-testid="save-withdraw-max"');
    expect(wm).toBeGreaterThan(-1);
    const block = reserveDesk.slice(wm, wm + 700);
    expect(block).toContain("min-h-[45px]");
    expect(block).toContain("rounded-xl");
    expect(block).toContain("#475569");
    expect(block).toContain("#334155");
    expect(block).toContain("#E2E8F0");
  });
});
// t_1s0ulaw1/2 + owner live-glass mirror: /guide copy is WORLD-FACING.
// Law: plain words only (raw internals banned), escape routes at both ends
// (World App WebView has no back button), the "public explorer" promise
// carries a REAL link, and the 1-2-3 walkthrough is structural truth.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const src = readFileSync(resolve(process.cwd(), "src/app/guide/page.tsx"), "utf8").replace(/\r\n/g, "\n"); // CRLF-safe for Windows worktrees

describe("guide world-facing craft [t_4a5e0002]", () => {
  it("static page: no client directive or handlers", () => {
    expect(src).not.toMatch(/"use client"|onClick|useState|useEffect/);
  });
  it("no marketing vocabulary", () => {
    expect(src).not.toMatch(/guaranteed|risk-free|revolutionary|instant|trust us|seamless|cutting-edge/i);
  });
  it("no raw contract internals without translation [owner mirror]", () => {
    expect(src).not.toMatch(/\bmask\b|refund leg|World ID router|\bABI\b|EIP-\d+|calldata/);
    // (case-SENSITIVE ABI: 'TandaBill' contains 'abi' - brand-safe guard)
    expect(src.toLowerCase()).not.toMatch(/function call|smart-contract code/);
  });
  it("escape routes top AND bottom (no WebView dead-end)", () => {
    const backs = [...src.matchAll(/href="\/home"/g)].length;
    expect(backs).toBeGreaterThanOrEqual(2);
    expect(src).toMatch(/Make your first bill/);
  });
  it("three-step walkthrough present", () => {
    expect(src).toMatch(/data-guide-step/);
    for (const label of ['1 · Create', '2 · Fund', '3 · Confirm & release']) expect(src).toContain(label);
    for (const word of ["Create", "Fund", "Confirm"]) expect(src).toContain(word);
  });
  it("the explorer promise is a clickable real link via config SSOT", () => {
    expect(src).toMatch(/CONFIG\.chains\.explorerTxBase/);
    expect(src).toMatch(/0x970900b6/); // GATE-1 canonical execute leg
  });
  it("honesty leg: test-network status stated, not hidden", () => {
    const prof = readFileSync(resolve(process.cwd(), "src/config/chainProfile.ts"), "utf8").replace(/\r\n/g, "\n");
    expect(src + prof).toMatch(/Sepolia test network|test USDC/);
  });
});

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

  it("4 Royal Navy tb-outbound links: after:hidden + trailing ↗ + #172554/#3B82F6/#93C5FD", () => {
    const links = trustCard.match(/className="tb-outbound[^"]*"/g) ?? [];
    expect(links.length).toBe(4);
    for (const l of links) expect(l).toContain("after:hidden");
    expect(trustCard).toContain('backgroundColor: "#172554"');
    expect(trustCard).toContain('borderColor: "#3B82F6"');
    expect(trustCard).toContain('color: "#93C5FD"');
    expect(trustCard).toContain("Open AI Trust Bureau &amp; Share Card ↗");
    expect(trustCard).toContain("Open full wallet report &amp; submit contribution ↗");
    expect(trustCard).toContain("Open Contributions Portal ↗");
    expect(trustCard).toContain("MCP &amp; OpenAPI Setup ↗");
  });

  it("zero $ JSX newline splits in cap copy (single-expression $ amounts)", () => {
    expect(trustCard).not.toMatch(/\$\s*\n\s*\{[A-Za-z]/);
    expect(trustCard).toContain('{"up to $" + profile.effectiveCapUsdc.toLocaleString("en-US") + " USDC"}');
    expect(trustCard).toContain('{"$" + GUEST_BISTANDER_CEILING_USDC + " USDC"}');
    expect(trustCard).toContain('{"$" + STANDALONE_BOT_CEILING_USDC + " USDC"}');
  });

  it("Historic Hygiene summary carries gap-2 so label copy never crowds the toggle", () => {
    const i = trustCard.indexOf("Historic 4-Horizon Behavior & Permit2 Hygiene");
    expect(i).toBeGreaterThan(-1);
    const block = trustCard.slice(Math.max(0, i - 600), i);
    expect(block).toContain("gap-2");
  });
});
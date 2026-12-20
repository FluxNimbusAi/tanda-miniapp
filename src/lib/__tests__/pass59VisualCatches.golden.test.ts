import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// TBv3.2_Pass3.12d: lock the five Pass #59 visual catches at source level.
const root = path.resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Pass #59 visual catches", () => {
  it("Lifecycle done dots use TandaBill #EC4899", () => {
    const src = read("src/components/SettlementTimeline/index.tsx");
    expect(src).toContain('s.done ? "bg-[#EC4899]" : "bg-[#232834]"');
    expect(src).not.toContain('s.done ? "bg-[#56CCF2]"');
  });

  it("Split again is a solid #EC4899 primary CTA with 44px tap floor", () => {
    const src = read("src/components/BillScreen/index.tsx");
    expect(src).toMatch(/data-testid="split-again"[\s\S]*?bg-\[#EC4899\][^"]*text-\[#070A10\]/);
    expect(src).toMatch(/data-testid="split-again"[\s\S]*?min-h-\[44px\]/);
  });

  it("auth capsule is borderless and sized to content so Wallet never clips", () => {
    const dock = read("src/components/UnifiedAuthDock/index.tsx");
    expect(dock).toMatch(/tb-auth-capsule[^"]*min-w-fit[^"]*overflow-visible[^"]*border-0/);
    const css = read("src/app/globals.css");
    const block = css.split('[data-auth-dock][data-auth-capsule="true"] {')[1].split("}")[0];
    expect(block).toContain("border: 0;");
    expect(block).toContain("overflow: visible;");
    expect(block).toContain("min-width: fit-content;");
    expect(block).not.toContain("overflow: hidden");
  });

  it("signed out /profile World ID Link row is session bound", () => {
    const src = read("src/app/(protected)/profile/page.tsx");
    expect(src).toContain("const worldIdVerified = walletAuthed && Boolean(");
    expect(src).toContain("const pohVerified = walletAuthed && ");
    expect(src).toContain('"Sign in to link"');
  });

  it("Pass 60: Card 1 never shrinks and Wallet keeps a 14px right inset", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/\[data-testid="home-instruments-card"\]\{flex-shrink:0;min-height:max-content\}/);
    expect(css).toMatch(/button\[data-testid="auth-dock-web"\]\{padding-left:8px !important;padding-right:14px !important\}/);
  });
});

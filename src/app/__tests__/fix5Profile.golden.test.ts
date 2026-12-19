// FIX-5 (t_f5c0d5e9) goldens: /profile TopBar contract FLIP + void root fix.
// Old contract: "no TopBar on /profile, no header mark expected". Ratified flip
// (owner 52402 + Flux correction): /profile MUST carry dark TopBar + 24px shield,
// and must NOT be a stretching grid (the 230px h1 void was grid align-content).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(resolve(process.cwd(), "src/app/(protected)/profile/page.tsx"), "utf8");

describe("FIX-5 /profile contract flip [t_f5c0d5e9]", () => {
  it("renders an AppTabShell/V3TopBar with the brand mark", () => {
    expect(src).toMatch(/V3TopBar|AppTabShell/);
    const prim = readFileSync(resolve(process.cwd(), "src/components/v3/V3Primitives.tsx"), "utf8");
    expect(prim).toContain("data-testid=\"navbar-brand-mark\"");
  });
  it("void root cause gone: no stretchy grid on Page.Main", () => {
    expect(src).toContain("flex flex-col");
    expect(src).not.toMatch(/Page.Main[^\n]*className="grid/);
  });
});

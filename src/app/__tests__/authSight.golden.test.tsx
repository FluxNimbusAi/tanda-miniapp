// BATON-D golden (t_1a600001): authenticated surfaces tell one identity story.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const rd = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
describe("authenticated sight [t_1a600001]", () => {
  it("TopBar carries no handle; the one-line greeting is all identity Home shows, profile card stays the single surface", () => {
    const home = rd("src/app/page.tsx");
    const v3Home = rd("src/components/Home/V3HomeView.tsx");
    expect(home).not.toMatch(/session\.user\.username/);
    expect(v3Home).toMatch(/data-testid=.*home-greeting/);
    expect(home).toMatch(/<V3HomeView/);
  });
  it("[UX-TRUST §1.1] the wallet capsule mounts on NO shipped surface", () => {
    for (const f of ["src/app/page.tsx", "src/components/BillsDashboard/index.tsx"]) {
      expect(rd(f)).not.toMatch(/<WalletConnect/);
    }
    // The retired panel keeps its golden (no-sign posture) but ships unused.
    const wc = rd("src/components/WalletConnect/index.tsx");
    expect(wc).toMatch(/effectivePhase/);
  });
  it("sign-out never wraps", () => {
    expect(rd("src/components/HeaderAccountPill/index.tsx")).toMatch(/whitespace-nowrap[^>]*>\s*Sign Out/);
  });
  it("Permissions section does not exist when empty", () => {
    expect(rd("src/components/ViewPermissions/index.tsx")).toMatch(/Object\.keys\(permissions\)\.length\) return null/);
  });
});

// BATON-D golden (t_1a600001): authenticated surfaces tell one identity story.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const rd = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
describe("authenticated sight [t_1a600001]", () => {
  it("TopBar carries no handle; profile card is the single identity surface", () => {
    const home = rd("src/app/(protected)/home/page.tsx");
    expect(home).not.toMatch(/session\.user\.username/);
    expect(home).toMatch(/connected=\{!!session\?\.user\}/);
  });
  it("WalletConnect gates the idle Connect card on session state", () => {
    const wc = rd("src/components/WalletConnect/index.tsx");
    expect(wc).toMatch(/effectivePhase/);
    expect(wc).toMatch(/connected\?: boolean/);
  });
  it("sign-out never wraps", () => {
    expect(rd("src/components/UserInfo/index.tsx")).toMatch(/whitespace-nowrap[^>]*>\s*Sign out/);
  });
  it("Permissions section does not exist when empty", () => {
    expect(rd("src/components/ViewPermissions/index.tsx")).toMatch(/Object\.keys\(permissions\)\.length\) return null/);
  });
});

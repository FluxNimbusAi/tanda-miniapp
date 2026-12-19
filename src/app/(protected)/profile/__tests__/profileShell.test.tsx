import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// N-1 profile shell (t_9d121052 decree): source-mirror contract test —
// shield section, standing-statement anchor, dossier hydration + JSON export.
const PAGE = join(__dirname, "..", "page.tsx");
const DRAWER = join(
  __dirname,
  "..",
  "..",
  "..",
  "..",
  "components",
  "UserInfo",
  "PersonalDossierDrawer.tsx",
);
const USERINFO = join(
  __dirname,
  "..",
  "..",
  "..",
  "..",
  "components",
  "UserInfo",
  "index.tsx",
);

describe("N-1 profile shell (Rubric v3.0 Trophy Case)", () => {
  const src = readFileSync(PAGE, "utf8");
  it("renders unified AppTabShell/V3TopBar with Profile title and non-circular brand mark", () => {
    expect(src).toMatch(/<(?:V3TopBar|AppTabShell)/);
    expect(src).toContain('title="Profile"');
    expect(src).not.toContain('data-testid="profile-shield"');
  });
  it("mounts Passport card above Split Ledger card and 8-Axis/6-Chain bottom sheet", () => {
    const passIdx = Math.max(src.indexOf('data-testid="profile-passport-card"'), src.indexOf('testId="profile-passport-card"'));
    const ledgIdx = Math.max(src.indexOf('data-testid="profile-split-ledger"'), src.indexOf('testId="profile-split-ledger"'));
    expect(passIdx).toBeGreaterThan(-1);
    expect(ledgIdx).toBeGreaterThan(-1);
    expect(passIdx).toBeLessThan(ledgIdx);
    expect(src).toContain('testId="profile-signals-sheet"');
  });
  it("preserves dossier hydration + JSON export components and UserInfo shield", () => {
    const drawer = readFileSync(DRAWER, "utf8");
    expect(drawer).toContain("handleDownloadJson");
    expect(drawer).toContain("buildPassportDossier");
    expect(drawer).toContain("/api/bills-for?live=1");
    const ui = readFileSync(USERINFO, "utf8");
    expect(ui).toContain('data-testid="profile-brand-shield"');
    expect(ui).not.toContain('data-testid="sign-out"');
  });
});
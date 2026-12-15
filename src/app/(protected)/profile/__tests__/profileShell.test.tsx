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

describe("N-1 profile shell (t_9d121052)", () => {
  const src = readFileSync(PAGE, "utf8");
  it("renders the grayscale brand shield and Profile TopBar", () => {
    expect(src).toContain('data-testid="profile-shield-grayscale"');
    expect(src).toContain('title="Profile"');
    expect(src).not.toContain('data-testid="profile-shield"');
  });
  it("keeps the standing-statement anchor above the dossier drawer", () => {
    expect(src).toContain('id="standing-statement"');
    expect(src.indexOf('id="standing-statement"')).toBeLessThan(
      src.indexOf("<PersonalDossierDrawer"),
    );
  });
  it("ships dossier hydration + JSON export via the drawer", () => {
    expect(src).toContain("<PersonalDossierDrawer");
    const drawer = readFileSync(DRAWER, "utf8");
    expect(drawer).toContain("handleDownloadJson");
    expect(drawer).toContain("buildPassportDossier");
    expect(drawer).toContain("/api/bills-for?live=1");
    const ui = readFileSync(USERINFO, "utf8");
    expect(ui).toContain('data-testid="profile-brand-shield"');
    expect(ui).not.toContain('data-testid="sign-out"');
  });
});
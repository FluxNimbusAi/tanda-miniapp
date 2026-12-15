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

describe("N-1 profile shell (t_9d121052)", () => {
  const src = readFileSync(PAGE, "utf8");
  it("renders the shield section with the verified badge", () => {
    expect(src).toContain('data-testid="profile-shield"');
    expect(src).toContain("<AddressVerifiedBadge wallet={myWallet} />");
  });
  it("keeps the standing-statement anchor", () => {
    expect(src).toContain('id="standing-statement"');
  });
  it("ships dossier hydration + JSON export via the drawer", () => {
    expect(src).toContain("<PersonalDossierDrawer");
    const drawer = readFileSync(DRAWER, "utf8");
    expect(drawer).toContain("handleDownloadJson");
    expect(drawer).toContain("buildPassportDossier");
  });
});
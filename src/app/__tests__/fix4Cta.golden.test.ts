// FIX-4 (t_f4c0d4e8, audit-2 leg 2) golden: every protected tab route must
// expose a hydrated "Open in World App" affordance OUTSIDE World App.
//
// Audit-2 rendered-DOM scan found zero worldapp:// / world.org/mini-app
// anchors on the 6-tab shell. Disposition after live re-scan of prod
// @3106f17 (2026-12-01): /home + /bills already carry the C-13 mounts
// (wallet-open-in-wa / bills-empty-wa) — pinned by their own goldens.
// GURU-MIRROR 2026-12-01 (owner phone ruling): the /proofs mount is RETIRED —
// receipts are clickable links and Home/Profile own the World App bridge; the
// floating band over the feed was the collision class. Absence is now pinned
// below. The historical gap text: "install the World
// App" copy with no link. This file pins those two mounts at the source.
//
// Why a source-pinning golden: the component behavior (mount gate, universal
// href, 44px box) is already pinned by
//   - OpenInWorldApp/__tests__/openInWorldApp.golden.test.tsx (C-13/C-17)
//   - lib/__tests__/worldAppLaunch.test.ts (link forms)
// Page-level mounts are plain JSX in server/client page modules — rendering
// the routes in jsdom would need auth/session/MiniKitProvider mocks for zero
// new coverage. The regression class here is MOUNT REMOVAL, and a string
// gate catches it exactly (geistFont.golden.test.tsx precedent).
//
// Adjudication (Nimbus, 2026-12-01): attempt-2's WIP mounted a layout-level
// WorldAppCta <div> as a flex sibling of the page's own h-dvh <Page> column —
// unreachable-below-the-fold (the scroll container is Page.Main, not body),
// which is precisely the C-17 "declared, never computed" false-green class.
// Rejected: per-route mounts inside Page.Main instead.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const read = (p: string) => readFileSync(path.join(SRC, p), "utf8");

// OG-POLISH (owner phone ruling 2026-12-04): the /profile outlined FIX-4
// fallback mount is RETIRED — it painted a redundant second "Open in World
// App" button under UserInfo's pink CTA. Profile now falls under the absence
// law below (its launch affordances: UserInfo primary CTA signed-in,
// AuthButton plain mode signed-out). The mount-pin machinery above stays for
// any future route that needs a page-level fallback.
const PAGES: Array<{ file: string; path: string }> = [];

if (PAGES.length > 0) {
  describe("FIX-4 'Open in World App' fallback mounts [t_f4c0d4e8]", () => {
    for (const { file, path: routePath } of PAGES) {
      describe(file, () => {
        const src = read(file);

        it("imports the shared OpenInWorldApp component (no re-cooked literals)", () => {
          expect(src).toMatch(
            /import\s*\{\s*OpenInWorldApp\s*\}\s*from\s*["']@\/components\/OpenInWorldApp["'];/,
          );
        });

        it(`mounts <OpenInWorldApp path="${routePath}" testId="worldapp-cta"> inside Page.Main`, () => {
          const mount = src.match(
            /<OpenInWorldApp\b[^>]*path=["'](\/[a-z]+)["'][^>]*testId=[""](worldapp-cta)[""]/,
          );
          expect(mount, `${file} must mount OpenInWorldApp with path + worldapp-cta testId`).not.toBeNull();
          expect(mount![1]).toBe(routePath);
          // The mount must live AFTER the Page.Main opening tag (inside the
          // scroll container) — never as a sibling of <Page> (see header).
          const mainAt = src.indexOf("<Page.Main");
          const mountAt = src.indexOf("<OpenInWorldApp");
          expect(mainAt).toBeGreaterThan(-1);
          expect(mountAt).toBeGreaterThan(mainAt);
        });

        it("does NOT ship a bare worldapp:// href literal (universal-link law, C-13)", () => {
          // Comments may quote the scheme (prose); no code attribute may.
          const code = src
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .replace(/(^|\n)\s*\/\/.*$/g, "");
          expect(code).not.toMatch(/href=["']worldapp:\/\//);
        });
      });
    }
  });
}

// Absence law (supersedes the /proofs mount pin retired above): the receipts
// surface carries NO wallet CTA — Home/Profile own the bridge, receipts are
// links; band deleted in t_e5c00001 (guru-mirror v2, #204, owner phone ruling).
describe("/proofs CTA absence law [t_e5c00001]", () => {
  it("no OpenInWorldApp mount survives on the receipts route (absence is the fix)", () => {
    const src = read("app/(protected)/proofs/page.tsx");
    expect(src).not.toMatch(/OpenInWorldApp|worldapp-cta/);
  });
});

// U6-A (owner directive 2026-12-14, gm_20261214_flux_0256 item 3) SUPERSEDES
// the OG-POLISH 2026-12-04 absence ruling for /profile: the owner now ORDERS
// a primary "Open TandaBill in World App →" deep link on Profile (mobile,
// with install fallback). The absence law is inverted into a mount law —
// the SSOT component with the config-resolved app_id (never a re-rolled
// literal), mounted inside Page.Main, universal href only (C-13).
describe("/profile World App mount law [U6-A gm_20261214_flux_0256 item 3]", () => {
  const src = read("app/(protected)/profile/page.tsx");
  it("imports the shared OpenInWorldApp component (SSOT, no re-cooked literals)", () => {
    expect(src).toMatch(
      /import\s*\{\s*OpenInWorldApp\s*\}\s*from\s*["']@\/components\/OpenInWorldApp["'];/,
    );
  });
  it('mounts <OpenInWorldApp path="/profile" testId="profile-open-in-wa"> inside Page.Main', () => {
    const mount = src.match(
      /<OpenInWorldApp\b[^>]*path=["']\/profile["'][^>]*testId=["']profile-open-in-wa["']/,
    );
    expect(mount, "profile must mount OpenInWorldApp with path=/profile + profile-open-in-wa").not.toBeNull();
    const mainAt = Math.max(src.indexOf("<Page.Main"), src.indexOf("<AppTabShell"));
    const mountAt = src.indexOf("<OpenInWorldApp");
    expect(mainAt).toBeGreaterThan(-1);
    expect(mountAt).toBeGreaterThan(mainAt);
  });
  it("does NOT ship a bare worldapp:// href literal (universal-link law, C-13)", () => {
    const code = src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\n)\s*\/\/.*$/g, "");
    expect(code).not.toMatch(/href=["']worldapp:\/\//);
  });
});

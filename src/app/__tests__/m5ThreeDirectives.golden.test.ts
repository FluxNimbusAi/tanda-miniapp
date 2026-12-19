// M5 THREE DIRECTIVES (owner phone-walk directive 2026-12-02) — static laws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
const src = (rel: string) =>
  readFileSync(path.resolve(process.cwd(), "src", rel), "utf8").replace(/\r\n/g, "\n");

test("M5-1 five tabs, 1-to-1 routes, 2x-tap alias dead (U5-P0 re-pin: Home|Save|New|Learn|Profile)", () => {
  const nav = src("components/Navigation/index.tsx");
  assert.match(nav, /home: "\/"/);
  assert.match(nav, /save: "\/save",/);
  assert.match(nav, /new: "\/create",/);
  assert.match(nav, /learn: "\/learn",/);
  assert.match(nav, /profile: "\/profile",/);
  assert.ok(!/home: "\/bills"/.test(nav), "the Home->Bills alias IS the 2x-tap bug");
  assert.ok(!/bills: "\/bills"/.test(nav), "U5-P0: /bills folded into New's My Splits view");
  const items = (nav.match(/<TabItem /g) ?? []).length;
  assert.equal(items, 5, "exactly five TabItems");
  assert.match(nav, /label="Learn"/);
  assert.match(nav, /label="Save"/);
});

test("M5-2 shield logo: circular crop dead at every mount; regen pipeline = real art only", () => {
  const prim = src("components/v3/V3Primitives.tsx");
  const pi = prim.indexOf("navbar-brand-mark");
  assert.ok(pi > -1, "V3Primitives V3TopBar mounts navbar-brand-mark");
  const pseg = prim.slice(Math.max(0, pi - 260), pi + 40);
  assert.ok(!pseg.includes("rounded-full"), "V3TopBar: circular mask must be gone from the brand mount");
  const pages = ["","(protected)/create","(protected)/bills/[id]",
    "(protected)/profile","(protected)/save", "bill/[address]"];
  for (const pg of pages) {
    const t = src(`app/${pg}/page.tsx`);
    if (t.includes("<V3TopBar") || t.includes("<AppTabShell")) {
      continue;
    }
    const i = t.indexOf("navbar-brand-mark");
    assert.ok(i > -1, pg || "(root)");
    const seg = t.slice(Math.max(0, i - 260), i + 40);
    assert.ok(!seg.includes("rounded-full"), pg + ": circular mask must be gone from the brand mount");
  }
  const py = readFileSync(path.resolve(process.cwd(), "scripts/brand_regen.py"), "utf8");
  assert.match(py, /getchannel\("A"\)\.getbbox\(\)/); // transparent tight crop
  assert.match(py, /shield_official\.(jpg|png)/);            // official source only
  assert.ok(!py.includes("polygon") && !py.includes("ellipse") && !py.includes("rectangle"), "no hand-coded PIL glyph shapes (edge-floodfill keying of the REAL art is processing, not authoring)");
});
test("M5-3 tagline/credit law: FooterTagline copy pins, credit OFF fixed nav, CreditLine in Profile (U4.5c A2)", () => {
  const ft = src("components/FooterTagline/index.tsx");
  assert.match(ft, /href="https:\/\/fluxnimbusai\.com"/);
  assert.match(ft, /rgba\(0, 174, 239, 0\.86\)/);
  assert.match(ft, /brought to life by/);
  assert.ok(!ft.includes("<footer"), "DEF-4: <footer> element banned");
  const layout = src("app/(protected)/layout.tsx");
  assert.ok(layout.includes("<BottomStrip />"), "layout mounts the shared strip (M5 fold)");
  const strip = src("components/BottomStrip/index.tsx");
  // U4.5c A2 (owner 12-13): the credit moved OFF the fixed nav — Profile is the
  // credit home (CreditLine); the strip carries the 5-tab cluster only.
  assert.ok(!strip.includes("FooterTagline"), "fixed bottom nav carries no credit line (U4.5c A2)");
  const profilePage = src("app/(protected)/profile/page.tsx");
  assert.ok(profilePage.includes("<CreditLine />"), "CreditLine mounted in Profile (U4.5c A2 credit home)");
  const bill = src("app/bill/[address]/page.tsx");
  assert.match(bill, /<FooterTagline \/>/);
  const home = src("app/page.tsx");
  assert.ok(home.includes("<BottomStrip />") || (home.includes("<AppTabShell") && home.includes("withBottomNav")), "root / carries the shell directly (UX-TRUST fold: ModeGate is dead)");
  assert.ok(!home.includes("FooterTagline"), "root never stacks a second credit line (WA/browser hygiene, §1.4)");
});

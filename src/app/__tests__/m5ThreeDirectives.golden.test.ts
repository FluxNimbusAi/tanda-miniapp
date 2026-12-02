// M5 THREE DIRECTIVES (owner phone-walk directive 2026-12-02) — static laws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
const src = (rel: string) =>
  readFileSync(path.resolve(process.cwd(), "src", rel), "utf8").replace(/\r\n/g, "\n");

test("M5-1 five tabs, 1-to-1 routes, 2x-tap alias dead", () => {
  const nav = src("components/Navigation/index.tsx");
  assert.match(nav, /home: "\/",/);
  assert.match(nav, /bills: "\/bills",/);
  assert.match(nav, /new: "\/create",/);
  assert.match(nav, /explorer: "\/proofs",/);
  assert.match(nav, /profile: "\/profile",/);
  assert.ok(!/home: "\/bills"/.test(nav), "the Home->Bills alias IS the 2x-tap bug");
  const items = (nav.match(/<TabItem /g) ?? []).length;
  assert.equal(items, 5, "exactly five TabItems");
  assert.match(nav, /label="Bills"/);
  assert.match(nav, /label="Explorer"/);
});

test("M5-2 shield logo: circular crop dead at every mount; regen pipeline = real art only", () => {
  const pages = ["(protected)/home","(protected)/create","(protected)/bills","(protected)/bills/[id]",
    "(protected)/profile","(protected)/proofs","bill/[address]"];
  for (const pg of pages) {
    const t = src(`app/${pg}/page.tsx`);
    const i = t.indexOf("navbar-brand-mark");
    assert.ok(i > -1, pg);
    const seg = t.slice(Math.max(0, i - 260), i + 40);
    assert.ok(!seg.includes("rounded-full"), pg + ": circular mask must be gone from the brand mount");
  }
  const py = readFileSync(path.resolve(process.cwd(), "scripts/brand_regen.py"), "utf8");
  assert.match(py, /getchannel\("A"\)\.getbbox\(\)/); // transparent tight crop
  assert.match(py, /shield_official\.png/);            // official source only
  assert.ok(!py.includes("ImageDraw") && !py.includes("polygon"), "no hand-coded PIL glyph shapes");
});
test("M5-3 tagline on every nav-bearing page, faint zumba blue, correct href", () => {
  const ft = src("components/FooterTagline/index.tsx");
  assert.match(ft, /href="https:\/\/fluxnimbusai\.com"/);
  assert.match(ft, /rgba\(0, 174, 239, 0\.48\)/);
  assert.match(ft, /brought to life by/);
  assert.ok(!ft.includes("<footer"), "DEF-4: <footer> element banned");
  const layout = src("app/(protected)/layout.tsx");
  assert.match(layout, /<FooterTagline \/>\s*\n\s*<Navigation \/>/);
  const bill = src("app/bill/[address]/page.tsx");
  assert.match(bill, /<FooterTagline \/>/);
});

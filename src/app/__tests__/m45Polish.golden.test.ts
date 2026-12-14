// M4.5 POLISH SWEEP LAWS (owner directive 2026-12-02, thread 52402).
// Static-source goldens: one visible name on the explorer surface, tappable
// social pills, an interactive connect pill, and the centered mobile shell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
const src = (rel: string) =>
  readFileSync(path.resolve(process.cwd(), "src", rel), "utf8").replace(/\r\n/g, "\n");

// Wave U2 (owner dispatch 2026-12-13): the Explorer TAB is retired (5-tab bar
// is Home | Bills | New | Save | Profile). The ledger surface keeps ONE visible
// name — PROOFS — matching its /proofs route; /explorer is now a redirect
// alias, not a surface.
test("M45-1 naming: Save tab + PROOFS surface name; route stays /proofs (deep-link law)", () => {
  const nav = src("components/Navigation/index.tsx");
  assert.match(nav, /label="Save"/);
  // U6-A (owner 2026-12-14, gm_20261214_flux_0256 item 2): the PROOFS surface
  // consolidated into /create#live-proofs. The deep-link law holds — the route
  // STAYS /proofs as a config-level permanent 308 + a route-level
  // permanentRedirect backstop for client-side nav; the surface name now lives
  // on the #live-proofs anchor. (Same fold treatment as U5-P0's /bills.)
  const cfg = readFileSync(path.resolve(process.cwd(), "next.config.ts"), "utf8");
  assert.match(cfg, /source: '\/proofs', destination: '\/create#live-proofs', permanent: true/);
  const page = src("app/(protected)/proofs/page.tsx");
  assert.match(page, /permanentRedirect\("\/create#live-proofs"\)/);
  assert.ok(!page.includes('title="Receipts"'), "the third name is dead");
  assert.ok(!page.includes('title="Explorer"'), "the retired tab name is dead on the surface");
  const create = src("app/(protected)/create/page.tsx");
  assert.match(create, /id="live-proofs"/, "the surface-name anchor lives on /create");
});

test("M45-2 [A2 allowlist] profile socials are pills with glyphs, 44px, sky family; Telegram anchor dead", () => {
  const cc = src("components/CommunityCard/index.tsx");
  for (const id of ["community-x", "community-email"]) {
    const seg = cc.slice(cc.indexOf(id), cc.indexOf(id) + 400);
    assert.match(seg, /rounded-full border border-sky-500\/40/, id + " must be a pill");
    assert.match(seg, /min-h-\[44px\]/, id + " must be touch-grade");
  }
  assert.match(cc, /aria-hidden>𝕏/);
  assert.match(cc, /aria-hidden>✉/);
  assert.ok(!cc.includes("community-telegram"), "A2 (owner 12-13): t.me anchor removed");
  assert.ok(!cc.includes("✈"), "A2: Telegram glyph dead");
});

test("M45-3 [UX-TRUST fold] the home connect affordance is the hero CTA itself (real tap target, sign-in at intent)", () => {
  const hero = src("components/Home/Hero.tsx");
  assert.match(hero, /data-testid="empty-cta-create"/);
  assert.match(hero, /min-h-\[44px\]/, "touch grade");
  assert.match(hero, /signInAtIntent\("\/create"\)/, "signed-out tap prompts clean sign-in at intent");
  const home = src("app/page.tsx");
  assert.ok(!home.includes("home-connect-pill"), "the pill + capsule stack is dead (§1.1)");
});

test("M45-4 mobile shell: page column centered max-w-md; nav shares the column", () => {
  const page = src("components/PageLayout/index.tsx");
  const layout = src("app/(protected)/layout.tsx");
  assert.match(page, /w-full max-w-md mx-auto/);
  assert.match(src("components/BottomStrip/index.tsx"), /fixed bottom-0 inset-x-0[\s\S]{0,300}mx-auto w-full max-w-md/); // M5 fold: strip extracted
  assert.ok(layout.includes("BottomStrip"), "layout must mount the shared strip");
});
test("M45-5 hero copy: no duplicated word, desktop scrollbar hidden in shell", () => {
  const ex = src("components/Explorer/index.tsx");
  assert.ok(!/— the\n\s+the real/.test(ex), "the-the stutter is dead");
  const page = src("components/PageLayout/index.tsx");
  assert.match(page, /\[scrollbar-width:none\]/); // belt: utility still declared
  const gcss = src("app/globals.css");
  assert.match(gcss, /main::-webkit-scrollbar \{/);
  assert.match(gcss, /main \{\n  scrollbar-width: none;/);
});
test("M45-6 Call 3/5 vision catches folded: testnet truth, census scope, shell island gone, quiet WA CTA", () => {
  const ex = src("components/Explorer/index.tsx");
  assert.match(ex, /Verified \{CHAIN\.displayName\} receipts/); // UX-TRUST §5 re-pin: same profile-driven truth, human words
  assert.match(src("config/chainProfile.ts"), /Sepolia/, "the truth string itself lives in the gate-allowlisted profile");
  assert.match(ex, /The real ledger on \{CHAIN\.displayName\}/); // profile-driven (UX-TRUST §5 de-jargon)
  assert.match(ex, /showing \{recentBills\.length\} of \{billsTotal \?\? recentBills\.length\} bills/); // header counts == rendered window (no 'indexed' jargon)
  assert.ok(!ex.includes("min-h-dvh w-full max-w-2xl"), "explorer must live INSIDE the max-w-md shell");
  const prof = src("app/(protected)/profile/page.tsx");
  // U6-A (owner 2026-12-14, gm_20261214_flux_0256 item 3): the 12-04
  // OG-POLISH retirement ruling is SUPERSEDED — /profile mounts the
  // owner-ordered World App deep link (mobile; self-hides inside WA) +
  // BrowserWalletSignIn (desktop EIP-6963). Inverted to a mount law, same
  // wave as fix4Cta + baton6Glass. The bare retired `worldapp-cta` literal
  // stays forbidden.
  assert.match(prof, /<OpenInWorldApp[\s\S]{0,300}?testId="profile-open-in-wa"/, "owner-ordered WA deep link mounted on /profile");
  assert.ok(!prof.includes("worldapp-cta"), "the bare retired literal stays forbidden");
});

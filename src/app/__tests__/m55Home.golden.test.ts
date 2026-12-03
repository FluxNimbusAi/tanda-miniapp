// M5.5 HOME WORLD-CLASS LAWS (owner directive 2026-12-02, phone walk).
// Source-level falsifiable pins — run under node:test (test:goldens).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const src = (rel: string) =>
  readFileSync(path.resolve(process.cwd(), "src", rel), "utf8").replace(/\r\n/g, "\n");

test("M55-1 brochure prose dead: one plain-English escrow sentence, jargon banned", () => {
  const copy = src("lib/emptyState.ts");
  assert.ok(!copy.includes("Round-trip in two steps"), "jargon step-count copy banned");
  assert.ok(!copy.includes("until the group executes"), "protocol-speak banned");
  assert.match(copy, /body: "Everyone pays their share up front, and the money moves only when everyone confirms\."/);
  assert.match(copy, /subnote: ""/, "subnote emptied — single sentence regime");
});

test("M55-2 balanced 2-column row under the primary CTA, both tiles 44px", () => {
  const es = src("components/EmptyState/index.tsx");
  assert.match(es, /grid grid-cols-2 gap-3[\s\S]{0,600}empty-cta-pair/);
  assert.ok(!/flex flex-col items-start gap-3[\s\S]{0,80}empty-cta-pair/.test(es), "left-stacked pair dead");
  const tiles = es.slice(es.indexOf("empty-cta-pair"));
  assert.equal((tiles.match(/min-h-\[44px\]/g) || []).length, 2);
  assert.ok(!es.includes("{C.subnote}"), "subnote no longer rendered");
});

test("M55-3 Home state-aware: status bar for open bills, live proof bar otherwise, zero fixtures", () => {
  const hl = src("components/HomeLive/index.tsx") + src("components/HomeLive/client.tsx") + src("components/HomeLive/proofBar.tsx");
  assert.ok(hl.includes("home-status") && hl.includes("home-escrow-total") && hl.includes("home-needs-confirm"));
  assert.ok(hl.includes("home-new-split") && hl.includes("home-bill-card"));
  assert.ok(hl.includes("home-proof-bar"), "zero-state live proof bar present");
  assert.ok(hl.includes("loadSnapshot") && (hl.includes("billsForPayee") || hl.includes("/api/bills-for")), "reads the live per-user route (authed) + snapshot lane (logged-out)");
  assert.ok(!/["`]?\s*0\.02\s*(USDC)?["`]?\s*["`]/.test(hl.replace(/Latest settled · \$\{usdc\(amt\)\} USDC/, "")), "no hardcoded dollar fixture");
  assert.ok(hl.includes("newestFirst"), "proof bar = newest REAL settlement");
});

test("M55-4 safe zone: nothing interactive in the World App upper-right corner; quiet sign-in in-page", () => {
  const home = src("app/(protected)/home/page.tsx");
  assert.match(home, /endAdornment=\{null/, "TopBar corner yielded to World App native controls");
  assert.ok(!home.includes("Marble"), "Marble avatar button out of the corner");
  assert.match(home, /href="\/profile"[\s\S]{0,200}home-connect-pill/, "quiet Sign in pill kept in page body (M45-3 parity)");
  assert.ok(home.includes("<HomeLive />"), "state-aware lane mounted on Home");
});

test("M55-6 owner phone catch (12-03): no giant user card on Home; sleek one-line greeting; Sign out lives on /profile only", () => {
  const home = src("app/(protected)/home/page.tsx");
  assert.ok(!home.includes("UserInfo"), "giant UserInfo card (Marble ghost pill + sign-out) removed from Home");
  assert.ok(!home.includes("Sign out"), "sign-out strictly off Home");
  assert.match(home, /data-testid="home-greeting"/, "single-line @username greeting on Home");
  const prof = src("app/(protected)/profile/page.tsx");
  assert.ok(prof.includes("UserInfo"), "Sign out lane preserved on /profile");
});

test("M55-7 proof bar sits BELOW the hero on signed-out + zero-bill Home (no dead voids up top)", () => {
  const home = src("app/(protected)/home/page.tsx");
  assert.ok(home.indexOf("<TandaBill />") < home.indexOf("<HomeProofBar />"), "proof bar mounted after hero");
  assert.ok(home.includes("(!greeting || openBills === 0) && <HomeProofBar />"), "bar only on signed-out/zero-bill");
  const mg = src("components/ModeGate/index.tsx");
  assert.ok(mg.indexOf("<EmptyState") < mg.indexOf("<ProofBarClient />"), "browser branch mounts bar under hero");
  assert.ok(!mg.includes("HomeProofBar"), "P0 2026-12-03: client boundary must never import the async server bar (prod loading-shell lock)");
});

test("M55-5 proof-bar omission branch: no rows means no bar — behavior, not luck", () => {
  const hl = src("components/HomeLive/index.tsx") + src("components/HomeLive/client.tsx") + src("components/HomeLive/proofBar.tsx");
  assert.match(hl, /if \(top && amt\)/, "bar renders ONLY when a real settlement row with an amount exists");
  assert.match(hl, /return null;/, "explicit null render when snapshot absent or settlements empty");
  const barIdx = hl.indexOf("home-proof-bar");
  const guardIdx = hl.indexOf("if (top && amt)");
  assert.ok(guardIdx < barIdx && barIdx - guardIdx < 400, "proof bar sits inside the guard, not outside it");
});

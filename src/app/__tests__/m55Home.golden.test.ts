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
  assert.ok(!/["`]?\s*0\.02\s*(USDC)?["`]?\s*["`]/.test(hl), "no hardcoded dollar fixture");
  assert.ok(hl.includes("newestFirst"), "proof bar = newest REAL settlement");
});

test("M55-4 [UX-TRUST fold] safe zone on the ONE Home; sign-in is the hero CTA at intent, not a pill + capsule stack", () => {
  const home = src("app/page.tsx");
  assert.match(home, /endAdornment=\{[\s\S]{0,400}<HeaderAccountPill/, "TopBar corner carries the HBS identity pill (owner decree gm_20261215_flux_2123 supersedes the 12-02 corner yield)");
  assert.ok(!home.includes("Marble"), "Marble avatar button out of the corner");
  assert.ok(!home.includes("home-connect-pill"), "the sign-in pill/capsule stack is dead (§1.1)");
  assert.match(home, /<HomeHero signedIn=\{!!session\}/, "hero carries the clean at-intent sign-in CTA");
  assert.ok(home.includes("<HomeLive />"), "state-aware lane mounted on Home");
});

test("M55-6 owner phone catch (12-03): no giant user card on Home; sleek one-line greeting; Sign out lives on /profile only", () => {
  const home = src("app/page.tsx");
  assert.ok(!home.includes("UserInfo"), "giant UserInfo card (Marble ghost pill + sign-out) removed from Home");
  assert.ok(!home.includes("Sign out"), "sign-out strictly off Home");
  assert.match(home, /data-testid="home-greeting"/, "single-line @username greeting on Home");
  const prof = src("app/(protected)/profile/page.tsx");
  assert.ok(prof.includes("UserInfo"), "Sign out lane preserved on /profile");
});

test("M55-7 [UX-TRUST fold] proof bar sits BELOW the hero on the ONE Home; §3 adds the scroll cue + anchored walkthrough under it", () => {
  const home = src("app/page.tsx");
  assert.ok(home.indexOf("<HomeHero") < home.indexOf("<HomeProofBar />"), "proof bar mounted after hero");
  assert.ok(home.includes("openBills === 0 && <HomeProofBar />"), "bar only when the user has no open bills (home live lane owns the slot otherwise)");
  assert.ok(home.indexOf("<HomeProofBar />") < home.indexOf("<HowItWorks />"), "walkthrough lives below the fold (§3)");
  assert.match(home, /data-testid="home-scroll-cue"/, "How it works scroll cue anchored above the tab bar");
  assert.ok(!home.includes("ProofBarClient"), "root server page rides the async server bar directly");
  const hiw = src("components/Home/HowItWorks.tsx");
  assert.match(hiw, /id="how-it-works"/);
  for (const s of ["Built for real life", "How escrow protects everyone", "Why your wallet stays safe", "Zero custody", "Exact-amount approvals", "Real humans", "72h automatic exit"]) {
    assert.ok(hiw.includes(s), "scroll section carries: " + s);
  }
  assert.ok(!hiw.includes("hiw-actions"), "Wave V-SIGNATURE removes oversized hiw-actions directory from Home");
  assert.ok(src("components/PageLayout/index.tsx").includes("page-signature-footer"), "Wave V-SIGNATURE permanent signature footer in PageLayout");
  assert.ok(src("components/LearnHub/index.tsx").includes("CONFIG.faqUrl"), "Wave V-SIGNATURE moves FAQ link neatly into LearnHub");
  // FAQ URL is SSOT-sourced (brief 12-04 refactor): anchor in the component,
  // value pinned here — single-source law, same anchor-then-gate discipline.
  assert.ok(src("lib/config.ts").includes("faqUrl: \"https://fluxnimbusai.com/tandabill/support\""), "guide URL lives in the SSOT (K5: consolidated Help)");
  assert.ok(!/Sepolia|testnet|4801|World Test/i.test(hiw), "walkthrough copy is mainnet-clean by construction");
});

test("M55-5 proof-bar omission branch: no rows means no bar — behavior, not luck", () => {
  const hl = src("components/HomeLive/index.tsx") + src("components/HomeLive/client.tsx") + src("components/HomeLive/proofBar.tsx");
  assert.match(hl, /if \(top && amt\)/, "bar renders ONLY when a real settlement row with an amount exists");
  assert.match(hl, /return null;/, "explicit null render when snapshot absent or settlements empty");
  const barIdx = hl.indexOf("home-proof-bar");
  const guardIdx = hl.indexOf("if (top && amt)");
  assert.ok(guardIdx < barIdx && barIdx - guardIdx < 400, "proof bar sits inside the guard, not outside it");
});

test("M55-8 proof-bar terminal-claim truth gate: #321 law on the bar (t_3922e413)", () => {
  // 'Paid out ✓' is a CLAIM state, never a settlement-execution state. Both
  // bars must gate the terminal label on the route's fail-closed paid_out, and
  // only USDC may wear a '$' (WLD is not dollars — '$0.20 WLD' is false copy).
  const route = src("app/api/latest-settled/route.ts");
  assert.match(route, /paid_out/, "route exposes paid_out");
  assert.match(route, /claimed_amount != null && top\.claimed_amount > 0 && top\.claimed_amount >= amt/, "paid_out = fully-claimed, fail-closed on null");
  const bar = src("components/HomeLive/proofBar.tsx");
  const pbc = src("components/HomeLive/proofBarClient.tsx");
  for (const [name, s] of [["proofBar", bar], ["proofBarClient", pbc]] as const) {
    assert.ok(s.includes("Escrow Executed ✓"), name + ": unclaimed reads 'Escrow Executed ✓'");
    assert.ok(!s.includes("Split Paid Out ✓</span>"), name + ": unconditional terminal claim is dead");
    assert.match(s, /paidOut \? "Split Paid Out ✓" : "Escrow Executed ✓"/, name + ": terminal label gated on paidOut (P1-F3)");
  }
  assert.match(bar, /top\.claimed_amount != null/, "server bar derives the gate from claimed_amount");
  assert.match(pbc, /paid_out === true/, "client bar reads the route's paid_out fail-closed");
  assert.match(bar, /sym === "USDC" \? "\$" : ""/, "server bar: $ only for USDC");
  assert.match(pbc, /billTokenLabel\(\{ token \}\) === "USDC" \? "\$" : ""/, "client bar: $ only for USDC");
  assert.ok(!bar.includes('sym.startsWith("$")'), "old WLD-$ bug dead on the server bar");
  assert.ok(!pbc.includes('billTokenLabel({ token }).startsWith("$")'), "old WLD-$ bug dead on the client bar");
});

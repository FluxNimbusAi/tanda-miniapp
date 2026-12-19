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

test("M55-4 [UX-TRUST fold] safe zone on the ONE Home; v3.0 Trophy Case mounts AppTabShell and V3HomeView", () => {
  const home = src("app/page.tsx");
  const v3Home = src("components/Home/V3HomeView.tsx");
  assert.match(home, /<AppTabShell/, "root mounts unified 64px AppTabShell");
  assert.match(home, /<V3HomeView/, "root mounts V3HomeView Trophy Case");
  assert.ok(!home.includes("Marble") && !v3Home.includes("Marble"), "Marble avatar button out of the corner");
  assert.ok(!home.includes("home-connect-pill") && !v3Home.includes("home-connect-pill"), "the sign-in pill/capsule stack is dead");
  assert.ok(v3Home.includes('testId="home-tandahbs-crown"') || v3Home.includes('data-testid="home-tandahbs-crown"'), "Card 1 TandaHBS Crown present");
  assert.ok(v3Home.includes('data-testid="home-launch-tandabill-new"'), "Card 2 TandaBill doorway present");
  assert.ok(v3Home.includes('data-testid="home-launch-tandasave-save"'), "Card 2 TandaSave doorway present");
});

test("M55-6 owner phone catch (12-03): no giant user card on Home; Sign out lives on /profile only", () => {
  const home = src("app/page.tsx");
  const v3Home = src("components/Home/V3HomeView.tsx");
  assert.ok(!home.includes("UserInfo") && !v3Home.includes("UserInfo"), "giant UserInfo card removed from Home");
  assert.ok(!home.includes("Sign out") && !v3Home.includes("Sign out"), "sign-out strictly off Home");
  const prof = src("app/(protected)/profile/page.tsx");
  assert.ok(prof.includes("UserInfo"), "Sign out lane preserved on /profile");
});

test("M55-7 [UX-TRUST fold] TBv3.2 Home orders Instruments -> TandaHBS Crown; Active Splits relocated to /profile; signature footer + FAQ SSOT stay intact", () => {
  const v3Home = src("components/Home/V3HomeView.tsx");
  const c1 = Math.max(v3Home.indexOf('testId="home-instruments-card"'), v3Home.indexOf('data-testid="home-instruments-card"'));
  const c2 = Math.max(v3Home.indexOf('testId="home-tandahbs-crown"'), v3Home.indexOf('data-testid="home-tandahbs-crown"'));
  assert.ok(c1 > -1 && c2 > c1, "Home orders Card 1 Instruments -> Card 2 TandaHBS Crown");
  assert.ok(!v3Home.includes("home-active-table"), "Active Splits removed from Home");
  assert.ok(src("app/(protected)/profile/page.tsx").includes('testId="profile-split-ledger"'), "Active Splits relocated to /profile#splits");
  assert.match(v3Home, /id="how-it-works"/, "how-it-works anchor preserved on Card 1");
  assert.ok(!v3Home.includes("hiw-actions"), "oversized hiw-actions directory stays removed from Home");
  assert.ok(src("components/PageLayout/index.tsx").includes("page-signature-footer"), "Wave V-SIGNATURE permanent signature footer in PageLayout");
  assert.ok(src("app/(protected)/learn/page.tsx").includes("CONFIG.faqUrl"), "FAQ link preserved in /learn under TBv3.2");
  assert.ok(src("lib/config.ts").includes("faqUrl: \"https://tandabill.world/trust/#support\""), "guide URL lives in the SSOT (K5: consolidated Help)");
  assert.ok(!/Sepolia|testnet|4801|World Test/i.test(v3Home), "Home copy is mainnet-clean by construction");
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

// M2 UNIFIED HOME LAW GOLDENS (t_a68861ea) — source-contract legs, same
// shape as L1b: CI pins the architecture (root IS home, one nav oracle,
// pill parity, jargon ban); the Chromium leg pins painted pixels.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const SRC = path.resolve(process.cwd(), "src");
const read = (p: string) => readFileSync(path.join(SRC, p), "utf8").replace(/\r\n/g, "\n");

test("M2-1 [UX-TRUST P0 fold] root renders the ONE canonical Home, never Explorer content (ModeGate's dual surface is dead)", () => {
  const home = read("app/page.tsx");
  assert.ok(!/<LiveExplorer\s*\/>/.test(home), "root must not render Explorer content");
  assert.match(home, /<V3HomeView/, "root mounts THE v3.0 Trophy Case Home");
  assert.match(home, /ONE canonical Home/);
  const exists = (p: string) => { try { readFileSync(p); return true; } catch { return false; } };
  assert.ok(!exists(path.join(SRC, "components", "ModeGate", "index.tsx")), "the dual-gate component is gone by construction");
});

test("M2-2 nav oracle: '/' lights Home — highlight and content share one truth", () => {
  const nv = read("components/Navigation/index.tsx");
  assert.match(nv, /pathname === "\/" \|\| pathname === "\/home"/);
});

test("M2-3 [UX-TRUST fold] CTA pair parity: scroll-guide + guarded proof tiles ship the same tokens (no baked chain ids)", () => {
  const es = read("components/EmptyState/index.tsx");
  // (tile-shape checks below fold the regex inline; no unused binding)
  const guides = es.split("\n").filter((l) => l.includes("/#how-it-works") && /min-h-\[44px\]/.test(l));
  const samples = es.split("\n").filter((l) => l.includes("{previewHref}") && /min-h-\[44px\]/.test(l));
  assert.equal(guides.length, 1, "guide link is a grid tile");
  assert.equal(samples.length, 1, "proof tile rides the server-resolved href");
  assert.ok(!/0xdc44845b/.test(es), "the rehearsal bill id may never return");
  assert.match(es, /grid grid-cols-2/, "pair ships side-by-side (owner M5.5 layout law)");
  // The canonical hero mirrors the same tile geometry (§3 viewport 1).
  const hero = read("components/Home/Hero.tsx");
  assert.match(hero, /min-h-\[44px\]/, "hero CTAs stay touch-grade");
});

test("M2-4 honest copy: pooled-escrow phrase stays dead, per-seat truth lives", () => {
  const lib = read("lib/emptyState.ts");
  assert.ok(!/fund it together/i.test(lib), "specialist finding: pooled-promise copy banned");
});

test("M2-5 [UX-TRUST fold] profile carries the proof + companion hub exits (v3.0 Trophy Case)", () => {
  const pf = read("app/(protected)/profile/page.tsx");
  assert.match(pf, /href="\/proofs"[\s\S]{0,160}profile-proof-exit/);
  assert.match(pf, /profile-companion-pill/);
});

test("M2-6 wallet dead-end is stranger-plain; EIP-6963 jargon never renders", () => {
  const wc = read("components/WalletConnect/index.tsx");
  assert.ok(!/>No EIP-6963 providers announced yet\.</.test(wc), "raw jargon string gone from JSX text");
  assert.match(wc, /This browser has not connected a wallet yet/);
});

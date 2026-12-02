// M2 UNIFIED HOME LAW GOLDENS (t_a68861ea) — source-contract legs, same
// shape as L1b: CI pins the architecture (root IS home, one nav oracle,
// pill parity, jargon ban); the Chromium leg pins painted pixels.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const SRC = path.resolve(process.cwd(), "src");
const read = (p: string) => readFileSync(path.join(SRC, p), "utf8").replace(/\r\n/g, "\n");

test("M2-1 root renders Home, never Explorer content (double-tap ghost dies by construction)", () => {
  const mg = read("components/ModeGate/index.tsx");
  assert.ok(!/<LiveExplorer\s*\/>/.test(mg), "ModeGate must not render Explorer at root");
  assert.match(mg, /<EmptyState onCreate=\{\(\) => router\.push\("\/create"\)\} \/>/);
  assert.match(mg, /UNIFIED HOME/);
});

test("M2-2 nav oracle: '/' lights Home — highlight and content share one truth", () => {
  const nv = read("components/Navigation/index.tsx");
  assert.match(nv, /pathname === "\/" \|\| pathname === "\/home"/);
});

test("M2-3 hero CTA pair parity: guide + sample bill ship the same tile tokens (M5.5 grid re-cut)", () => {
  const es = read("components/EmptyState/index.tsx");
  const tile = /flex min-h-\[44px\] items-center justify-center rounded-xl/;
  const guides = es.split("\n").filter((l) => l.includes("/guide") && tile.test(l));
  const samples = es.split("\n").filter((l) => l.includes("/bills/0xdc4484") && tile.test(l));
  assert.equal(guides.length, 1, "guide link is a grid tile");
  assert.equal(samples.length, 1, "sample link is a grid tile");
  assert.match(es, /grid grid-cols-2/, "pair ships side-by-side (owner M5.5 layout law)");
});

test("M2-4 honest copy: pooled-escrow phrase stays dead, per-seat truth lives", () => {
  const lib = read("lib/emptyState.ts");
  assert.ok(!/fund it together/i.test(lib), "specialist finding: pooled-promise copy banned");
});

test("M2-5 profile carries the /guide exit", () => {
  const pf = read("app/(protected)/profile/page.tsx");
  assert.match(pf, /href="\/guide"[\s\S]{0,120}profile-guide-exit/);
});

test("M2-6 wallet dead-end is stranger-plain; EIP-6963 jargon never renders", () => {
  const wc = read("components/WalletConnect/index.tsx");
  assert.ok(!/>No EIP-6963 providers announced yet\.</.test(wc), "raw jargon string gone from JSX text");
  assert.match(wc, /This browser has not connected a wallet yet/);
});

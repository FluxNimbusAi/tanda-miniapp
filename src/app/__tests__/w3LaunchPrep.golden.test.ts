// W3 LAUNCH-PREP LAWS (owner directive 2026-12-03) — source-level falsifiable pins.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const src = (rel: string) =>
  readFileSync(path.resolve(process.cwd(), "src", rel), "utf8").replace(/\r\n/g, "\n");

test("LP-1 single-source chain copy: no rendered testnet strings outside the profile", () => {
  const banned = ["World Chain Sepolia", "World Test", "· Sepolia"];
  const files = [
    "components/TandaBill/index.tsx", "components/CreateBillForm/index.tsx",
    "components/Explorer/index.tsx", "components/BillScreen/index.tsx",
    "components/WalletConnect/index.tsx", "lib/wallet.ts", "lib/deadEnds.ts",
    "app/(protected)/create/page.tsx", "app/bill/[address]/page.tsx", "app/guide/page.tsx",
  ];
  for (const f of files) {
    const s = src(f);
    for (const b of banned) assert.ok(!s.includes(b), f + " still hardcodes " + b);
  }
  const prof = src("config/chainProfile.ts");
  assert.ok(prof.includes("World Chain Sepolia") && prof.includes("chipName: \"World\""), "profile holds both chains");
  assert.ok(prof.includes("NEXT_PUBLIC_TANDA_CHAIN_ID"), "env selects the profile");
});

test("LP-5 owner glass catch (12-03): hero carries ONE edge — no redundant wrapper border", () => {
  const tb = src("components/TandaBill/index.tsx");
  const idle = tb.slice(tb.indexOf("if (state === \"idle\""), tb.indexOf("if (state === \"idle\"") + 700);
  assert.ok(!/rounded-xl border p-4">\s*$/.test(idle.split("EmptyState")[0] || ""), "wrapper around EmptyState is border-free");
  const es = src("components/EmptyState/index.tsx");
  assert.ok(es.includes("shield-rim") && es.includes("border-0"), "shield-rim gradient is the single edge");
});

test("LP-2 HomeLive authenticated branch is LIVE, not snapshot-cadence", () => {
  const hl = src("components/HomeLive/index.tsx");
  const cl = src("components/HomeLive/client.tsx");
  assert.ok(hl.includes("HomeLiveClient"), "server delegates authed state to live client");
  assert.ok(hl.includes("if (!address) return null") && hl.includes("return <HomeLiveClient address={address} />"), "authed branch is live-first; signed-out defers to hero+proof bar");
  assert.ok(cl.includes('/api/bills-for') && cl.includes('live=1'), "live route wired with indexer-first rung");
  const rt = src("app/api/bills-for/route.ts");
  assert.ok(rt.includes('searchParams.get("live") === "1"') && rt.includes("indexer-http"), "route honors live rung, snapshot stays fallback");
  assert.ok(cl.includes("visibilitychange") && cl.includes("focus"), "refetch on focus/visibility");
  assert.ok(/20_000|20000/.test(cl), "20s poll while visible");
  assert.ok(cl.includes("home-live-skeleton"), "skeleton-first: no hydration contract");
});

test("LP-3 contrast token: card-edge >= 3:1 in @theme, primary surfaces use it", () => {
  const g = src("app/globals.css");
  assert.match(g, /--color-card-edge: #5aa2ff/);
  assert.match(g, /--color-action-edge: #f472b6/);
  assert.ok(g.includes("7.41") && g.includes("1.28"), "measured ratios documented (Flux tokens adopted)");
  for (const f of ["components/HomeLive/client.tsx", "components/WalletConnect/index.tsx"]) {
    assert.ok(src(f).includes("border-card-edge"), f + " uses the token");
  }
});

test("LP-4 C6 gate v2 laws: case-insensitive, clean allowlist, strict opt-in", () => {
  const py = readFileSync(path.resolve(process.cwd(), "scripts/c6_testnet_string_gate.py"), "utf8").replace(/\r\n/g, "\n");
  assert.ok(py.includes("re.IGNORECASE") || py.includes("re.I"), "D3: case-insensitive patterns");
  assert.ok(py.includes('"lib/"') && py.includes('"out/"'), "D2: forge-std/build zones allowlisted");
  assert.ok(py.includes("--mainnet") && py.includes("strict"), "D1: opt-in strict mode");
  const ci = readFileSync(path.resolve(process.cwd(), ".github/workflows/ci.yml"), "utf8");
  assert.ok(ci.includes("c6_testnet_string_gate.py") && ci.includes("MAINNET_BUILD"), "D1: wired in CI");
});

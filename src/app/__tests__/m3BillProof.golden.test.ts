// M3 CONSUMER RECEIPT LAW GOLDENS (t_a68861ea era; owner mirror 2026-12-02).
// Source-contract shape: CI pins the architecture of the receipt; the Chromium
// leg (paired in-thread) pins painted pixels. No frozen photographs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const R = (p: string) => readFileSync(path.resolve(process.cwd(), p), "utf8").replace(/\r\n/g, "\n");
const bs = R("src/components/BillScreen/index.tsx");

test("M3-1 stepper: four honest stages, pure function of the oracle", () => {
  assert.match(bs, /data-testid="bill-stepper"/);
  // keys are a template (`stage-${s.key}`) — pin the STAGES declaration instead
  assert.match(bs, /key: "created", label: "Created"/);
  assert.match(bs, /key: "funded", label: "Funded"/);
  assert.match(bs, /key: "confirmed", label: "Confirmed"/);
  assert.match(bs, /key: "paidout", label: "Paid Out"/);
  assert.match(bs, /data-testid=\{`stage-\$\{s\.key\}`\}/);
  // stage derivation reads ONLY oracle numbers, never client hopes
  assert.match(bs, /done: au > 0 \|\| su > 0/);
  assert.match(bs, /done: !!status\?\.initiated/);
  assert.match(bs, /su > 0 && \(au === 0 \|\| su >= au\)/);
});

test("M3-2 action hierarchy: one next action on the face, wall behind a drawer", () => {
  assert.match(bs, /data-testid="bill-next-action"/);
  assert.match(bs, /\[primary\]\.map\(\(a\) => \{/);
  assert.match(bs, /data-testid="bill-advanced-drawer"/);
  assert.match(bs, /advanced\.map\(\(a\) => \{/);
  assert.match(bs, /Details & advanced actions/);
  // primary is derived from stage + availability, not hard-coded glow
  assert.match(bs, /ACTIONS\.find\(\s*\(a\) => a\.id === primaryId && !\(a\.available && status && !a\.available\(status\)\),\s*\)/);
  // UX-TRUST §5: an action the state forbids is HIDDEN, not a gray box.
  assert.match(bs, /a !== primary && !\(status && !dead && a\.available && !a\.available\(status\)\)/);
});

test("M3-3 CABS: source+age badge ships; infinite spinner alone is banned", () => {
  assert.match(bs, /data-testid="bill-source-badge"/);
  assert.match(bs, /Reading chain\. The first answer can take a few seconds\./);
  assert.match(bs, /Live readback · \$\{CHAIN\.shortLabel\} · just now/); // W3 LP-1: profile-driven (12-03)
});

test("M3-4 what-happens-next callout present and stage-keyed", () => {
  assert.match(bs, /data-testid="bill-what-next"/);
  assert.match(bs, /What happens next: once the last seat confirms, funds release automatically/);
});

test("M3-5 frozen wording survives the refactor (paraphrase = drift = fail)", () => {
  assert.ok(bs.includes("Nothing was sent, nothing can be charged"));
});

test("M3-6 nav-slice: bill page carries bottom clearance for fixed nav + safe area", () => {
  const billLegacy = R("src/app/bill/[address]/page.tsx");
  assert.match(billLegacy, /pb-\[calc\(5\.5rem\+env\(safe-area-inset-bottom\)\)\]/);
  const billApp = R("src/app/(protected)/bills/[id]/page.tsx");
  assert.ok(billApp.includes("<AppTabShell"), "bills/[id] mounts AppTabShell with bottom clearance");
  const tok = R("src/styles/v3-tokens.css");
  assert.match(tok, /calc\(88px \+ env\(safe-area-inset-bottom\)\)/);
});

test("M3-7 brand mark: TopBar startAdornment wired + PNG is a real tight-crop raster", () => {
  const pg = R("src/app/bill/[address]/page.tsx");
  assert.match(pg, /\/brand\/navbar-mark\.png/);
  assert.match(pg, /navbar-brand-mark/);
  const buf = readFileSync(path.resolve(process.cwd(), "public/brand/navbar-mark.png"));
  assert.equal(buf.readUInt32BE(16), 144); // authored source raster is square
  assert.equal(buf.readUInt32BE(20), 144);
  assert.ok(buf.length > 4000, "crisp, not a 2KB smudge");
  const viaNext = (() => { try { return readFileSync(path.resolve(process.cwd(), ".next/static/media/navbar-mark.png")); } catch { return null; } })();
  if (viaNext) assert.ok(viaNext.length > 1500, "served derivative must stay crisp");
});

test("M3-8 brand consistency: every TopBar/V3TopBar/AppTabShell mount carries the shield", () => {
  const prim = R("src/components/v3/V3Primitives.tsx");
  assert.ok(prim.includes("/brand/navbar-mark.png"), "V3Primitives renders the brand shield");
  const pages = ["", "(protected)/create", "(protected)/bills/[id]", "(protected)/profile", "bill/[address]"];
  for (const pg of pages) {
    const src = readFileSync(path.resolve(process.cwd(), "src/app", pg, "page.tsx"), "utf8");
    assert.ok(
      src.includes("/brand/navbar-mark.png") || src.includes("<V3TopBar") || src.includes("<AppTabShell"),
      pg || "(root)",
    );
  }
});

test("M3-9 specialist catches: consumer copy owns the fold, jargon demoted, no open CTA on closed bills", () => {
  // PHASE 2A §3.5 law-change note: the receipt headline names the BILL'S token
  // ({sym} = USDC / WLD, from bill.decimals truth) — the "consumer copy owns
  // the fold" spirit is unchanged, the static 'USDC' string was the bug.
  assert.match(bs, /data-testid="bill-title"[^>]*>\{sym\} bill receipt/);
  assert.match(bs, /bill-address-details/); // hex demoted to a disclosure, not the headline
  assert.match(bs, /Paid out ✓/);
  assert.match(bs, /\{!closed && \(/); // verify CTA — #247 DEFECT-1: one CLOSED gate (paid-out OR settled OR refunded OR dead) hidden post-settlement
  assert.ok(!bs.includes("allowlisted TandaBill factory — never to a raw contract address"));
  assert.match(bs, /Funds are held in escrow until everyone is paid\./);
});

// t_0d3f52aa golden (Law 1, time axis): snapshot-sourced row labels carry a
// bounded age tag. A bare terminal label ('executed') from the cron-walker
// snapshot used to outlive the truth on /bills/[id] (draft 0/4) — absence of
// the age bound is the defect this pins. Surface: /proofs Explorer
// 'Ledger snapshot' section, data-bill-row / data-settlement-row children.
// #247 DEFECT-2 (owner 12-03): the bound is now HUMAN ("updated 12m ago") —
// the developer clock-tag copy and its caption jargon are forbidden; the age
// truth itself must stay visible.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ex = readFileSync(resolve(process.cwd(), "src/components/Explorer/index.tsx"), "utf8");

describe("snapshot age tag [t_0d3f52aa + #247]", () => {
  it("builder time captured from generated_at (bounded, never silent)", () => {
    expect(ex).toMatch(/Date\.parse\(snap\.generated_at\)/);
    expect(ex).toMatch(/setSeedStamp/);
  });
  it("bill + settlement rows render the human relative-age tag (#247)", () => {
    expect(ex).toMatch(/data-cache-age/);
    expect(ex).toMatch(/updated \$\{fmtAge\(seedStamp\)\}/);
    expect(ex).toMatch(/seedAgeTag/);
  });
  it("dev-jargon strings are dead on the explorer surface (#247)", () => {
    expect(ex).not.toMatch(/≤ cached/);
    expect(ex).not.toMatch(/same selector/);
    expect(ex).not.toMatch(/TandaRouter/i);
    expect(ex).not.toMatch(/SEED_STATS/);
  });
  it("caption states the stranger law in human terms (#247)", () => {
    expect(ex).toMatch(/how fresh this read is/);
  });
  it("header numbers derive from the rendered arrays — no literal census", () => {
    // #247 DEFECT-2: bills/settlements chips and the 'Recent ledger' heading
    // share ONE derived source (billsTotal/settlementsTotal), and the heading
    // reports the window actually rendered (recentBills.length), never the
    // full array length as if it were shown.
    expect(ex).toMatch(/const billsTotal = data\?\.bills_indexed != null \|\| seedBillsTotal != null/);
    // REGRESSION 12-04 addendum: cumulative-max — window aging out can never erase
    // a known total ("showing 5 of 0 bills" class).
    expect(ex).toMatch(/Math\.max\(data\?\.bills_indexed \?\? 0, seedBillsTotal \?\? 0\)/);
    expect(ex).toMatch(/const settlementsTotal = data\?\.settlements \?\? seedSettlementsTotal/);
    expect(ex).toMatch(/showing \{recentBills\.length\} of \{billsTotal \?\? recentBills\.length\}/);
    // REGRESSION 12-04 addendum: no literal "settlement(s)" sloppiness.
    expect(ex).not.toMatch(/settlement\(s\)/);
  });

  // t_3922e413 re-pin: the 12-04 addendum shape sym.startsWith("$") ? "" : "$"
  // prepends $ to WLD too ('$0.20 WLD' — false copy; WLD is not dollars). The law
  // tightened to USDC-only '$'. Do not restore the looser startsWith form.
  it("settled pill never $-prefixes a WLD label (12-04 addendum, tightened t_3922e413)", () => {
    const pb = readFileSync(resolve(process.cwd(), "src/components/HomeLive/proofBar.tsx"), "utf8");
    const pbc = readFileSync(resolve(process.cwd(), "src/components/HomeLive/proofBarClient.tsx"), "utf8");
    expect(pb).toMatch(/sym === "USDC" \? "\$" : ""/);
    expect(pbc).toMatch(/billTokenLabel\(\{ token \}\) === "USDC" \? "\$" : ""/);
    expect(pb).not.toMatch(/sym\.startsWith\("\$"\)/);
    expect(pbc).not.toMatch(/billTokenLabel\(\{ token \}\)\.startsWith\("\$"\)/);
  });
  it("no green executed badge without visible settlement evidence (#247)", () => {
    expect(ex).toMatch(/const executedHere = row\.status === "executed" && settled > 0/);
    expect(ex).toMatch(/row\.status === "executed"\s*\?\s*"awaiting settlement"/);
  });
});

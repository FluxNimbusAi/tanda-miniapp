// t_0d3f52aa golden (Law 1, time axis): snapshot-sourced row labels carry a
// bounded "≤ cached HH:MM" tag. A bare terminal label ('executed') from the
// cron-walker snapshot used to outlive the truth on /bills/[id] (draft 0/4) —
// absence of the age bound is the defect this pins. Surface: /proofs Explorer
// 'Ledger snapshot' section, data-bill-row / data-settlement-row children.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ex = readFileSync(resolve(process.cwd(), "src/components/Explorer/index.tsx"), "utf8");

describe("snapshot age tag [t_0d3f52aa]", () => {
  it("builder time captured from generated_at (bounded, never silent)", () => {
    expect(ex).toMatch(/Date\.parse\(snap\.generated_at\)/);
    expect(ex).toMatch(/setSeedStamp/);
  });
  it("bill + settlement rows render the ≤ cached tag", () => {
    expect(ex).toMatch(/data-cache-age/);
    expect(ex).toMatch(/≤ cached/);
    expect(ex).toMatch(/seedAgeTag/);
  });
  it("caption states the stranger law", () => {
    expect(ex).toMatch(/never read a snapshot as now/);
  });
});

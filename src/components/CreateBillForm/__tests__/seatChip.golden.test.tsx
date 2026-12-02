// t_fb046b3a (Wave-2) falsifiable-copy goldens — two directions:
// (1) copy law: "Make a circle, agree the amount, pay your share." — no
//     pooled-funding phrasing until pooling ships on-chain; seats=1 shows
//     honest "Total: $X USDC" (salvaged #205 leg);
// (2) live-contract law: a resolved handle renders as a TAP-SELECTABLE chip
//     (button + aria-pressed), not a static span.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = (rel: string) => readFileSync(resolve(process.cwd(), "src", rel), "utf8");

describe("t_fb046b3a seat-chip + copy law", () => {
  it("empty-state copy asserts per-seat payment, not pooled funding", () => {
    const copy = src("lib/emptyState.ts");
    expect(copy).toMatch(/pays their share|pay your share/); // M5.5 copy cut kept per-seat truth
    expect(copy).not.toContain("fund it together");
  });

  it("resolved handle renders as a tap-to-select chip (button + aria-pressed)", () => {
    const form = src("components/CreateBillForm/index.tsx");
    expect(form).toContain('data-testid="create-payee-chip"');
    expect(form).toContain("aria-pressed={chipActive}");
  });

  it("seats=1 split label stays honest total", () => {
    const form = src("components/CreateBillForm/index.tsx");
    expect(form).toContain("Total: $");
    expect(form).not.toContain("per seat");
  });
});

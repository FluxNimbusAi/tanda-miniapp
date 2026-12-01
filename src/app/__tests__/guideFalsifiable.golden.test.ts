// Falsifiable-copy law (Flux refinement 2, ratified): UX text obeys the truth bus.
// Every FAQ answer must name a mechanism; marketing vocabulary trips the build.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const src = readFileSync(resolve(process.cwd(), "src/app/guide/page.tsx"), "utf8");
const BANNED = /guaranteed|risk-free|revolutionary|instant|trust us|seamless|cutting-edge/i;
const MECHANISM = /(escrow|mask|World ID|4801|contract|refund|payout|proof|explorer)/i;
describe("guide falsifiable copy [t_4a5e0002]", () => {
  it("page is static: no client directive, no JS handlers", () => {
    expect(src).not.toMatch(/"use client"/);
    expect(src).not.toMatch(/onClick|useState|useEffect/);
  });
  it("no marketing vocabulary anywhere", () => {
    expect(src).not.toMatch(BANNED);
  });
  it("five answers, each naming at least one real mechanism", () => {
    const answers = [...src.matchAll(/a:\s*"([\s\S]*?)",\n\s*\}/g)].map((m) => m[1]);
    expect(answers.length).toBe(5);
    for (const a of answers) expect(a + " ").toMatch(MECHANISM);
  });
  it("honesty leg: testnet status stated, not hidden", () => {
    expect(src).toMatch(/4801/);
    expect(src).toMatch(/Mainnet .* after|after that promotion/);
  });
});

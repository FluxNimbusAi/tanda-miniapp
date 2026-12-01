// GATE-UX golden (t_e2e1f9a1): freshness stamp + community card contracts.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const explorer = readFileSync(resolve(process.cwd(), "src/components/Explorer/index.tsx"), "utf8");
const profile = readFileSync(resolve(process.cwd(), "src/app/(protected)/profile/page.tsx"), "utf8");
const card = readFileSync(resolve(process.cwd(), "src/components/CommunityCard/index.tsx"), "utf8");
const gErr = readFileSync(resolve(process.cwd(), "src/app/(protected)/error.tsx"), "utf8");

describe("GATE-UX [t_e2e1f9a1]", () => {
  it("explorer labels stale cache explicitly + shows age", () => {
    expect(explorer).toContain("fmtAge");
    expect(explorer).toContain("stale");
    expect(explorer).toContain("as of");
  });
  it("community card exists, is engagement-only, all links from CONFIG", () => {
    expect(profile).toContain("CommunityCard");
    expect(card).toContain("profile-community");
    expect(card).toContain("CONFIG.social.x");
    expect(card).toContain("CONFIG.tanda.fusionUrl");
    expect(card).toMatch(/settlement stays 100% USDC/i);
  });
  it("route error boundary retries, never blanks", () => {
    expect(gErr).toContain("route-error-retry");
    expect(gErr).toContain("untouched");
  });
});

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
    expect(explorer).toContain("data-cache-age");
  });
  it("community card exists, is engagement-only, all links from CONFIG", () => {
    expect(profile).toContain("CommunityCard");
    expect(card).toContain("profile-community");
    expect(card).toContain("CONFIG.social.x");
    // RETIRED 12-06: Fusion swap row removed with token retirement (M1-M7 gate).
    expect(card).toMatch(/never involves \$TANDA/i);
  });
  it("REWARDS-UX [owner brief 12-04 item 2]: in-app guide link, Fusion swap stays out of WebView", () => {
    // the guide link renders unconditionally (both environments), sourced from CONFIG
    expect(card).toContain("CONFIG.rewardsGuideUrl");
    expect(card).toContain("community-rewards-guide");
    // inside World App the card still explains rewards + settlement law
    expect(card).toMatch(/share rewards/);
    expect(card).toMatch(/community appreciation/);
    expect(card).toMatch(/appreciation token/);
    expect(card).not.toMatch(/streaks|loyalty perks|loyalty token/i);
    expect(card).toMatch(/never involves \$TANDA/);
    // RETIRED 12-06 (TOKEN_REBUILD_GATE M1-M7): Fusion swap row deleted with the
    // token retirement; P2A-DEVICE-3 is satisfied vacuously and permanently.
    const cardCode = card.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    expect(cardCode).not.toContain("community-tanda");
    expect(cardCode).not.toContain("on Fusion");
  });
  it("route error boundary retries, never blanks", () => {
    expect(gErr).toContain("route-error-retry");
    expect(gErr).toContain("untouched");
  });
});

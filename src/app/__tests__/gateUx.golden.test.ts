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
    expect(card).toMatch(/settlement stays USDC & \WLD/i);
  });
  it("REWARDS-UX [owner brief 12-04 item 2]: in-app guide link, Fusion swap stays out of WebView", () => {
    // the guide link renders unconditionally (both environments), sourced from CONFIG
    expect(card).toContain("CONFIG.rewardsGuideUrl");
    expect(card).toContain("community-rewards-guide");
    // inside World App the card still explains rewards + settlement law
    expect(card).not.toMatch(/streaks/i); expect(card).toMatch(/earned through behavior/i);
    expect(card).toMatch(/loyalty perks/);
    expect(card).toMatch(/strictly USDC &amp; \WLD/);
    // Fusion swap row stays gated behind !inWorldApp (P2A-DEVICE-3 holds)
    const fusionIdx = card.indexOf("community-tanda");
    const gateIdx = card.lastIndexOf("!inWorldApp &&", fusionIdx);
    expect(gateIdx).toBeGreaterThan(-1);
  });
  it("route error boundary retries, never blanks", () => {
    expect(gErr).toContain("route-error-retry");
    expect(gErr).toContain("untouched");
  });
});

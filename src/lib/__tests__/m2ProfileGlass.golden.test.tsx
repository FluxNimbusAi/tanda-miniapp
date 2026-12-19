import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// M-2 regression pins (owner 12-15, t_9d121112): /profile glass & copy polish.
// Source-level golden: the five live bugs must not come back.
const rd = (p: string) =>
  readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");

const hbs = rd("src/components/HbsTrustCard/index.tsx");
const userInfo = rd("src/components/UserInfo/index.tsx");
const profilePage = rd("src/app/(protected)/profile/page.tsx");
const globals = rd("src/app/globals.css");
const airlock = rd("src/lib/ceKaizenAirlock.ts");
const pulse = rd("src/lib/worldCommunityPulse.ts");

describe("M-2 /profile glass & copy polish", () => {
  it("BUG1: wallet addr is overflow-locked with 6+4 formatter + full title", () => {
    expect(hbs).toContain("tb-instrument-card overflow-hidden rounded-2xl");
    expect(hbs).toContain('className="min-w-0 max-w-full flex-1"');
    expect(hbs).toContain("displayAddr.slice(0, 6)");
    expect(hbs).toContain("displayAddr.slice(-4)");
    expect(hbs).toContain('title={displayAddr}');
    expect(hbs).toContain("inline-block max-w-full truncate align-bottom");
  });

  it("BUG2: priority Shields with no rounded-full on the Image + unlayered box lock", () => {
    expect(userInfo).toContain("priority");
    expect(userInfo).toContain('data-testid="profile-brand-shield"');
    expect(userInfo).not.toContain("h-12 w-12 rounded-full object-contain");
    expect(profilePage).toMatch(/tb-v3-card|<InstrumentCard/);
    expect(globals).toContain('img[data-testid="profile-brand-shield"]');
    expect(globals).toContain('img[data-testid="navbar-brand-mark"]');
    const prim = rd("src/components/v3/V3Primitives.tsx");
    const idx = prim.indexOf("navbar-brand-mark");
    const window = prim.slice(Math.max(0, idx - 260), idx + 260);
    expect(window).not.toContain("rounded-full");
  });

  it("BUG3: own-standing broadcast + verified/requester params + Slate sign-out", () => {
    expect(hbs).toContain('new CustomEvent("tandahbs:self-standing"');
    expect(rd("src/components/HeaderAccountPill/index.tsx")).toContain("&verified=1&requester=");
    expect(globals).toContain('button[data-testid="header-sign-out"]');
  });

  it("BUG4: pink primary CTA token, 34px chips, dark-blue community links", () => {
    expect(globals).toContain("--color-rose-500: #EC4899;");
    expect(rd("src/components/Home/V3HomeView.tsx")).toContain("data-cta");
    expect(globals).toContain("#worldid-verify button:not([data-tap-tight])");
    expect(hbs).toContain("h-[34px] min-h-[34px]");
    expect(hbs).toContain('aria-pressed={activeLookup === "@samaltman"}');
    expect(globals).toContain('[data-testid="profile-community"] a');
    // M-2 re-gate (Flux ruling): :605 guard untouched, CommunityCard untouched;
    // community rule out-specified to (0,5,1); dead bare testid retargeted to
    // the shipped census values; source-presence proves SHIPPED only — the
    // computed-style glass leg (Harley) proves APPLIED.
    expect(globals).not.toContain(":not([data-community-link])");
    expect(rd("src/components/CommunityCard/index.tsx")).not.toContain("data-community-link");
    expect(globals).toContain('[data-testid="profile-community"] a.text-sky-300:not(.text-slate-950):not([data-cta]):not([data-btn-tone])');
    expect(globals).not.toContain('[data-testid="hbs-trust-card"]');
  });

  it("BUG5: zero internal tokens in shipped copy", () => {
    const forbiddenAll = ["PR #", "Swarm-Card", "FB-2026", "(3/10/25/60)", "VPG-Try"];
    const forbiddenCopy = [...forbiddenAll, "/try", "(0x3c)"];
    for (const tok of forbiddenAll) {
      expect(airlock.includes(tok), `token ${tok} present`).toBe(false);
    }
    for (const src of [pulse, hbs]) {
      for (const tok of forbiddenCopy) {
        expect(src.includes(tok), `token ${tok} present`).toBe(false);
      }
    }
    // hbsContributionLab:86 pin — targetAppSurface untouched.
    expect(airlock).toContain('targetAppSurface: "/profile, HbsTrustCard & /try HbsContributionLab"');
  });

  it("P1-N2: unclip pin, no dangling dot, accordion toggle, rounded-lg secondaries", () => {
    const hbsSrc = rd("src/components/HbsTrustCard/index.tsx");
    expect(hbsSrc).toContain("tb-instrument-card overflow-hidden rounded-2xl");
    expect(hbsSrc).toContain("shrink-0 h-auto min-h-fit");
    expect(hbsSrc).not.toContain(') : ""} · Proprietary');
    expect(hbsSrc).toContain('className="group-open:hidden">+</span>');
    expect(hbsSrc).toContain('className="hidden group-open:inline">−</span>');
    expect(hbsSrc).not.toContain("min-h-[44px] rounded-full border border-neutral-700 bg-neutral-950/70");
    const uiSrc = rd("src/components/UserInfo/index.tsx");
    expect(uiSrc).not.toContain("min-h-[44px] items-center rounded-full border border-neutral-700");
    expect(uiSrc).not.toContain("min-h-[48px] items-center rounded-full bg-[#56CCF2]");
    expect(uiSrc).toContain("text-[#F7931A]");
    expect(uiSrc).toContain("max-w-[210px]");
    expect(uiSrc).toContain("Wallet session");
  });
});
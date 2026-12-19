// t_1s0ulaw1/2 + UX-TRUST section-B re-pin (owner brief 2026-12-03). /guide
// no longer renders: it 308-redirects into the ONE canonical Home's
// #how-it-works scroll section, which now carries the consumer walkthrough.
// The falsifiable laws moved WITH the content: plain words, a real 3-step
// escrow story, four trust badges, the hosted Security FAQ exit, zero
// stale-network HTML anywhere on the route, and no WebView dead-end (the
// guide's back-link header is gone; Home keeps the 5-tab shell everywhere).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const rd = (p: string) =>
  readFileSync(resolve(process.cwd(), p), "utf8").replace(/\r\n/g, "\n");

const guide = rd("src/app/guide/page.tsx");
const hiw = rd("src/components/Home/HowItWorks.tsx");
const home = rd("src/app/page.tsx");

describe("/guide fold into the Home scroll [UX-TRUST B]", () => {
  it("route renders nothing: permanentRedirect into the Home scroll anchor", () => {
    expect(guide).toMatch(/permanentRedirect\("\/#how-it-works"\)/);
    // Edge law: config-level 308s fire before middleware (no JS-only folds).
    const cfg = rd("next.config.ts");
    expect(cfg).toMatch(/source: '\/home', destination: '\/', permanent: true/);
    expect(cfg).toMatch(/source: '\/guide', destination: '\/#how-it-works', permanent: true/);
    expect(guide).not.toMatch(/<main|<h1|<section|useState|"use client"/);
  });
  it("zero stale-network HTML: banned identifiers absent even in comments", () => {
    for (const pat of [/sepolia/i, /testnet/i, /world\s*test/i, /4801/, /0x970900b6/]) {
      expect(guide).not.toMatch(pat);
    }
  });
  it("the walkthrough lives once: #how-it-works ships the 3-step escrow story", () => {
    expect(hiw).toMatch(/id="how-it-works"/);
    for (const step of ["Set the split", "Lock funds in escrow", "Confirm & release"]) {
      expect(hiw).toContain(step);
    }
    const v3Home = rd("src/components/Home/V3HomeView.tsx");
    expect(home).toMatch(/<V3HomeView/);
    expect(v3Home).toMatch(/id="how-it-works"/);
    // U6-A (owner 2026-12-14): STEP-pill guided doors removed from Home —
    // #how-it-works still receives the /guide 308; no scroll-cue element ships.
  });
  it("four trust badges exactly per the brief", () => {
    for (const b of ["Zero custody", "Exact-amount approvals", "Real humans", "72h automatic exit"]) {
      expect(hiw).toContain(b);
    }
    expect(hiw).toMatch(/5[- ]minutes?/)
    expect(hiw).toMatch(/World ID/);
  });
  it("bottom action pair: first bill + hosted Security & Technical FAQ", () => {
    const hero = rd("src/components/Home/Hero.tsx");
    const learn = rd("src/components/LearnHub/index.tsx");
    const pageLayout = rd("src/components/PageLayout/index.tsx");
    expect(hero).toMatch(/href="\/create"/);
    expect(hiw).not.toContain("hiw-actions");
    expect(pageLayout).toContain("~brought to you by");
    expect(learn).toContain("CONFIG.faqUrl");
    expect(learn).toMatch(/Security &amp; Technical FAQ/);
  });
  it("plain words only [owner mirror]", () => {
    const hiwCode = hiw.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    for (const j of [/TandaRouter/, /ABI/, /EIP-\d+/, /calldata/, /selector/, /mainnet lane/i, /escrowing/i, /Counterparty/]) {
      expect(hiwCode).not.toMatch(j);
    }
  });
  it("no marketing vocabulary", () => {
    expect(hiw).not.toMatch(/guaranteed|risk-free|revolutionary|instant|trust us|seamless|cutting-edge/i);
  });
  it("em-dash discipline: at most one per screen (section budget)", () => {
    const rendered = hiw.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    expect((rendered.match(/—/g) ?? []).length).toBeLessThanOrEqual(1);
  });
  it("the old guide stripped the 5-tab shell; the fold must keep it", () => {
    expect(home).toMatch(/<BottomStrip \/>|withBottomNav/);
    expect(home).toMatch(/TopBar|AppTabShell/);
  });
  it("home copy stays mainnet-clean by construction", () => {
    for (const pat of [/sepolia/i, /testnet/i, /world\s*test/i, /4801/]) {
      expect(home + hiw).not.toMatch(pat);
    }
  });
});

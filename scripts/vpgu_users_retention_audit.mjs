#!/usr/bin/env node
/**
 * VP Guru of Users (New & Retention) Zero-Token Audit Script.
 * Verifies post-U4/U6 /welcome & /try 308 continuity into /learn,
 * live /circles WorldCircleStudio Scientific HCI + BigInt math,
 * UserConciergeCard 6-stage stepper helpers, personalized /api/og/welcome,
 * /profile golden preservation, Modern Web Guidance patterns, and SSOT purity.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function runAudit() {
  const libSrc = readRel("src/lib/userConcierge.ts");
  const pulseSrc = readRel("src/lib/worldCommunityPulse.ts");
  const circleStudioSrc = readRel("src/components/WorldCircleStudio/index.tsx");
  const cardSrc = readRel("src/components/UserConciergeCard/index.tsx");
  const welcomeViewSrc = readRel("src/components/WelcomeConciergeView/index.tsx");
  const welcomeRedirectSrc = readRel("src/app/(protected)/welcome/route.ts");
  const learnPageSrc = readRel("src/app/(protected)/learn/page.tsx");
  const learnHubSrc = readRel("src/components/LearnHub/index.tsx");
  const ogWelcomeSrc = readRel("src/app/api/og/welcome/route.tsx");
  const profileSrc = readRel("src/app/(protected)/profile/page.tsx");

  const combinedUi = libSrc + pulseSrc + circleStudioSrc + cardSrc + welcomeViewSrc + ogWelcomeSrc;

  const checks = [
    {
      name: "1. /welcome 308 continuity into /learn & WelcomeConciergeView interactive standing studio",
      ok:
        welcomeRedirectSrc.includes('url.pathname = "/learn"') &&
        welcomeRedirectSrc.includes("308") &&
        learnPageSrc.includes("<TopBar") &&
        learnPageSrc.includes('data-testid="navbar-brand-mark"') &&
        learnPageSrc.includes("<LearnHub") &&
        learnHubSrc.includes('data-testid="learn-hub"') &&
        welcomeViewSrc.includes('data-testid="welcome-breadcrumbs"') &&
        welcomeViewSrc.includes('data-testid="welcome-rehearsal-studio"') &&
        welcomeViewSrc.includes('data-testid="welcome-seat-slider"') &&
        welcomeViewSrc.includes('data-testid="welcome-band-scale"') &&
        welcomeViewSrc.includes('data-testid="welcome-contract-proofs"') &&
        welcomeViewSrc.includes("/api/hbs-standing"),
    },
    {
      name: "2. 6-stage lifecycle helper, 4-locale UI parity & clean Trust Bureau links (zero self-check flag)",
      ok:
        libSrc.includes("invited_arrival") &&
        libSrc.includes("claim_or_rescue_ready") &&
        libSrc.includes("co_builder_advocate") &&
        libSrc.includes("rehearseGroupSplit") &&
        libSrc.includes("WELCOME_UI_COPY") &&
        libSrc.includes("CONCIERGE_UI_COPY") &&
        !libSrc.includes("self=1"),
    },
    {
      name: "3. UserConciergeCard Modern Web Guidance, semantic <progress>, 6-stage stepper & memory sovereignty",
      ok:
        cardSrc.includes('role="status"') &&
        cardSrc.includes("\\u00A0") &&
        cardSrc.includes("<progress") &&
        cardSrc.includes('data-testid="concierge-stage-stepper"') &&
        cardSrc.includes('data-testid="concierge-invite-qr"') &&
        cardSrc.includes('data-testid="concierge-clear-memory"') &&
        cardSrc.includes("/api/ce-kaizen") &&
        cardSrc.includes("matchedShippedLoops") &&
        !/<summary\b[^>]*>(?:(?!<\/summary>)[\s\S])*?<h[1-6]/i.test(cardSrc) &&
        !/<summary\b[^>]*>(?:(?!<\/summary>)[\s\S])*?<h[1-6]/i.test(welcomeViewSrc) &&
        !/<summary\b[^>]*>(?:(?!<\/summary>)[\s\S])*?<h[1-6]/i.test(circleStudioSrc) &&
        !cardSrc.includes("<footer"),
    },
    {
      name: "4. Personalized /api/og/welcome 1200x630 Satori PNG route",
      ok:
        ogWelcomeSrc.includes("ImageResponse") &&
        ogWelcomeSrc.includes("qrSvg") &&
        ogWelcomeSrc.includes("width: 1200") &&
        ogWelcomeSrc.includes("height: 630") &&
        ogWelcomeSrc.includes('display: "flex"'),
    },
    {
      name: "5. /profile golden invariants preserved cleanly",
      ok:
        profileSrc.includes("<HbsTrustCard") &&
        profileSrc.includes('variant="profile"') &&
        profileSrc.includes("<CreditLine />") &&
        profileSrc.includes('data-testid="profile-invite-qr"'),
    },
    {
      name: "6. SSOT / Copy Watermark / World Compliance / C6 Mainnet purity",
      ok:
        !/\$WLD|TBTS|\bstreaks\b|\bloyalty perks\b|\bguaranteed\b|\brisk-free\b|\bbeta\b|\btrial\b|sepolia|4801|0xaa36a7/i.test(
          combinedUi,
        ) && !cardSrc.includes("shield-rim"),
    },
    {
      name: "7. Dark-ink CTA legibility preserved across filled actions",
      ok:
        welcomeViewSrc.includes('style={{ color: "var(--background)" }}') &&
        cardSrc.includes('style={{ color: "var(--background)" }}'),
    },
    {
      name: "8. Scientific HCI & Pure BigInt Monetary Integrity (0 float *100 math, >=48px Fitts CTAs, Progressive Disclosure)",
      ok:
        pulseSrc.includes("parseAmountToCentsBigInt") &&
        pulseSrc.includes("computeProportionalTaxTipSplitBigInt") &&
        pulseSrc.includes("simplifyDebtGraphBigInt") &&
        pulseSrc.includes("parseNaturalLanguageSplitIntent") &&
        !/Math\.round\(cleaned\s*\*\s*100\)|\/\s*100\)\.toFixed\(2\)/.test(libSrc) &&
        !/Math\.round\([^)]*\*\s*100\)/.test(pulseSrc) &&
        circleStudioSrc.includes('data-testid="circle-scientific-customizer"') &&
        circleStudioSrc.includes('data-testid="circle-nl-intent-input"') &&
        circleStudioSrc.includes("min-h-[48px]") &&
        welcomeViewSrc.includes("min-h-[48px]"),
    },
  ];

  const failed = checks.filter((c) => !c.ok);
  return {
    ok: failed.length === 0,
    passed: checks.filter((c) => c.ok).length,
    total: checks.length,
    checks,
  };
}

const isJson = process.argv.includes("--json");
const offlineSelfTest = process.argv.includes("--offline-self-test");
const res = runAudit();
if (isJson) {
  console.log(JSON.stringify({ ...res, mode: offlineSelfTest ? "offline-self-test" : "audit" }, null, 2));
} else {
  for (const c of res.checks) {
    console.log(`${c.ok ? "PASS" : "FAIL"}: ${c.name}`);
  }
  console.log(`VPGU USERS & RETENTION AUDIT: ${res.passed}/${res.total} PASS`);
}
process.exit(res.ok ? 0 : 1);

#!/usr/bin/env node
/**
 * VP Guru of Users (New & Retention) Zero-Token Audit Script.
 * Verifies dual-door /welcome route, UserConciergeCard lifecycle companion,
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
  const cardSrc = readRel("src/components/UserConciergeCard/index.tsx");
  const welcomeViewSrc = readRel("src/components/WelcomeConciergeView/index.tsx");
  const welcomePageSrc = readRel("src/app/(protected)/welcome/page.tsx");
  const profileSrc = readRel("src/app/(protected)/profile/page.tsx");

  const checks = [
    {
      name: "1. Dual-door welcome route & subpage containment",
      ok:
        welcomePageSrc.includes("<TopBar") &&
        welcomePageSrc.includes('data-testid="navbar-brand-mark"') &&
        welcomePageSrc.includes("<WelcomeConciergeView") &&
        welcomeViewSrc.includes('data-testid="welcome-breadcrumbs"') &&
        welcomeViewSrc.includes('data-testid="welcome-door-tandabill"') &&
        welcomeViewSrc.includes('data-testid="welcome-door-trust"') &&
        welcomeViewSrc.includes("/api/hbs-standing"),
    },
    {
      name: "2. 6-stage lifecycle helper & clean Trust Bureau links (no &self=1 leak)",
      ok:
        libSrc.includes("invited_arrival") &&
        libSrc.includes("claim_or_rescue_ready") &&
        libSrc.includes("co_builder_advocate") &&
        libSrc.includes("claimSettlement()") &&
        libSrc.includes("refundExpired()") &&
        !libSrc.includes("&self=1") &&
        !libSrc.includes("self=1"),
    },
    {
      name: "3. UserConciergeCard Modern Web Guidance & memory sovereignty",
      ok:
        cardSrc.includes('role="status"') &&
        cardSrc.includes("\\u00A0") &&
        cardSrc.includes('data-testid="concierge-invite-qr"') &&
        cardSrc.includes('data-testid="concierge-clear-memory"') &&
        cardSrc.includes("/api/ce-kaizen") &&
        cardSrc.includes("SHIPPED") === false && // uses matchedShippedLoops cleanly
        cardSrc.includes("matchedShippedLoops") &&
        !/<summary[^>]*>[\s\S]*?<h[1-6]/i.test(cardSrc) &&
        !cardSrc.includes("<footer"),
    },
    {
      name: "4. /profile golden invariants preserved cleanly",
      ok:
        profileSrc.includes("<UserConciergeCard") &&
        profileSrc.includes('<HbsTrustCard') &&
        profileSrc.includes('variant="profile"') &&
        !/OpenInWorldApp|worldapp-cta/.test(profileSrc),
    },
    {
      name: "5. SSOT / Copy Watermark / C6 Mainnet purity",
      ok:
        !/\$WLD|TBTS|\bstreaks\b|\bloyalty perks\b|sepolia|4801|0xaa36a7/i.test(
          libSrc + cardSrc + welcomeViewSrc + welcomePageSrc,
        ) &&
        !cardSrc.includes("shield-rim"),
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

#!/usr/bin/env node
/**
 * VPG of Try TandaBill Symbiotic Audit & Kaizen Queue Runner.
 * Zero paid LLM burn: verifies the 5 VPG Pillars offline or against live production
 * surfaces and synthesizes actionable Demo <-> App Kaizen items from /api/ce-kaizen.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function argValue(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return fallback;
}

const isJson = process.argv.includes("--json");
const offlineSelfTest = process.argv.includes("--offline-self-test");
const baseUrl = (argValue("--base", "https://app.tandabill.world") || "").replace(/\/$/, "");
const webBaseUrl = (argValue("--web-base", "https://fluxnimbusai.com") || "").replace(/\/$/, "");
const marketingBaseUrl = (argValue("--site-base", "https://tandabill.world") || "").replace(/\/$/, "");

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function runOfflineAudit() {
  const adventureSrc = readRel("src/components/AdventureJourney/index.tsx");
  const hbsLabSrc = readRel("src/components/AdventureJourney/HbsContributionLab.tsx");
  const tryOgSrc = readRel("src/app/(protected)/try/opengraph-image.tsx");
  const tryOgRouteSrc = readRel("src/app/api/og/try/route.ts");
  const tryLayoutSrc = readRel("src/app/(protected)/try/layout.tsx");
  const airlockSrc = readRel("src/lib/ceKaizenAirlock.ts");
  const shieldSrc = readRel("src/lib/csoHbsShield.ts");
  const ceRouteSrc = readRel("src/app/api/ce-kaizen/route.ts");
  const tryPageSrc = readRel("src/app/(protected)/try/page.tsx");
  const createFormSrc = readRel("src/components/CreateBillForm/index.tsx");

  const checks = [
    {
      pillar: "1_understanding",
      name: "4-Locale Cultural Framing & 3-Screen Stepper",
      ok:
        adventureSrc.includes('data-testid="cyoa-locale-bar"') &&
        adventureSrc.includes('data-testid="cyoa-cultural-bridge"') &&
        adventureSrc.includes('data-testid="cyoa-screen-stepper"') &&
        adventureSrc.includes('data-testid="cyoa-screen-1"') &&
        adventureSrc.includes('data-testid="cyoa-screen-2"') &&
        adventureSrc.includes('data-testid="cyoa-screen-3"') &&
        tryPageSrc.includes('data-testid="try-breadcrumbs"') &&
        tryPageSrc.includes("steppedScreens"),
    },
    {
      pillar: "2_trust",
      name: "Live Zero-Custody Lockbox Visualizer, Split Sandbox, Chain-480 Proofs & Dedicated /try OG",
      ok:
        adventureSrc.includes('data-testid="cyoa-seat-visualizer"') &&
        adventureSrc.includes('data-testid="cyoa-split-sandbox"') &&
        adventureSrc.includes('data-testid="cyoa-sandbox-breakdown"') &&
        adventureSrc.includes('data-testid="cyoa-live-proofs"') &&
        adventureSrc.includes("0xc0901cFD785c31DCB7c4f93620f46EAd11910222") &&
        adventureSrc.includes("0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe") &&
        tryOgSrc.includes("ImageResponse") &&
        tryOgSrc.includes("width: 1200") &&
        tryOgSrc.includes("height: 630") &&
        tryOgRouteSrc.includes("TryOpenGraphImage") &&
        tryLayoutSrc.includes("/api/og/try"),
    },
    {
      pillar: "3_confidence",
      name: "4-Checkpoint Confidence Meter, Zero-Wallet @peer Preview, Safe Prefill & Two-Way /create Bridge",
      ok:
        adventureSrc.includes('data-testid="cyoa-confidence-meter"') &&
        adventureSrc.includes('data-testid="cyoa-safe-promise"') &&
        adventureSrc.includes('data-testid="cyoa-prefill-peer"') &&
        adventureSrc.includes('data-testid="cyoa-check-peer-btn"') &&
        adventureSrc.includes('data-testid="cyoa-peer-trust-preview"') &&
        adventureSrc.includes('data-testid="cyoa-draft-scenario"') &&
        createFormSrc.includes('data-testid="create-practice-back-try"'),
    },
    {
      pillar: "4_feedback",
      name: "Gate-0 Airlock, Friction Topics, PR Eligibility Hint, Saved Receipts & Contribution Passport",
      ok:
        airlockSrc.includes("PROMPT_INJECTION_QUARANTINE") &&
        airlockSrc.includes("KEY_CUSTODY_BOUNDARY_DENY") &&
        ceRouteSrc.includes("extractTrustedClientIpKey") &&
        shieldSrc.includes("x-vercel-forwarded-for") &&
        shieldSrc.includes("normalizeClientIpToSubnet") &&
        adventureSrc.includes('data-testid="kaizen-topic-chips"') &&
        adventureSrc.includes('data-testid="kaizen-eligibility-hint"') &&
        adventureSrc.includes('data-testid="cyoa-saved-receipts"') &&
        hbsLabSrc.includes('data-testid="cyoa-copy-receipt-proof"'),
    },
    {
      pillar: "5_symbiotic_kaizen",
      name: "Symbiotic Hotspot Queue, HBS Pathfinder Lab, Shipped Loops Parity & Clean Patterns",
      ok:
        airlockSrc.includes("symbioticKaizenQueue") &&
        airlockSrc.includes("peerCheckedCount") &&
        airlockSrc.includes("hbsSimCount") &&
        airlockSrc.includes("KZ-SHIPPED-06") &&
        adventureSrc.includes("<HbsContributionLab") &&
        hbsLabSrc.includes('data-testid="cyoa-hbs-growth-lab"') &&
        hbsLabSrc.includes("deriveHbsProfile") &&
        hbsLabSrc.includes('data-testid="cyoa-contribution-lanes"') &&
        !/<svg[\s>]/i.test(hbsLabSrc) &&
        !/pattern="[^"]*\.-/i.test(adventureSrc) &&
        !/\$WLD|TBTS|\bloyalty perks\b/i.test(adventureSrc) &&
        !/\$WLD|TBTS|\bloyalty perks\b/i.test(hbsLabSrc),
    },
  ];

  const failed = checks.filter((c) => !c.ok);
  return {
    ok: failed.length === 0,
    mode: "offline-self-test",
    pillarsVerified: checks.filter((c) => c.ok).length,
    totalPillars: checks.length,
    immediateHbsPoints: 0,
    checks,
  };
}

async function probePage(url, expectedMarker) {
  const t0 = Date.now();
  const res = await fetch(url, {
    headers: { "user-agent": "TandaVPG-TryKaizen/1.0" },
    redirect: "follow",
  });
  const text = await res.text();
  const findings = [];
  if (res.status !== 200) findings.push(`HTTP ${res.status}`);
  if (expectedMarker && !text.includes(expectedMarker)) {
    findings.push(`Missing expected marker: ${expectedMarker}`);
  }
  if (/\$WLD|TBTS|\bloyalty perks\b/i.test(text)) {
    findings.push("SSOT banned vocabulary hit");
  }
  if (/pattern="[^"]*\.-/i.test(text)) {
    findings.push("HTML input pattern /v-flag hazard");
  }
  return {
    url,
    status: res.status,
    latencyMs: Date.now() - t0,
    bytes: text.length,
    findings,
  };
}

async function probeImage(url) {
  const t0 = Date.now();
  const res = await fetch(url, {
    headers: { "user-agent": "TandaVPG-TryKaizen/1.0" },
    redirect: "follow",
  });
  const buf = await res.arrayBuffer();
  const contentType = res.headers.get("content-type") || "";
  const findings = [];
  if (res.status !== 200) findings.push(`HTTP ${res.status}`);
  if (!contentType.includes("image/png")) findings.push(`Unexpected content-type: ${contentType || "none"}`);
  if (buf.byteLength < 1000) findings.push(`OG PNG suspiciously small (${buf.byteLength} bytes)`);
  return {
    url,
    status: res.status,
    latencyMs: Date.now() - t0,
    bytes: buf.byteLength,
    findings,
  };
}

async function runLiveAudit() {
  const offline = runOfflineAudit();
  const surfaces = await Promise.all([
    probePage(`${baseUrl}/try?invited=1`, "/api/og/try"),
    probeImage(`${baseUrl}/api/og/try`),
    probePage(`${baseUrl}/create?preset=micro`, "Create"),
    probePage(`${marketingBaseUrl}/`, "app.tandabill.world/try?invited=1"),
    probePage(`${webBaseUrl}/tandabill/`, "app.tandabill.world/try?invited=1"),
  ]);

  let digest = null;
  let digestError = null;
  try {
    const r = await fetch(`${baseUrl}/api/ce-kaizen`, {
      headers: { "user-agent": "TandaVPG-TryKaizen/1.0" },
    });
    if (!r.ok) {
      digestError = `HTTP ${r.status}`;
    } else {
      digest = await r.json();
    }
  } catch (err) {
    digestError = String(err?.message || err);
  }

  const surfaceErrors = surfaces.flatMap((s) => s.findings.map((f) => `${s.url}: ${f}`));
  return {
    ok: offline.ok && surfaceErrors.length === 0 && !digestError,
    mode: "live",
    offline,
    surfaces,
    digestSummary: digest
      ? {
          submissions: digest.totals?.submissions ?? 0,
          rescueTestedCount: digest.totals?.rescueTestedCount ?? 0,
          bossTestedCount: digest.totals?.bossTestedCount ?? 0,
          peerCheckedCount: digest.totals?.peerCheckedCount ?? 0,
          hbsSimCount: digest.totals?.hbsSimCount ?? 0,
          prEligibleCount: digest.totals?.prEligibleCount ?? 0,
          symbioticKaizenQueue: digest.symbioticKaizenQueue ?? [],
          shippedCount: Array.isArray(digest.shippedLoops) ? digest.shippedLoops.length : 0,
        }
      : null,
    digestError,
    immediateHbsPoints: 0,
  };
}

async function main() {
  const report = offlineSelfTest ? runOfflineAudit() : await runLiveAudit();
  if (isJson || offlineSelfTest) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `[VPG Try TandaBill Audit] ok=${report.ok} surfaces=${report.surfaces.length} submissions=${report.digestSummary?.submissions ?? "err"} hbsSims=${report.digestSummary?.hbsSimCount ?? "err"}`,
    );
    for (const s of report.surfaces) {
      console.log(`  - ${s.url}: HTTP ${s.status} (${s.latencyMs}ms) findings=${s.findings.length}`);
    }
    const queue = report.digestSummary?.symbioticKaizenQueue ?? [];
    console.log(`Symbiotic Kaizen Queue (${queue.length} hotspot(s)):`);
    for (const q of queue) {
      console.log(`  * [${q.key}] count=${q.frictionCount} -> ${q.targetAppSurface}: ${q.symbioticAction}`);
    }
  }
  if (!report.ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("vpg_try_kaizen_audit failed:", err);
  process.exit(1);
});

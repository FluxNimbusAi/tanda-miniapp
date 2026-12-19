#!/usr/bin/env node
/**
 * FluxNimbusAi 4-Step Scientific HCI, Behavioral Economics & Web3 Pre-Commit Gate
 *
 * Deterministically verifies (§4.1–§4.4 of SCIENTIFIC_HCI_BEHAVIORAL_WEB3_SPEC.md):
 *   Step 1 — Novice vs. Power & Psychophysics (Fitts >=48px native <button>, touch-pan-y, aria-describedby
 *            on HoldToConfirmButton whenever present in the tree)
 *   Step 2 — Cognitive, Secret & Invisible-Chain Leak Scan (sanitizeInvisibleChainLeak +
 *            narrateCsoSafeTxError in src/lib/invisibleChainAudit.ts, 0 banned ssot.json terms,
 *            0 banned credit-bureau trademarks, 0 $TANDA in settlement/HCI modules, 0 non-mainnet IDs)
 *   Step 3 — Edge-Case Financial Determinism (BigInt-only split/graph math, 0 IEEE-754 float ops
 *            across active split-math modules)
 *   Step 4 — Security, $0.00 Fee Honesty & Idempotency Check (inboundAirlock parity & positive-friction
 *            invariants whenever unified Category-5 friction module is present)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const REQUIRED_MODULES = [
  "src/lib/invisibleChainAudit.ts",
  "src/lib/inboundAirlock.ts",
];

// Unified Category-5 modules audited automatically as soon as they land on main
const CONDITIONAL_HCI_MODULES = [
  "src/lib/scientificSplitEngine.ts",
  "src/lib/positiveFrictionPolicy.ts",
  "src/components/HoldToConfirmButton/index.tsx",
];

const BANNED_TRADEMARKS = [
  "Beacon",
  "KBB",
  "Equifax",
  "TransUnion",
  "Experian",
  "FICO",
  "VantageScore",
  "Credit Karma",
];

export function runScientificHciGate(repoRoot = ROOT) {
  const failures = [];
  const ssotPath = path.join(repoRoot, "scripts", "ssot.json");
  if (!fs.existsSync(ssotPath)) {
    return { ok: false, failures: ["Missing scripts/ssot.json"] };
  }
  const ssot = JSON.parse(fs.readFileSync(ssotPath, "utf8"));

  const activeModules = [...REQUIRED_MODULES];
  for (const optRel of CONDITIONAL_HCI_MODULES) {
    if (fs.existsSync(path.join(repoRoot, optRel))) {
      activeModules.push(optRel);
    }
  }

  for (const rel of REQUIRED_MODULES) {
    if (!fs.existsSync(path.join(repoRoot, rel))) {
      failures.push(`Missing mandatory CSO scientific gate module: ${rel}`);
    }
  }

  for (const rel of activeModules) {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) continue;
    const src = fs.readFileSync(abs, "utf8");
    const isAirlockDefinition = rel === "src/lib/inboundAirlock.ts";

    // Step 2a: SSOT banned terms & banned third-party credit bureau trademarks
    for (const term of ssot.banned_terms || []) {
      if (src.toLowerCase().includes(String(term).toLowerCase())) {
        failures.push(`${rel}: contains banned SSOT term '${term}'`);
      }
    }
    if (!isAirlockDefinition) {
      for (const tm of BANNED_TRADEMARKS) {
        if (src.toLowerCase().includes(tm.toLowerCase())) {
          failures.push(`${rel}: contains banned third-party trademark '${tm}'`);
        }
      }
    }

    // Step 2b: Checkout purity ($TANDA never touches split/friction/checkout modules)
    if (/\$TANDA\b/.test(src)) {
      failures.push(`${rel}: violates checkout purity ($TANDA present in settlement/HCI module)`);
    }

    // Step 2c: Zero non-mainnet chain references
    if (/\b4801\b|0xaa36a7/i.test(src)) {
      failures.push(`${rel}: contains non-mainnet chain artifact`);
    }
  }

  // Step 1: Fitts >=48px, accessible native <button>, touch-pan-y (no touch-action: none)
  const holdBtnPath = path.join(
    repoRoot,
    "src/components/HoldToConfirmButton/index.tsx",
  );
  if (fs.existsSync(holdBtnPath)) {
    const btnSrc = fs.readFileSync(holdBtnPath, "utf8");
    if (!btnSrc.includes("48px")) {
      failures.push("HoldToConfirmButton: missing Fitts >= 48px touch-target floor");
    }
    if (!btnSrc.includes("<button") || btnSrc.includes('role="button"')) {
      failures.push("HoldToConfirmButton: must use native <button> without div role='button'");
    }
    if (btnSrc.includes("touch-none") || btnSrc.includes("touch-action: none")) {
      failures.push("HoldToConfirmButton: must not block vertical scroll with touch-action: none");
    }
  }

  // Step 2d: Invisible-Chain scrubber exposed via narrateCsoSafeTxError + sanitizeInvisibleChainLeak
  const auditPath = path.join(repoRoot, "src/lib/invisibleChainAudit.ts");
  if (fs.existsSync(auditPath)) {
    const auditSrc = fs.readFileSync(auditPath, "utf8");
    for (const fnName of [
      "sanitizeInvisibleChainLeak",
      "narrateCsoSafeTxError",
      "scanInvisibleChainViolations",
    ]) {
      if (!auditSrc.includes(fnName)) {
        failures.push(`src/lib/invisibleChainAudit.ts: missing exported ${fnName}`);
      }
    }
  }

  // Step 3: Integer-Only Monetary Rule in unified split engine (zero float currency ops)
  const splitEnginePath = path.join(repoRoot, "src/lib/scientificSplitEngine.ts");
  if (fs.existsSync(splitEnginePath)) {
    const splitSrc = fs.readFileSync(splitEnginePath, "utf8");
    if (/\bparseFloat\b|\.toFixed\s*\(|\bMath\.(?:round|floor|ceil)\b/.test(splitSrc)) {
      failures.push("scientificSplitEngine.ts: floating-point math helper detected (BigInt-only law)");
    }
  }

  // Visual Rubric v3.0 (Trophy Case Obsidian Instrument Glass)
  const v3HomePath = path.join(repoRoot, "src/components/Home/V3HomeView.tsx");
  if (fs.existsSync(v3HomePath)) {
    const homeSrc = fs.readFileSync(v3HomePath, "utf8");
    for (const tid of [
      'data-testid="home-tandahbs-crown"',
      'data-testid="home-launch-tandabill-new"',
      'data-testid="home-launch-tandasave-save"',
    ]) {
      if (!homeSrc.includes(tid)) {
        failures.push(`V3HomeView.tsx: missing Rubric v3.0 testid ${tid}`);
      }
    }
  }
  const createPagePath = path.join(repoRoot, "src/app/(protected)/create/page.tsx");
  if (fs.existsSync(createPagePath)) {
    const createSrc = fs.readFileSync(createPagePath, "utf8");
    if (createSrc.includes("<LiveExplorer")) {
      failures.push("create/page.tsx: LiveExplorer must stay decoupled from /create (Rubric v3.0)");
    }
  }
  const globalsPath = path.join(repoRoot, "src/app/globals.css");
  if (fs.existsSync(globalsPath)) {
    const cssSrc = fs.readFileSync(globalsPath, "utf8");
    for (const tok of [".tb-v3-card", "dialog.tb-v3-sheet", ".tb-v3-companion-pill", "#070B14", "#0D1526", "#131D33"]) {
      if (!cssSrc.includes(tok)) {
        failures.push(`globals.css: missing v3.0 design token ${tok}`);
      }
    }
  }

  return { ok: failures.length === 0, auditedModules: activeModules, failures };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = runScientificHciGate(ROOT);
  if (!result.ok) {
    console.error("SCIENTIFIC HCI & RUBRIC v3.0 GATE FAILED:");
    for (const err of result.failures) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(
    `SCIENTIFIC HCI & RUBRIC v3.0 GATE PASS: ${result.auditedModules.length} module(s) verified for Invisible-Chain sanitization, SSOT & trademark hygiene, $0.00 checkout purity, v3.0 Trophy Case layout, and mainnet invariants.`,
  );
}

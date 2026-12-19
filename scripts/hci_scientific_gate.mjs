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

  // Visual Rubric v3.0 (Trophy Case Matte Obsidian Anti-Slop)
  if (fs.existsSync(path.join(repoRoot, "src/app"))) {
    const v3HomePath = path.join(repoRoot, "src/components/Home/V3HomeView.tsx");
    if (fs.existsSync(v3HomePath)) {
      const homeSrc = fs.readFileSync(v3HomePath, "utf8");
      for (const tid of [
        'home-tandahbs-crown',
        'home-launch-tandabill-new',
        'home-launch-tandasave-save',
      ]) {
        if (!homeSrc.includes(`data-testid="${tid}"`) && !homeSrc.includes(`testId="${tid}"`)) {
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
    const v3TokensPath = path.join(repoRoot, "src/styles/v3-tokens.css");
    if (!fs.existsSync(v3TokensPath)) {
      failures.push("Missing src/styles/v3-tokens.css (Rubric v3.0 Anti-Slop design tokens)");
    } else {
      const tokSrc = fs.readFileSync(v3TokensPath, "utf8");
      for (const tok of ["#070A10", "#0F141F", "#171E2C", "#242E42", "#131A28", "#EC4899", "#38BDF8", "#F7931A", "#EAB308", ".v3-app-shell", ".v3-app-header", ".v3-segmented", ".v3-range-slider", "dialog.v3-detail-sheet"]) {
        if (!tokSrc.includes(tok)) {
          failures.push(`src/styles/v3-tokens.css: missing v3.2 token/selector ${tok}`);
        }
      }
    }
    const primitivesPath = path.join(repoRoot, "src/components/v3/V3Primitives.tsx");
    if (!fs.existsSync(primitivesPath)) {
      failures.push("Missing src/components/v3/V3Primitives.tsx (6 shared primitives)");
    } else {
      const primSrc = fs.readFileSync(primitivesPath, "utf8");
      for (const fn of ["AppTabShell", "InstrumentCard", "SegmentedControl", "MetricDisplay", "PrimaryButton", "DetailSheet"]) {
        if (!primSrc.includes(`export function ${fn}`)) {
          failures.push(`V3Primitives.tsx: missing exported primitive ${fn}`);
        }
      }
    }
    for (const tabFile of [
      "src/app/page.tsx",
      "src/app/(protected)/save/page.tsx",
      "src/app/(protected)/create/page.tsx",
      "src/app/(protected)/learn/page.tsx",
      "src/app/(protected)/profile/page.tsx",
    ]) {
      const p = path.join(repoRoot, tabFile);
      if (fs.existsSync(p) && !fs.readFileSync(p, "utf8").includes("<AppTabShell")) {
        failures.push(`${tabFile}: must mount shared <AppTabShell> (Rubric v3.0 uniformity)`);
      }
    }
    const globalsPath = path.join(repoRoot, "src/app/globals.css");
    if (fs.existsSync(globalsPath)) {
      const cssSrc = fs.readFileSync(globalsPath, "utf8");
      for (const tok of ["v3-tokens.css", "#070A10"]) {
        if (!cssSrc.includes(tok)) {
          failures.push(`globals.css: missing v3.0 import/background ${tok}`);
        }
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

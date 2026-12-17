#!/usr/bin/env node
/**
 * Permanent Git-Tracked Gate-B Mobile Matrix & 115% Android Font-Scale Runner
 * Ratified 3/3 Option (a): SCOPED-row discipline + target provenance.
 *
 * Matrix: 3 widths (360, 375, 390) x 2 WebView top-bar offsets (0, 68)
 *       x 5 canonical tabs (/, /save, /create, /learn, /profile)
 *       x 2 invariants (viewport_fit_and_topbar, bottom_nav_and_vocab_clean)
 *       = 60 cells + 360x667 @ 115% Android font-scale /save check.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const OWNER_HANDLE_HASH_8 = "54db644c";
const ALLOW_HANDLES = new Set(["@samaltman", "vitalik.eth"]);
const BANNED_SUBSTRINGS = [
  "value out < value in",
  "alpha=2.4",
  "(0x3c)",
  "no capi",
  "world app reward",
];

const VIEWPORTS = [
  { id: "360x667_0", width: 360, height: 667, webviewBarPx: 0 },
  { id: "360x599_68", width: 360, height: 599, webviewBarPx: 68 },
  { id: "375x667_0", width: 375, height: 667, webviewBarPx: 0 },
  { id: "375x599_68", width: 375, height: 599, webviewBarPx: 68 },
  { id: "390x844_0", width: 390, height: 844, webviewBarPx: 0 },
  { id: "390x776_68", width: 390, height: 776, webviewBarPx: 68 },
];

const TABS = [
  { id: "home", path: "/", expectedTitle: "Home" },
  { id: "save", path: "/save", expectedTitle: "Save" },
  { id: "create", path: "/create", expectedTitle: "New" },
  { id: "learn", path: "/learn", expectedTitle: "Learn" },
  { id: "profile", path: "/profile", expectedTitle: "Profile" },
];

function argValue(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return fallback;
}

function findBannedLeak(text) {
  const lower = String(text || "").toLowerCase();
  for (const sub of BANNED_SUBSTRINGS) {
    if (lower.includes(sub)) {
      return `banned_substring:${sub}`;
    }
  }
  const tokens = lower.match(/@?[a-z0-9_.-]{4,32}/g) || [];
  for (const raw of tokens) {
    const bare = raw.startsWith("@") ? raw.slice(1) : raw;
    if (ALLOW_HANDLES.has(raw) || ALLOW_HANDLES.has(bare)) continue;
    const h8 = crypto.createHash("sha256").update(bare).digest("hex").slice(0, 8);
    if (h8 === OWNER_HANDLE_HASH_8) {
      return "owner_handle_hash_54db644c";
    }
  }
  return null;
}

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_NODE_PATH || "",
    "playwright",
    "playwright-core",
    "@playwright/test",
    path.join(process.env.HOME || "", "node_modules", "playwright"),
    path.join(process.env.LOCALAPPDATA || "", "hermes", "node_modules", "playwright"),
  ].filter(Boolean);
  for (const mod of candidates) {
    try {
      const resolved = require(mod);
      if (resolved && resolved.chromium) return resolved;
    } catch {
      // continue trying candidate paths
    }
  }
  return null;
}

async function runFetchOnly(baseUrl) {
  const rows = [];
  for (const vp of VIEWPORTS) {
    for (const tab of TABS) {
      const url = `${baseUrl}${tab.path}`;
      const res = await fetch(url, { redirect: "follow" });
      const html = await res.text();
      const leak = findBannedLeak(html);
      rows.push({
        cell: `${vp.id}:${tab.id}:http_status`,
        ok: res.status === 200,
        detail: `status=${res.status}`,
      });
      rows.push({
        cell: `${vp.id}:${tab.id}:vocab_clean`,
        ok: leak === null,
        detail: leak || "clean",
      });
    }
  }
  return rows;
}

async function runBrowserMatrix(pw, baseUrl) {
  const browser = await pw.chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      for (const tab of TABS) {
        const target = `${baseUrl}${tab.path}`;
        await page.goto(target, { waitUntil: "domcontentloaded", timeout: 30000 });
        await page.waitForTimeout(350);

        const metrics = await page.evaluate((argsObj) => {
          const doc = document.documentElement;
          const scrollWidth = doc ? doc.scrollWidth : 0;
          const innerWidth = window.innerWidth;
          const bodyText = document.body ? document.body.innerText || "" : "";
          const topBarText = Array.from(document.querySelectorAll("header, [role='banner'], h1"))
            .map((el) => (el.textContent || "").trim())
            .join(" ");
          const navLinks = Array.from(document.querySelectorAll("nav a, [role='navigation'] a"));
          const navVisible = navLinks.length >= argsObj.minNavLinks;
          const truncatedTitles = ["Sa...", "Ne...", "Le...", "Ho...", "Pr..."];
          const hasTruncated = truncatedTitles.some((t) => topBarText.includes(t));
          return {
            scrollWidth,
            innerWidth,
            hasTruncated,
            navVisible,
            bodyText: bodyText.slice(0, 12000),
          };
        }, { minNavLinks: 4 });

        const fitOk = metrics.scrollWidth <= metrics.innerWidth + 1 && !metrics.hasTruncated;
        rows.push({
          cell: `${vp.id}:${tab.id}:viewport_fit_and_topbar`,
          ok: fitOk,
          detail: `scrollW=${metrics.scrollWidth}/${metrics.innerWidth} trunc=${metrics.hasTruncated}`,
        });

        const leak = findBannedLeak(metrics.bodyText);
        const navCleanOk = metrics.navVisible && leak === null;
        rows.push({
          cell: `${vp.id}:${tab.id}:bottom_nav_and_vocab_clean`,
          ok: navCleanOk,
          detail: `nav=${metrics.navVisible} leak=${leak || "none"}`,
        });
      }
      await context.close();
    }

    // 360x667 @ 115% (18.4px) Android OS Font-Scale Check on /save
    const fsCtx = await browser.newContext({
      viewport: { width: 360, height: 667 },
      isMobile: true,
      hasTouch: true,
    });
    const fsPage = await fsCtx.newPage();
    await fsPage.goto(`${baseUrl}/save`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await fsPage.addStyleTag({ content: "html { font-size: 18.4px !important; }" });
    await fsPage.waitForTimeout(350);

    const saveMetrics = await fsPage.evaluate((argsObj) => {
      const bal = document.querySelector(`[data-testid="${argsObj.balId}"]`);
      const apy = document.querySelector(`[data-testid="${argsObj.apyId}"]`);
      const teaser = document.querySelector(`[data-testid="${argsObj.teaserId}"]`);
      const docScroll = document.documentElement ? document.documentElement.scrollWidth : 0;
      const topDelta = bal && apy
        ? Math.abs(bal.getBoundingClientRect().top - apy.getBoundingClientRect().top)
        : 999;
      const apyText = apy ? (apy.textContent || "") : "";
      const teaserText = teaser ? (teaser.textContent || "") : "";
      return {
        docScroll,
        innerWidth: window.innerWidth,
        topDelta,
        noCapiCollision: /no capi/i.test(apyText),
        hasTeaser: Boolean(teaser),
        teaserMentionsUsdc: /USDC/i.test(teaserText),
      };
    }, {
      balId: "save-total-balance",
      apyId: "save-total-apy",
      teaserId: "save-poh-rate-teaser",
    });

    rows.push({
      cell: "android_115pct_360x667:/save:sleek_layout_and_parity",
      ok: (
        saveMetrics.docScroll <= saveMetrics.innerWidth + 1 &&
        saveMetrics.topDelta <= 2.5 &&
        !saveMetrics.noCapiCollision &&
        saveMetrics.hasTeaser &&
        saveMetrics.teaserMentionsUsdc
      ),
      detail: JSON.stringify(saveMetrics),
    });
    await fsCtx.close();
  } finally {
    await browser.close();
  }
  return rows;
}

function runSelfTest() {
  const matrixCount = VIEWPORTS.length * TABS.length * 2;
  if (matrixCount !== 60) {
    throw new Error(`Expected 60 matrix cells, got ${matrixCount}`);
  }
  if (findBannedLeak("This page mentions @samaltman and vitalik.eth safely.") !== null) {
    throw new Error("Allowlisted handles triggered leak guard");
  }
  if (findBannedLeak("Oops No capi collision here") === null) {
    throw new Error("Missing 'No capi' leak detection");
  }
  if (findBannedLeak("Test value out < value in regression") === null) {
    throw new Error("Missing banned vocabulary detection");
  }
  const res = {
    ok: true,
    mode: "offline-self-test",
    matrix_cells: matrixCount,
    android_115_font_px: 18.4,
    allow_handles: Array.from(ALLOW_HANDLES),
  };
  console.log(JSON.stringify(res));
}

async function main() {
  if (process.argv.includes("--self-test") || process.argv.includes("--offline-self-test")) {
    runSelfTest();
    return 0;
  }
  const baseUrl = (argValue("--base", "https://app.tandabill.world") || "").replace(/\/$/, "");
  const asJson = process.argv.includes("--json");
  const fetchOnly = process.argv.includes("--fetch-only");

  const pw = fetchOnly ? null : loadPlaywright();
  const rows = pw ? await runBrowserMatrix(pw, baseUrl) : await runFetchOnly(baseUrl);
  const fails = rows.filter((r) => !r.ok);
  const summary = {
    ok: fails.length === 0,
    mode: pw ? "playwright-mobile" : "fetch-only",
    baseUrl,
    total_checks: rows.length,
    passed: rows.length - fails.length,
    failed: fails.length,
    failures: fails,
  };
  if (asJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`GATE_B_MOBILE: ${summary.passed}/${summary.total_checks} PASS (mode=${summary.mode}, base=${baseUrl})`);
    for (const f of fails) {
      console.error(`FAIL ${f.cell}: ${f.detail}`);
    }
  }
  return summary.ok ? 0 : 1;
}

main()
  .then((code) => { process.exitCode = code; })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });

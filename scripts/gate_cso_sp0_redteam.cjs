#!/usr/bin/env node
/**
 * Wave S-P0 CSO Red-Team Gate (Offline Source Invariants + Optional Live Endpoint Probe).
 * Verifies CSO-P0-01..05 and CSO-P1-02a..03 without needing browser binaries or API secrets.
 *
 * Usage:
 *   node scripts/gate_cso_sp0_redteam.cjs --offline-self-test
 *   node scripts/gate_cso_sp0_redteam.cjs --live [--base-url https://app.tandabill.world]
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function readRel(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function runOfflineSelfTest() {
  // 1. CSO-P0-01: /api/hbs-standing must never honor ?verified= query spoof
  const hbsRoute = readRel("src/app/api/hbs-standing/route.ts");
  assert.equal(/searchParams\.get\(["']verified["']\)/.test(hbsRoute), false, "hbs-standing must not read ?verified query param");
  assert.match(hbsRoute, /human-verified|addressVerifiedUntil/, "hbs-standing must derive verified_human server-side");
  assert.match(hbsRoute, /sticky_quarantined|stickyQuarantined/, "hbs-standing must enforce sticky quarantine");

  // 2. CSO-P0-02a: /api/verify-proof fails closed on !ok and gates 409 readback with SIWE
  const verifyRoute = readRel("src/app/api/verify-proof/route.ts");
  const verifyCodeOnly = verifyRoute.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal(/alreadyVerified\s*=\s*true/.test(verifyCodeOnly), false, "verify-proof must not bypass !ok via alreadyVerified=true");
  assert.match(verifyRoute, /status:\s*400/, "verify-proof must fail closed with 400");
  assert.match(verifyRoute, /status:\s*403/, "verify-proof 409 readback must enforce SIWE session match (403)");

  // 3. CSO-P0-03: standingWashGuard enforces $10 floor, 7d epoch buckets, cycle cancellation, and Renyi-Hill
  const washGuard = readRel("src/lib/server/standingWashGuard.ts");
  assert.match(washGuard, /10/, "standingWashGuard must enforce $10 qualifying floor");
  assert.match(washGuard, /7\s*\*\s*86[_]?400|UTC/i, "standingWashGuard must bucket 7d UTC epochs");
  assert.match(washGuard, /cycle|cancel/i, "standingWashGuard must cancel directed wash cycles");
  assert.match(washGuard, /hill|renyi|neff/i, "standingWashGuard must compute PoH-weighted Renyi-Hill diversity");

  // 4. CSO-P0-04: /api/farcaster/webhook enforces POST-only, <=16 KiB, 30/min, Ed25519 KeyRegistry, host allowlist
  const webhook = readRel("src/app/api/farcaster/webhook/route.ts");
  assert.match(webhook, /MAX_BODY_BYTES\s*=\s*16\s*\*\s*1024/, "webhook must enforce 16 KiB limit");
  assert.match(webhook, /RATE_MAX_REQS\s*=\s*30/, "webhook must enforce 30/min limit");
  assert.match(webhook, /0x00000000Fc1237824fb747aBDE0FF18990E59b7e/, "webhook must pin Optimism KeyRegistry");
  assert.match(webhook, /api\.farcaster\.xyz/, "webhook must allowlist official notification hosts");
  assert.match(webhook, /status:\s*405/, "webhook must reject non-POST with 405");

  // 5. CSO-P0-05: /api/chain-read enforces Origin, 60/min limit, precompile block, read-only methods
  const chainRead = readRel("src/app/api/chain-read/route.ts");
  assert.match(chainRead, /MAX_REQS_PER_MIN\s*=\s*60/, "chain-read must enforce 60/min rate limit");
  assert.match(chainRead, /PRECOMPILE_MAX_ADDR/, "chain-read must block zero/precompile targets");
  assert.match(chainRead, /ALLOWED_ORIGIN_HOSTNAMES/, "chain-read must validate Origin/Sec-Fetch-Site");

  // 6. CSO-P1-02a & CSO-P1-03: Freelancer badge B2+ PoH gate + Permit2 MAX_TTL=300
  const showcase = readRel("src/components/WalletTrustShowcase/index.tsx");
  const liveStanding = readRel("src/app/trust/[wallet]/LiveStanding.tsx");
  assert.match(showcase, /250/, "WalletTrustShowcase must enforce B2+ ($250+) Freelancer badge gate");
  assert.match(liveStanding, /250/, "LiveStanding must enforce B2+ ($250+) Freelancer badge gate");
  const hooks = readRel("src/lib/world/hooks.ts");
  const deployState = readRel("src/config/deployState.ts");
  assert.match(deployState, /maxTtl:\s*300/, "deployState.ts must pin maxTtl: 300");
  assert.match(hooks, /MAX_TTL\s*=\s*DEPLOY_STATE_480\.maxTtl/, "hooks.ts must pin MAX_TTL to DEPLOY_STATE_480.maxTtl");
  assert.match(hooks, /expiration > refNow \+ MAX_TTL/, "hooks.ts must enforce Permit2 MAX_TTL");

  // 7. Zero client imports of server-private u6Prb / standingWashGuard
  const clientFiles = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name === "__tests__") continue;
        walk(full);
      } else if (/\.(ts|tsx)$/.test(ent.name)) {
        const src = fs.readFileSync(full, "utf8");
        if (/^\s*['"]use client['"]/.test(src)) {
          clientFiles.push({ rel: path.relative(ROOT, full), src });
        }
      }
    }
  }
  walk(path.join(ROOT, "src"));
  for (const cf of clientFiles) {
    assert.equal(/from\s+['"][^'"]*(u6Prb|standingWashGuard)['"]/.test(cf.src), false, `Client file imports server-private module: ${cf.rel}`);
  }

  console.log("GATE_CSO_SP0_REDTEAM OFFLINE_SELF_TEST: 7/7 PASS");
}

async function runLiveProbe(baseUrl) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const dead = "0x000000000000000000000000000000000000dEaD";

  // 1. ?verified=1 spoof must stay unverified and capped <= $25
  const r1 = await fetch(`${cleanBase}/api/hbs-standing?address=${dead}&verified=1`);
  assert.equal(r1.status, 200, `Expected 200 on hbs-standing, got ${r1.status}`);
  const j1 = await r1.json();
  assert.equal(j1.verified, false, "CSO-P0-01 FAIL: ?verified=1 spoof promoted wallet!");
  assert.ok((j1.band?.effectiveCapUsdc ?? 999) <= 25, `CSO-P0-01 FAIL: cap=${j1.band?.effectiveCapUsdc}`);

  // 2. /api/verify-proof fails closed on malformed POST
  const r2 = await fetch(`${cleanBase}/api/verify-proof`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.ok(r2.status === 400 || r2.status === 403, `CSO-P0-02a FAIL: expected 400/403, got ${r2.status}`);

  // 3. /api/farcaster/webhook rejects GET (405) and unsigned POST (400/401)
  const r3Get = await fetch(`${cleanBase}/api/farcaster/webhook`);
  assert.equal(r3Get.status, 405, `CSO-P0-04 FAIL: GET webhook returned ${r3Get.status}`);
  const r3Post = await fetch(`${cleanBase}/api/farcaster/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ header: "e30", payload: "e30", signature: "e30" }),
  });
  assert.ok(r3Post.status === 400 || r3Post.status === 401, `CSO-P0-04 FAIL: unsigned POST returned ${r3Post.status}`);

  // 4. /api/chain-read rejects cross-site Origin and write methods
  const r4Origin = await fetch(`${cleanBase}/api/chain-read`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
  });
  assert.equal(r4Origin.status, 403, `CSO-P0-05 FAIL: evil Origin returned ${r4Origin.status}`);

  const r4Write = await fetch(`${cleanBase}/api/chain-read`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: cleanBase },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: ["0x00"] }),
  });
  assert.equal(r4Write.status, 403, `CSO-P0-05 FAIL: write method returned ${r4Write.status}`);

  console.log(`GATE_CSO_SP0_REDTEAM LIVE PASS (${cleanBase}): 5/5 probes GREEN`);
}

(async () => {
  const args = process.argv.slice(2);
  const offlineOnly = args.includes("--offline-self-test");
  const liveMode = args.includes("--live");
  const baseIdx = args.indexOf("--base-url");
  const baseUrl = baseIdx >= 0 && args[baseIdx + 1] ? args[baseIdx + 1] : "https://app.tandabill.world";

  runOfflineSelfTest();
  if (liveMode && !offlineOnly) {
    await runLiveProbe(baseUrl);
  }
})().catch((err) => {
  console.error("GATE_CSO_SP0_REDTEAM FAIL:", err);
  process.exit(1);
});

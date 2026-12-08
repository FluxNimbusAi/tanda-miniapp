#!/usr/bin/env node
/**
 * Cost-Smart 10min QCFix Round-Robin Spot-Check Runner (5m QC + 5m Fix offer).
 * Zero paid LLM calls: runs HTTP/DOM/SSOT checks + World Chain 480 RPC probes,
 * rotating across TandaBill + FluxNimbusAi surfaces on 10-minute slots.
 */

const SURFACES = [
  { id: "home", path: "/", app: "miniapp" },
  { id: "try-arcade", path: "/try", app: "miniapp" },
  { id: "bills-steward", path: "/bills", app: "miniapp" },
  { id: "proofs-explorer", path: "/proofs", app: "miniapp" },
  { id: "create-flow", path: "/create", app: "miniapp" },
  { id: "profile-hbs", path: "/profile", app: "miniapp" },
  { id: "web-rewards", path: "/tandabill/rewards/", app: "web" },
  { id: "web-trust", path: "/tandabill/trust/", app: "web" },
];

const ROSTER = ["Flux", "Xixi", "Harley", "Aeye", "Nimbus", "V3Guru"];
const RPC_480 = "https://worldchain-mainnet.g.alchemy.com/public";

const OPEN_BILL_PROBES = [
  {
    address: "0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f",
    kind: "executeSettlement",
    label: "Confirmed 0.20 USDC circle ready for executeSettlement(0)",
  },
  {
    address: "0xcdcf3689dcd5ec478967a757e48945f38ae2d733",
    kind: "refundExpired",
    label: "Escrowed 0.05 USDC >72h ready for 100% rescue refund",
  },
  {
    address: "0x409553ad09660a2b500be7bef563158e0d714f7f",
    kind: "closeRouterDraft",
    label: "Expired $0.00 router draft closeable on-chain",
  },
];

function argValue(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return fallback;
}

const isJson = process.argv.includes("--json");
const offlineSelfTest = process.argv.includes("--offline-self-test");
const baseUrl = (argValue("--base", "https://app.tandabill.world") || "").replace(/\/$/, "");
const webBaseUrl = (argValue("--web-base", "https://fluxnimbusai.com") || "").replace(/\/$/, "");
const slotArg = argValue("--slot", null);

function computeOffer(nowMs = Date.now(), slotOverride = null) {
  const slot =
    slotOverride !== null && /^\d+$/.test(String(slotOverride))
      ? Number.parseInt(String(slotOverride), 10)
      : Math.floor(nowMs / 600_000);
  const surface = SURFACES[slot % SURFACES.length];
  const qcIdx = (slot * 5) % ROSTER.length;
  const fixIdx = (qcIdx + 1) % ROSTER.length;
  const verifierIdx = (qcIdx + 2) % ROSTER.length;
  return {
    offerId: `QCFIX-${slot}-${surface.id.toUpperCase()}`,
    slotIndex: slot,
    qcAgent: ROSTER[qcIdx],
    fixAgent: ROSTER[fixIdx],
    verifierAgent: ROSTER[verifierIdx],
    surface,
    targetUrl: (surface.app === "web" ? webBaseUrl : baseUrl) + surface.path,
  };
}

async function probeSurface(url) {
  const t0 = Date.now();
  const res = await fetch(url, {
    headers: { "user-agent": "TandaSwarm-10minQCFix/1.0" },
    redirect: "follow",
  });
  const html = await res.text();
  const latencyMs = Date.now() - t0;
  const findings = [];

  if (res.status !== 200) findings.push(`HTTP status ${res.status}`);
  if (/\$WLD|TBTS|\bloyalty perks\b|\bstreaks\b/i.test(html)) {
    findings.push("Banned vocabulary hit in rendered HTML");
  }
  if (/pattern="[^"]*\.-/i.test(html)) {
    findings.push("Unescaped hyphen in HTML input pattern (/v-flag hazard)");
  }
  if (/Application error: a client-side exception/i.test(html)) {
    findings.push("Next.js client exception shell rendered");
  }
  return {
    url,
    status: res.status,
    latencyMs,
    bytes: html.length,
    findings,
  };
}

async function checkChain480OpenBills() {
  const actionable = [];
  for (const bill of OPEN_BILL_PROBES) {
    try {
      const r = await fetch(`${baseUrl}/api/bill-status?bill=${bill.address}`, {
        headers: { "user-agent": "TandaSwarm-10minQCFix/1.0" },
      });
      if (!r.ok) {
        actionable.push({ ...bill, state: "probe_http_" + r.status });
        continue;
      }
      const st = await r.json();
      if (!st.settled && !st.refunded) {
        actionable.push({
          ...bill,
          state: st.executable ? "executable" : st.state || "open",
          amountUnits: st.amount_units ?? "0",
          committedUnits: st.committed_units ?? "0",
        });
      }
    } catch (err) {
      actionable.push({ ...bill, state: "probe_err:" + String(err?.message || err) });
    }
  }
  return actionable;
}

async function main() {
  const offer = computeOffer(Date.now(), slotArg);

  if (offlineSelfTest) {
    const sample1 = computeOffer(0, 0);
    const sample2 = computeOffer(0, 1);
    if (sample1.surface.id === sample2.surface.id || !sample1.offerId.startsWith("QCFIX-0-")) {
      console.error("OFFLINE SELF-TEST FAIL");
      process.exit(1);
    }
    const out = {
      ok: true,
      mode: "offline-self-test",
      offer,
      nextOffer: sample2,
      costPolicy: "local_zero_burn_first_escalate_on_defect_only",
      immediateHeartbeatHbsPoints: 0,
      rpc480Configured: RPC_480,
    };
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  const surfaceCheck = await probeSurface(offer.targetUrl);
  const openStewardshipQueue = await checkChain480OpenBills();
  const escalateFixSprint = surfaceCheck.findings.length > 0;

  const result = {
    ok: surfaceCheck.status === 200 && surfaceCheck.findings.length === 0,
    offer,
    surfaceCheck,
    openStewardshipQueue,
    escalateFixSprint,
    immediateHeartbeatHbsPoints: 0,
  };

  if (isJson) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `[10min QCFix] ${offer.offerId} | QC(5m)=${offer.qcAgent} Fix(5m)=${offer.fixAgent} Verify=${offer.verifierAgent}`,
    );
    console.log(
      `Surface: ${surfaceCheck.url} -> HTTP ${surfaceCheck.status} (${surfaceCheck.latencyMs}ms, ${surfaceCheck.bytes} bytes) | findings=${surfaceCheck.findings.length}`,
    );
    console.log(
      `Escalate 5m Fix Sprint: ${escalateFixSprint ? "YES — DEFECT CAPTURED" : "NO ($0 cloud spend; clean check = 0 raw ping pts)"}`,
    );
    console.log(`Chain-480 Stewardship Closeout Queue (${openStewardshipQueue.length} open):`);
    for (const item of openStewardshipQueue) {
      console.log(`  - ${item.address} [${item.state}] ${item.label}`);
    }
  }
}

main().catch((err) => {
  console.error("qcfix_spotcheck failed:", err);
  process.exit(1);
});

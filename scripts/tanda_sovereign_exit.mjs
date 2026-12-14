#!/usr/bin/env node
/**
 * TandaBill Standalone Sovereign Exit & Audit CLI (Zero external deps / Zero server trust).
 *
 * Works completely offline from TandaBill/Next.js servers — connects straight to
 * World Chain (480) public RPC via Multicall3 (0xcA11bde05977b3631167028862bE2a173976CA11)
 * with sequential eth_call fallback and prints unsigned calldata + copy-paste `cast send`
 * commands for:
 *   1) Morpho Re7 USDC & WLD ERC-4626 liquid redeem (plus honest Queued remainder)
 *   2) Settled bill seat claim()
 *   3) >=72h expired bill refundExpired() (plus live <72h maturation countdown)
 *   4) Permit2 AllowanceTransfer lockdown((token,spender)[]) (separated from legacy ERC-20)
 *
 * Trust Gate: NONE (EXIT_TRUST_GATE_EXEMPT = true; zero HBS/World ID gate on exit).
 * Keys: NEVER asks for, reads, or signs with private keys.
 */

const WORLD_CHAIN_ID = 480;
const DEFAULT_RPCS = [
  "https://worldchain-mainnet.g.alchemy.com/public",
  "https://worldchain.drpc.org",
  "https://worldchain-mainnet.gateway.tenderly.co",
];

const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const TANDA_ROUTER_480 = "0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6";
const TANDA_FACTORY_480 = "0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691";

const USDC_480 = "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1";
const WLD_480 = "0x2cFc85d8E48F8EAB294be644d9E25C3030863003";
const RE7_USDC_VAULT = "0xb1E80387EbE53Ff75a89736097D34dC8D9E9045B";
const RE7_WLD_VAULT = "0x348831b46876d3dF2Db98BdEc5E3B4083329Ab9f";

// Verified keccak256 4-byte selectors (viem toFunctionSelector parity)
const SEL = {
  aggregate3: "0x82ad56cb", // aggregate3((address,bool,bytes)[])
  balanceOf: "0x70a08231", // balanceOf(address)
  allowance: "0xdd62ed3e", // allowance(address,address)
  approve: "0x095ea7b3", // approve(address,uint256)
  convertToAssets: "0x07a2d13a", // convertToAssets(uint256)
  maxRedeem: "0xd905777e", // maxRedeem(address)
  maxWithdraw: "0xce96cb77", // maxWithdraw(address)
  redeem: "0xba087652", // redeem(uint256,address,address)
  permit2Allowance: "0x927da105", // allowance(address,address,address)
  permit2Lockdown: "0xcc53287f", // lockdown((address,address)[])
  router: "0xf887ea40", // router()
  token: "0xfc0c546a", // token()
  escrowBalance: "0xe11e1b0c", // escrowBalance()
  activeSeatCount: "0x0d9461ba", // activeSeatCount()
  settlementInitiated: "0x29fd37b7", // settlementInitiated()
  expiresAt: "0x8622a689", // expiresAt()
  maxHold: "0xd40a9c4f", // MAX_HOLD()
  seats: "0x3b33c702", // seats(uint256)
  settlements: "0x08df7dc8", // settlements(uint256)
  routerClaim: "0xaad3ec96", // claim(address,uint256)
  routerRefundExpired: "0x7cb03519", // refundExpired(address)
  cloneClaimSettlement: "0x7b4d9405", // claimSettlement(uint256)
  cloneRefundExpired: "0xfd0661c4", // refundExpired()
};

function printHelp() {
  console.log(`TandaBill Standalone Sovereign Exit CLI (Chain 480)
Usage:
  node scripts/tanda_sovereign_exit.mjs --wallet 0xYourAddress [options]

Options:
  --wallet <address>         Required user wallet address (read-only)
  --bills <a,b,...>          Comma-separated TandaBill clone addresses to scan
  --rpc <url>                Custom World Chain RPC URL
  --include-legacy-erc20     Include ERC-20 approve(spender, 0) calldata in output
  --include-multicall3       Include Safe delegatecall Multicall3.aggregate3 calldata
  --json                     Emit machine-readable JSON output
  --help, -h                 Show this help message
`);
}

function parseArgs(argv) {
  const out = {
    wallet: "",
    bills: [],
    rpc: "",
    includeLegacyErc20: false,
    includeMulticall3: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--json") out.json = true;
    else if (a === "--include-legacy-erc20") out.includeLegacyErc20 = true;
    else if (a === "--include-multicall3") out.includeMulticall3 = true;
    else if (a === "--wallet" && argv[i + 1]) out.wallet = argv[++i];
    else if (a === "--bills" && argv[i + 1]) {
      out.bills = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    } else if (a === "--rpc" && argv[i + 1]) out.rpc = argv[++i];
  }
  return out;
}

const isHexAddr = (s) => /^0x[0-9a-fA-F]{40}$/.test(s) && !/^0x0+$/.test(s);
const padAddr = (a) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const padUint = (v) => BigInt(v).toString(16).padStart(64, "0");
const strip0x = (h) => (h.startsWith("0x") ? h.slice(2) : h);

function readWord(hex, idx) {
  const clean = strip0x(hex);
  const start = idx * 64;
  if (clean.length < start + 64) return null;
  return BigInt("0x" + clean.slice(start, start + 64));
}

function wordAsAddress(hex, idx) {
  const clean = strip0x(hex);
  const start = idx * 64;
  if (clean.length < start + 64) return null;
  const addr = "0x" + clean.slice(start + 24, start + 64);
  return /^0x0+$/.test(addr) ? null : addr;
}

function formatUnits(value, decimals) {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = abs % base;
  if (frac === 0n) return `${negative ? "-" : ""}${whole.toString()}`;
  const fracStr = frac.toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole.toString()}.${fracStr}`;
}

function formatCountdown(sec) {
  const s = Math.max(0, Math.floor(sec));
  if (s === 0) return "Ready now";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(r).padStart(2, "0")}s`;
}

function encodeAggregate3(calls) {
  // aggregate3((address target, bool allowFailure, bytes callData)[])
  const count = calls.length;
  let body = padUint(0x20) + padUint(count);
  const heads = [];
  const tails = [];
  let tailRel = count * 32;
  for (const c of calls) {
    const dataHex = strip0x(c.callData);
    const dataBytes = dataHex.length / 2;
    const paddedData = dataHex.padEnd(Math.ceil(dataHex.length / 64) * 64, "0");
    const tuple =
      padAddr(c.target) +
      padUint(c.allowFailure ? 1 : 0) +
      padUint(0x60) +
      padUint(dataBytes) +
      paddedData;
    heads.push(padUint(tailRel));
    tails.push(tuple);
    tailRel += tuple.length / 2;
  }
  return SEL.aggregate3 + body + heads.join("") + tails.join("");
}

function decodeAggregate3Return(rawHex) {
  const clean = strip0x(rawHex);
  if (clean.length < 128) throw new Error("Short aggregate3 response");
  const arrOffsetBytes = Number(BigInt("0x" + clean.slice(0, 64)));
  const arrStart = arrOffsetBytes * 2;
  const count = Number(BigInt("0x" + clean.slice(arrStart, arrStart + 64)));
  const elemsBase = arrStart + 64;
  const out = [];
  for (let i = 0; i < count; i++) {
    const elemRelBytes = Number(BigInt("0x" + clean.slice(elemsBase + i * 64, elemsBase + (i + 1) * 64)));
    const elemPos = elemsBase + elemRelBytes * 2;
    const success = BigInt("0x" + clean.slice(elemPos, elemPos + 64)) !== 0n;
    const bytesRelBytes = Number(BigInt("0x" + clean.slice(elemPos + 64, elemPos + 128)));
    const bytesPos = elemPos + bytesRelBytes * 2;
    const byteLen = Number(BigInt("0x" + clean.slice(bytesPos, bytesPos + 64)));
    const dataHex = "0x" + clean.slice(bytesPos + 64, bytesPos + 64 + byteLen * 2);
    out.push({ success, returnData: dataHex });
  }
  return out;
}

function encodePermit2Lockdown(pairs) {
  // lockdown((address token, address spender)[])
  const count = pairs.length;
  return (
    SEL.permit2Lockdown +
    padUint(0x20) +
    padUint(count) +
    pairs.map((p) => padAddr(p.token) + padAddr(p.spender)).join("")
  );
}

async function rpcCall(rpcs, method, params) {
  let lastErr = null;
  for (const url of rpcs) {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status} from ${url}`);
        continue;
      }
      const json = await res.json();
      if (json.error) {
        lastErr = new Error(json.error.message || "RPC error");
        continue;
      }
      return json.result;
    } catch (e) {
      lastErr = e;
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr || new Error("All World Chain RPC endpoints failed");
}

async function multicallRead(rpcs, calls) {
  if (calls.length === 0) return { usedMulticall3: false, results: [] };
  const calldata = encodeAggregate3(calls);
  try {
    const raw = await rpcCall(rpcs, "eth_call", [{ to: MULTICALL3, data: calldata }, "latest"]);
    const decoded = decodeAggregate3Return(raw);
    if (decoded.length === calls.length) {
      return { usedMulticall3: true, results: decoded };
    }
  } catch {
    /* fallback to sequential eth_call */
  }
  const results = [];
  for (const c of calls) {
    try {
      const r = await rpcCall(rpcs, "eth_call", [{ to: c.target, data: c.callData }, "latest"]);
      results.push({ success: Boolean(r && r !== "0x"), returnData: r || "0x" });
    } catch {
      results.push({ success: false, returnData: "0x" });
    }
  }
  return { usedMulticall3: false, results };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }
  if (!isHexAddr(args.wallet)) {
    console.error("Error: valid non-zero --wallet 0x... address is required.\n");
    printHelp();
    process.exit(1);
  }
  const wallet = args.wallet;
  const walletLower = wallet.toLowerCase();
  const rpcs = args.rpc ? [args.rpc, ...DEFAULT_RPCS] : DEFAULT_RPCS;
  const bills = Array.from(new Set(args.bills.filter(isHexAddr)));
  const nowSec = Math.floor(Date.now() / 1000);

  // Batch 1: Morpho vault positions + Permit2 allowances + Legacy ERC-20 allowances + Bill core state
  const calls = [];
  const vaults = [
    { symbol: "USDC", decimals: 6, vault: RE7_USDC_VAULT, token: USDC_480 },
    { symbol: "WLD", decimals: 18, vault: RE7_WLD_VAULT, token: WLD_480 },
  ];
  for (const v of vaults) {
    calls.push({ target: v.vault, allowFailure: true, callData: SEL.balanceOf + padAddr(wallet) });
    calls.push({ target: v.vault, allowFailure: true, callData: SEL.maxRedeem + padAddr(wallet) });
    calls.push({ target: v.vault, allowFailure: true, callData: SEL.maxWithdraw + padAddr(wallet) });
  }
  const permit2Spenders = Array.from(new Set([TANDA_ROUTER_480, ...bills]));
  const permit2Pairs = [];
  for (const tok of [USDC_480, WLD_480]) {
    for (const sp of permit2Spenders) {
      permit2Pairs.push({ token: tok, spender: sp });
      calls.push({
        target: PERMIT2,
        allowFailure: true,
        callData: SEL.permit2Allowance + padAddr(wallet) + padAddr(tok) + padAddr(sp),
      });
    }
  }
  const legacyPairs = [
    { token: USDC_480, symbol: "USDC", spender: RE7_USDC_VAULT, label: "Re7 USDC Vault" },
    { token: WLD_480, symbol: "WLD", spender: RE7_WLD_VAULT, label: "Re7 WLD Vault" },
    { token: USDC_480, symbol: "USDC", spender: PERMIT2, label: "Permit2 Singleton" },
    { token: WLD_480, symbol: "WLD", spender: PERMIT2, label: "Permit2 Singleton" },
  ];
  for (const lp of legacyPairs) {
    calls.push({
      target: lp.token,
      allowFailure: true,
      callData: SEL.allowance + padAddr(wallet) + padAddr(lp.spender),
    });
  }
  const billCoreOffset = calls.length;
  for (const bill of bills) {
    calls.push({ target: bill, allowFailure: true, callData: SEL.router });
    calls.push({ target: bill, allowFailure: true, callData: SEL.token });
    calls.push({ target: bill, allowFailure: true, callData: SEL.escrowBalance });
    calls.push({ target: bill, allowFailure: true, callData: SEL.activeSeatCount });
    calls.push({ target: bill, allowFailure: true, callData: SEL.settlementInitiated });
    calls.push({ target: bill, allowFailure: true, callData: SEL.expiresAt });
    calls.push({ target: bill, allowFailure: true, callData: SEL.maxHold });
  }

  const mc1 = await multicallRead(rpcs, calls);
  let usedMulticall3 = mc1.usedMulticall3;

  const vaultSummaries = [];
  const convertCalls = [];
  for (let i = 0; i < vaults.length; i++) {
    const v = vaults[i];
    const base = i * 3;
    const shares = mc1.results[base].success ? (readWord(mc1.results[base].returnData, 0) ?? 0n) : 0n;
    const maxRedeem = mc1.results[base + 1].success ? (readWord(mc1.results[base + 1].returnData, 0) ?? 0n) : 0n;
    const maxWithdraw = mc1.results[base + 2].success ? (readWord(mc1.results[base + 2].returnData, 0) ?? 0n) : 0n;
    vaultSummaries.push({ ...v, shares, maxRedeem, maxWithdraw, totalAssets: maxWithdraw });
    if (shares > 0n) {
      convertCalls.push({ idx: i, target: v.vault, allowFailure: true, callData: SEL.convertToAssets + padUint(shares) });
    }
  }
  if (convertCalls.length > 0) {
    const mcConv = await multicallRead(
      rpcs,
      convertCalls.map(({ target, allowFailure, callData }) => ({ target, allowFailure, callData })),
    );
    if (mcConv.usedMulticall3) usedMulticall3 = true;
    for (let j = 0; j < convertCalls.length; j++) {
      if (mcConv.results[j].success) {
        const assets = readWord(mcConv.results[j].returnData, 0);
        if (assets !== null) vaultSummaries[convertCalls[j].idx].totalAssets = assets;
      }
    }
  }

  const exitOps = [];
  for (const v of vaultSummaries) {
    const queued = v.totalAssets > v.maxWithdraw ? v.totalAssets - v.maxWithdraw : 0n;
    v.queuedAssets = queued;
    v.liquidFormatted = formatUnits(v.maxWithdraw, v.decimals);
    v.queuedFormatted = formatUnits(queued, v.decimals);
    if (v.maxRedeem > 0n) {
      exitOps.push({
        leg: "morpho_redeem",
        label: `Redeem Re7 ${v.symbol} (${v.liquidFormatted} ${v.symbol})`,
        to: v.vault,
        data: SEL.redeem + padUint(v.maxRedeem) + padAddr(wallet) + padAddr(wallet),
      });
    }
  }

  // Permit2 grants & legacy ERC-20 allowances
  const p2Start = vaults.length * 3;
  const activePermit2 = [];
  for (let i = 0; i < permit2Pairs.length; i++) {
    const res = mc1.results[p2Start + i];
    if (!res.success) continue;
    const amt = readWord(res.returnData, 0) ?? 0n;
    const exp = Number(readWord(res.returnData, 1) ?? 0n);
    if (amt > 0n || exp > 0) {
      activePermit2.push({ ...permit2Pairs[i], amount: amt.toString(), expiration: exp });
    }
  }
  if (activePermit2.length > 0) {
    exitOps.push({
      leg: "permit2_lockdown",
      label: `Permit2.lockdown (${activePermit2.length} grant(s))`,
      to: PERMIT2,
      data: encodePermit2Lockdown(activePermit2),
    });
  }

  const legStart = p2Start + permit2Pairs.length;
  const activeLegacy = [];
  for (let i = 0; i < legacyPairs.length; i++) {
    const res = mc1.results[legStart + i];
    if (!res.success) continue;
    const allowance = readWord(res.returnData, 0) ?? 0n;
    if (allowance > 0n) {
      const lp = legacyPairs[i];
      activeLegacy.push({ ...lp, allowance: allowance.toString() });
      if (args.includeLegacyErc20) {
        exitOps.push({
          leg: "legacy_erc20_revoke",
          label: `Legacy ERC-20 approve(0) ${lp.symbol} -> ${lp.label}`,
          to: lp.token,
          data: SEL.approve + padAddr(lp.spender) + padUint(0n),
        });
      }
    }
  }

  // Bill details scan (seats + settlements)
  const billMaturing = [];
  const billMeta = [];
  const billDetailCalls = [];
  for (let b = 0; b < bills.length; b++) {
    const off = billCoreOffset + b * 7;
    const billRouter = mc1.results[off].success ? wordAsAddress(mc1.results[off].returnData, 0) : null;
    const token = mc1.results[off + 1].success ? wordAsAddress(mc1.results[off + 1].returnData, 0) : USDC_480;
    const escrowBalance = mc1.results[off + 2].success ? (readWord(mc1.results[off + 2].returnData, 0) ?? 0n) : 0n;
    const seatCount = mc1.results[off + 3].success ? Math.min(Number(readWord(mc1.results[off + 3].returnData, 0) ?? 0n), 16) : 0;
    const initiated = mc1.results[off + 4].success ? (readWord(mc1.results[off + 4].returnData, 0) ?? 0n) !== 0n : false;
    const expiresAt = mc1.results[off + 5].success ? Number(readWord(mc1.results[off + 5].returnData, 0) ?? 0n) : 0;
    const seatStart = billDetailCalls.length;
    for (let s = 0; s < seatCount; s++) {
      billDetailCalls.push({ target: bills[b], allowFailure: true, callData: SEL.seats + padUint(s) });
    }
    const settlementStart = billDetailCalls.length;
    for (let sid = 0; sid < 5; sid++) {
      billDetailCalls.push({ target: bills[b], allowFailure: true, callData: SEL.settlements + padUint(sid) });
    }
    billMeta.push({ bill: bills[b], billRouter, token, escrowBalance, seatCount, initiated, expiresAt, seatStart, settlementStart });
  }

  if (billDetailCalls.length > 0) {
    const mc2 = await multicallRead(rpcs, billDetailCalls);
    if (mc2.usedMulticall3) usedMulticall3 = true;
    for (const bm of billMeta) {
      let viewerSeatIdx = -1;
      for (let s = 0; s < bm.seatCount; s++) {
        const res = mc2.results[bm.seatStart + s];
        if (!res.success) continue;
        const seatAddr = wordAsAddress(res.returnData, 0);
        const active = (readWord(res.returnData, 2) ?? 0n) !== 0n;
        if (active && seatAddr && seatAddr.toLowerCase() === walletLower) {
          viewerSeatIdx = s;
          break;
        }
      }
      let lastId = -1;
      let last = null;
      for (let sid = 0; sid < 5; sid++) {
        const res = mc2.results[bm.settlementStart + sid];
        if (!res.success) break;
        lastId = sid;
        last = {
          settledAt: Number(readWord(res.returnData, 1) ?? 0n),
          expectedMask: readWord(res.returnData, 3) ?? 0n,
          claimedMask: readWord(res.returnData, 5) ?? 0n,
          refunded: (readWord(res.returnData, 7) ?? 0n) !== 0n,
        };
      }
      const isRouterBound = bm.billRouter && bm.billRouter.toLowerCase() === TANDA_ROUTER_480.toLowerCase();
      if (last && last.settledAt > 0 && !last.refunded && viewerSeatIdx >= 0) {
        const bit = 1n << BigInt(viewerSeatIdx);
        const expectedOk = last.expectedMask === 0n || (last.expectedMask & bit) !== 0n;
        const claimed = (last.claimedMask & bit) !== 0n;
        if (expectedOk && !claimed) {
          exitOps.push({
            leg: "bill_claim",
            label: `Claim settled bill ${bm.bill} (seat #${viewerSeatIdx + 1})`,
            to: isRouterBound ? TANDA_ROUTER_480 : bm.bill,
            data: isRouterBound
              ? SEL.routerClaim + padAddr(bm.bill) + padUint(lastId)
              : SEL.cloneClaimSettlement + padUint(lastId),
          });
        }
      }
      if (!bm.initiated && bm.escrowBalance > 0n && bm.expiresAt > 0) {
        const remaining = bm.expiresAt - nowSec;
        if (remaining <= 0) {
          exitOps.push({
            leg: "bill_rescue",
            label: `Self-rescue expired bill ${bm.bill}`,
            to: isRouterBound ? TANDA_ROUTER_480 : bm.bill,
            data: isRouterBound
              ? SEL.routerRefundExpired + padAddr(bm.bill)
              : SEL.cloneRefundExpired,
          });
        } else {
          billMaturing.push({
            bill: bm.bill,
            remainingSec: remaining,
            countdown: formatCountdown(remaining),
          });
        }
      }
    }
  }

  const multicall3Envelope =
    args.includeMulticall3 && exitOps.length > 0
      ? {
          note: "Safe delegatecall / smart-account envelope ONLY (direct ops preserve msg.sender == wallet)",
          to: MULTICALL3,
          data: encodeAggregate3(exitOps.map((op) => ({ target: op.to, allowFailure: true, callData: op.data }))),
        }
      : null;

  const output = {
    chainId: WORLD_CHAIN_ID,
    wallet,
    trustGateExempt: true,
    usedMulticall3,
    contracts: {
      multicall3: MULTICALL3,
      permit2: PERMIT2,
      tandaRouter480: TANDA_ROUTER_480,
      tandaFactory480: TANDA_FACTORY_480,
      re7UsdcVault: RE7_USDC_VAULT,
      re7WldVault: RE7_WLD_VAULT,
    },
    morphoVaults: vaultSummaries.map((v) => ({
      symbol: v.symbol,
      vault: v.vault,
      shares: v.shares.toString(),
      liquidAssets: v.maxWithdraw.toString(),
      liquidFormatted: v.liquidFormatted,
      queuedAssets: v.queuedAssets.toString(),
      queuedFormatted: v.queuedFormatted,
    })),
    maturingBills: billMaturing,
    activePermit2Grants: activePermit2,
    legacyErc20Approvals: activeLegacy,
    legacyDistinctionNote:
      "Permit2.lockdown revokes Permit2 AllowanceTransfer spenders only; legacy ERC-20 allowances require separate approve(spender, 0) calls.",
    directOps: exitOps.map((op) => ({
      ...op,
      castSend: `cast send ${op.to} ${op.data} --rpc-url ${rpcs[0]}`,
    })),
    multicall3Envelope,
  };

  if (args.json) {
    console.log(JSON.stringify(output, null, 2));
    return;
  }

  console.log(`\n=== TandaBill Sovereign Exit Report (Chain ${WORLD_CHAIN_ID}) ===`);
  console.log(`Wallet: ${wallet} · Multicall3 read: ${usedMulticall3 ? "yes" : "sequential fallback"} · Trust Gate: NONE`);
  console.log("\n[1] Morpho Re7 Vaults:");
  for (const v of output.morphoVaults) {
    console.log(`  - Re7 ${v.symbol} (${v.vault}): Liquid ${v.liquidFormatted} ${v.symbol} | Queued ${v.queuedFormatted} ${v.symbol}`);
  }
  console.log(`\n[2] Maturing Escrows (<72h countdown): ${billMaturing.length}`);
  for (const m of billMaturing) {
    console.log(`  - ${m.bill}: ${m.countdown} remaining`);
  }
  console.log(`\n[3] Active Permit2 Grants: ${activePermit2.length} | Legacy ERC-20 Approvals: ${activeLegacy.length}`);
  console.log(`  Note: ${output.legacyDistinctionNote}`);
  console.log(`\n[4] Ready Unsigned Exit Calldata (${exitOps.length} tx):`);
  if (exitOps.length === 0) {
    console.log("  No immediate exit or lockdown transactions needed.");
  } else {
    exitOps.forEach((op, i) => {
      console.log(`  #${i + 1} ${op.label}`);
      console.log(`     to:   ${op.to}`);
      console.log(`     data: ${op.data}`);
      console.log(`     cli:  cast send ${op.to} ${op.data} --rpc-url ${rpcs[0]}`);
    });
  }
}

main().catch((err) => {
  console.error("Sovereign Exit CLI error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});

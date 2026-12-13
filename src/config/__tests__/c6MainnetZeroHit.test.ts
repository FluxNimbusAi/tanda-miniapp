// C6 LAUNCH-LAW GUARD — mainnet(480) render path must carry ZERO testnet
// identifiers, and the #241 chain-aware hold stamp must be numerically true.
// Machine sibling of scripts/c6_testnet_string_gate.py (that gate raw-text
// scans the shipped tree in CI; strict --mainnet mode is the Gate-4 flip).
// This test proves the BEHAVIOR law the source gate cannot: with the app
// targeting chain 480, every string that can reach the user, every token
// address that can reach the wallet, and the router stamp must be
// mainnet-clean — and the hold copy must read the deployed TandaBillV2
// truth (3600 s / 259200 s, Owner GURU STEP 4 ruling 2026-12-03), never the
// Fast twin mirror that shipped for 480 in #244.
//
// Rationale for the 4801 literals below: test zones must NAME the banned
// strings to ban them (C6 v2 law D2); the gate allowlists __tests__.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  holdConstantsFor,
  refundAfterCopyFor,
  safetyWindowCopyFor,
  SAFETY_WINDOW_COPY,
  REFUND_AFTER_COPY,
} from '../holdConstants';
import { DEPLOY_STATE } from '../deployState';

// Same banned set as scripts/c6_testnet_string_gate.py (C6 v2, D3).
const BANNED: RegExp[] = [
  /rpc\.sepolia\.org/i,
  /\bsepolia\b/i,
  /world\s*test/i,
  /\btestnet\b/i,
  /\b4801\b/,
  /0xaa36a7/i,
];

const read = (rel: string) =>
  readFileSync(path.resolve(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

/** Strip line + block comments (these files contain no '//' inside string
 *  literals — no http URLs — so this isolates what could actually render). */
const stripComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

describe('C6 zero-hit (#241) — World Chain render path is mainnet-clean', () => {
  it('canonical numeric hold map: 480 -> TandaBillV2 1h/72h, 4801 -> Fast 60/120', () => {
    expect(holdConstantsFor(480)).toEqual({
      SETTLEMENT_WINDOW_SEC: 3600,
      MAX_HOLD_SEC: 259200,
    });
    expect(holdConstantsFor(4801)).toEqual({
      SETTLEMENT_WINDOW_SEC: 60,
      MAX_HOLD_SEC: 120,
    });
    // Unstamped chains must NOT inherit the 1h/72h promise (conservative fallback).
    expect(holdConstantsFor(9999)).toEqual({
      SETTLEMENT_WINDOW_SEC: 60,
      MAX_HOLD_SEC: 120,
    });
  });

  it('480 copy reads the deployed mainnet truth, not the Fast mirror', () => {
    expect(safetyWindowCopyFor(480)).toBe('1-hour safety window');
    expect(refundAfterCopyFor(480)).toBe('after 72 hours');
    // The #244 shipped bug: 480 copy silently said Fast. Lock it out.
    expect(safetyWindowCopyFor(480)).not.toBe(SAFETY_WINDOW_COPY);
    expect(refundAfterCopyFor(480)).not.toBe(REFUND_AFTER_COPY);
  });

  it('rehearsal twin copy stays byte-identical to the legacy globals (#244 posture preserved)', () => {
    expect(safetyWindowCopyFor(DEPLOY_STATE.chainId)).toBe(SAFETY_WINDOW_COPY);
    expect(refundAfterCopyFor(DEPLOY_STATE.chainId)).toBe(REFUND_AFTER_COPY);
    expect(SAFETY_WINDOW_COPY).toBe('60-second safety window');
    expect(REFUND_AFTER_COPY).toBe('after 2 minutes');
  });

  it('every 480-facing string that can render is free of banned identifiers', () => {
    for (const s of [safetyWindowCopyFor(480), refundAfterCopyFor(480)]) {
      for (const pat of BANNED) expect(s).not.toMatch(pat);
    }
  });

  it('480 token lane is the frozen mainnet pair only (no Sepolia address reaches the wallet)', async () => {
    const { tokensForChain, USDC_480, WLD_480, PERMIT2 } = await import('../router2a');
    const addrs = tokensForChain(480).map((t) => t.address.toLowerCase());
    expect(addrs).toEqual([
      USDC_480.address.toLowerCase(),
      WLD_480.address.toLowerCase(),
    ]);
    expect(addrs).not.toContain(DEPLOY_STATE.usdc.toLowerCase());
    expect(addrs).not.toContain(DEPLOY_STATE.factory.toLowerCase());
    expect(addrs).not.toContain(DEPLOY_STATE.implementation.toLowerCase());
    // §6 decimals + canonical Permit2 (same deployment on 480 and 4801).
    expect(USDC_480.decimals).toBe(6);
    expect(WLD_480.decimals).toBe(18);
    expect(PERMIT2).toBe('0x000000000022D473030F116dDEE9F6B43aC78BA3');
    // And the rehearsal lane stays exclusive the other way:
    const sep = tokensForChain(4801).map((t) => t.address.toLowerCase());
    expect(sep).toEqual([DEPLOY_STATE.usdc.toLowerCase()]);
    expect(sep).not.toContain(USDC_480.address.toLowerCase());
    expect(sep).not.toContain(WLD_480.address.toLowerCase());
  });

  it('rehearsal deploy stamp is ENV-GATED and DARK while unset (no fabricated router address)', async () => {
    vi.resetModules();
    const saved480 = process.env.NEXT_PUBLIC_TANDA_ROUTER_480;
    const savedAny = process.env.NEXT_PUBLIC_TANDA_ROUTER;
    delete process.env.NEXT_PUBLIC_TANDA_ROUTER_480;
    delete process.env.NEXT_PUBLIC_TANDA_ROUTER;
    try {
      const m = await import('../router2a');
      expect(m.TANDA_ROUTER).toBeNull();
      expect(m.isRouterLane()).toBe(false);
      // A zero stub must never arm the lane (§3.2 anti-placeholder law).
      vi.resetModules();
      process.env.NEXT_PUBLIC_TANDA_ROUTER_480 = `0x${'00'.repeat(20)}`;
      const zero = await import('../router2a');
      expect(zero.TANDA_ROUTER).toBeNull();
      expect(zero.isRouterLane()).toBe(false);
      // A real stamp arms it (fixture address, not a claimed deployment).
      vi.resetModules();
      process.env.NEXT_PUBLIC_TANDA_ROUTER_480 = `0x${'ab'.repeat(20)}`;
      const armed = await import('../router2a');
      expect(armed.isRouterLane()).toBe(true);
    } finally {
      vi.resetModules();
      delete process.env.NEXT_PUBLIC_TANDA_ROUTER_480;
      delete process.env.NEXT_PUBLIC_TANDA_ROUTER;
      if (saved480 !== undefined) process.env.NEXT_PUBLIC_TANDA_ROUTER_480 = saved480;
      if (savedAny !== undefined) process.env.NEXT_PUBLIC_TANDA_ROUTER = savedAny;
    }
  });

  it('the connected-chainId path yields 1h/72h copy when the build targets 480', async () => {
    // Proves the exact wiring CreateBillForm uses: CHAIN.chainId (numeric
    // state, never an env sniff inside holdConstants) -> chain-aware copy.
    vi.resetModules();
    const saved = process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
    process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = '480';
    try {
      const { CHAIN } = await import('../chainProfile');
      expect(CHAIN.chainId).toBe(480);
      expect(CHAIN.isMainnet).toBe(true);
      expect(safetyWindowCopyFor(CHAIN.chainId)).toBe('1-hour safety window');
      expect(refundAfterCopyFor(CHAIN.chainId)).toBe('after 72 hours');
    } finally {
      vi.resetModules();
      if (saved === undefined) delete process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
      else process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = saved;
    }
  });

  it('#241 STAMPED: the mainnet profile arms the LIVE 480 router with zero env', async () => {
    // Cutover is complete (Owner GURU STEP 4, 2026-12-03): the 480 profile
    // resolves the LIVE eth_getCode-verified router from the deployState
    // SSOT — a real deployment, not the dark-posture fixture era above.
    vi.resetModules();
    const savedChain = process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
    const saved480 = process.env.NEXT_PUBLIC_TANDA_ROUTER_480;
    const savedAny = process.env.NEXT_PUBLIC_TANDA_ROUTER;
    delete process.env.NEXT_PUBLIC_TANDA_ROUTER_480;
    delete process.env.NEXT_PUBLIC_TANDA_ROUTER;
    process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = '480';
    try {
      const m = await import('../router2a');
      const { DEPLOY_STATE_480 } = await import('../deployState');
      expect(m.TANDA_ROUTER).toBe(DEPLOY_STATE_480.router);
      expect(m.TANDA_ROUTER?.toLowerCase()).toBe('0x720febe8d0856ac74f2c191e4a3ee6130faea0b6');
      expect(m.isRouterLane()).toBe(true);
      // Env override still wins over the code stamp (Vercel-side lever).
      vi.resetModules();
      process.env.NEXT_PUBLIC_TANDA_ROUTER_480 = `0x${'ab'.repeat(20)}`;
      const over = await import('../router2a');
      expect(over.TANDA_ROUTER?.toLowerCase()).toBe(`0x${'ab'.repeat(20)}`);
      // A zero stub on the mainnet profile fails CLOSED to dark — the stamp
      // is never armed by a placeholder (§3.2 anti-stub law preserved).
      vi.resetModules();
      process.env.NEXT_PUBLIC_TANDA_ROUTER_480 = `0x${'00'.repeat(20)}`;
      const zero = await import('../router2a');
      expect(zero.TANDA_ROUTER).toBeNull();
      expect(zero.isRouterLane()).toBe(false);
    } finally {
      vi.resetModules();
      if (savedChain === undefined) delete process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
      else process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = savedChain;
      if (saved480 === undefined) delete process.env.NEXT_PUBLIC_TANDA_ROUTER_480;
      else process.env.NEXT_PUBLIC_TANDA_ROUTER_480 = saved480;
      if (savedAny === undefined) delete process.env.NEXT_PUBLIC_TANDA_ROUTER;
      else process.env.NEXT_PUBLIC_TANDA_ROUTER = savedAny;
    }
  });

  it('#241 STAMPED: the mainnet profile carries ONLY live-480 money coordinates', async () => {
    // The whole render+write plane for a World Chain build must resolve the
    // stamped mainnet trio — no rehearsal address may reach the wallet.
    vi.resetModules();
    const savedChain = process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
    process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = '480';
    try {
      const { TANDA } = await import('../tanda');
      const { DEPLOY_STATE_480 } = await import('../deployState');
      expect(TANDA.factory).toBe(DEPLOY_STATE_480.factory);
      expect(TANDA.implementation).toBe(DEPLOY_STATE_480.implementation);
      expect(TANDA.usdc).toBe(DEPLOY_STATE_480.usdc);
      expect(TANDA.rpcUrl).toContain('worldchain-mainnet');
      expect(TANDA.knownFactories).toContain(DEPLOY_STATE_480.factory);
      for (const a of [TANDA.factory, TANDA.implementation, TANDA.usdc]) {
        // #247: DEPLOY_STATE is env-resolved (under this env=480 import it IS
        // the live plane), so the rehearsal pair is named by literal here —
        // test zone may name banned strings (C6 v2 law D2).
        expect(a.toLowerCase()).not.toBe('0x010872d47bd7bb001037577a15d090556bfd24c3');
        expect(a.toLowerCase()).not.toBe('0xd0cc3595679a36b64c860568217b623605980e6a');
        expect(a.toLowerCase()).not.toBe('0x66145f38cbac35ca6f1dfb4914df98f1614aea88');
      }
      // hooks.ts write plane: same profile resolution + live sendOps chain.
      const hooks = await import('../../lib/world/hooks');
      expect(hooks.FACTORY).toBe(DEPLOY_STATE_480.factory);
      expect(hooks.USDC).toBe(DEPLOY_STATE_480.usdc);
      expect(hooks.PERMIT2).toBe(DEPLOY_STATE_480.permit2);
    } finally {
      vi.resetModules();
      if (savedChain === undefined) delete process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
      else process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = savedChain;
    }
  });

  it('source law: the hold module is raw-text C6-clean; the create lane is string-literal clean', () => {
    // holdConstants.ts is NOT gate-allowlisted, so even its comments must
    // carry no banned identifiers (single-source rehearsal key via DEPLOY_STATE).
    for (const pat of BANNED) expect(read('src/config/holdConstants.ts')).not.toMatch(pat);
    // CreateBillForm feeds the 480 render path: after comment stripping (its
    // two pre-existing banned mentions are comments), no string literal may
    // carry a testnet identifier or a duration literal the copy used to hardcode.
    const body = stripComments(read('src/components/CreateBillForm/index.tsx'));
    for (const pat of BANNED) expect(body).not.toMatch(pat);
    expect(body).not.toMatch(/within 2 minutes|after 2 minutes|60-second/);
    // #241: the router stamp module and the browser sign-in lane are NOT
    // gate-allowlisted — raw text (comments included) must stay C6-clean.
    for (const f of ['src/config/router2a.ts', 'src/auth/wallet/browser.ts']) {
      for (const pat of BANNED) expect(read(f)).not.toMatch(pat);
    }
    // #241 render-path pins: the Live Explorer header carries the CONNECTED
    // profile id (never the rehearsal numeric), and the wallet-facing viem
    // chain object in the app shell resolves through the folded VIEM_CHAIN
    // export (#247: the old `CHAIN.isMainnet ? worldchain : worldchainSepolia`
    // ternary was a runtime property read — no dead-code elimination — so
    // viem's entire Sepolia chain record shipped in every env=480 chunk).
    const explorer = read('src/components/Explorer/index.tsx');
    expect(explorer).not.toMatch(/CONFIG\.chains\.testnetId/);
    // UX-TRUST §5 re-pin: the header copy went human ("Verified World Chain
    // receipts." + relative time); the profile-follow LAW is unchanged — the
    // chain identity renders from CHAIN, never from a rehearsal numeric.
    expect(explorer).toMatch(/Verified \{CHAIN\.displayName\} receipts/);
    expect(explorer).toMatch(/data\?\.chain_id \?\? CHAIN\.chainId/);
    const shell = stripComments(read('src/components/TandaBill/index.tsx'));
    expect(shell).toMatch(/chain: VIEM_CHAIN/);
    expect(shell).not.toMatch(/worldchainSepolia/);
  });

  it('#247 BUNDLE-CLEAN: lane selection is compile-foldable at every site', () => {
    // The 480 production chunk graph may only exclude testnet strings if each
    // lane branch is a DIRECT string comparison Next.js inlines at build time
    // (webpack parser + Terser then drop the dead branch). Pin the exact
    // foldable form in the three SSOT modules — a refactor back to
    // Number()/map-lookup or CHAIN-property ternaries must fail CI, not prod.
    for (const f of [
      'src/config/chainProfile.ts',
      'src/config/deployState.ts',
      'src/config/worldChainAnchors.ts',
    ]) {
      expect(read(f), f).toMatch(/process\.env\.NEXT_PUBLIC_TANDA_CHAIN_ID === "(480|4801)"/);
    }
    const cp = read('src/config/chainProfile.ts');
    expect(cp).toMatch(/export const VIEM_CHAIN/);
    // viem's Sepolia record may be named ONLY inside the allowlisted profile
    // module (behind its folded branch) — nowhere else in src.
    const shell = stripComments(read('src/components/TandaBill/index.tsx'));
    expect(shell).not.toMatch(/worldchainSepolia/);
    // Render-path modules that used to ship rehearsal literals as source code
    // (surviving any minifier) are literal-free now: wallet UX chain id, the
    // config SSOT block, the direct-read RPC fallback, the write-lane copy.
    for (const f of [
      'src/lib/wallet.ts',
      'src/lib/config.ts',
      'src/lib/chainBill.ts',
      'src/lib/routerWrite.ts',
      'src/components/CreateBillForm/index.tsx',
      'src/components/BillScreen/index.tsx',
    ]) {
      const body = stripComments(read(f));
      for (const pat of BANNED) expect(body, `${f} carries ${pat}`).not.toMatch(pat);
      for (const s of ['0x010872d4', '0x66145f38', '0x703a6316']) {
        expect(body, `${f} carries ${s}`).not.toContain(s);
      }
      expect(body, `${f} names the router component`).not.toMatch(/TandaRouter/);
    }
    // DEFECT-1 posture: the closed-receipt gate is single-named and drives
    // both action surfaces (owner ruling: zero active write buttons on
    // settled/paid-out/refunded bills).
    const bs = read('src/components/BillScreen/index.tsx');
    expect(bs).toMatch(/const closed =/);
    expect(bs).toMatch(/STAGES\[3\]\.done \|\|\s*status\?\.settled === true/);
    // UX-TRUST §5 re-pin: closed/blocked write actions are now HIDDEN, not
    // grayed — "no dead developer boxes". The closed gate folds the whole
    // advanced drawer, unavailable actions never render, and no button may
    // survive the receipt-closed test. The jargon line is banned outright.
    expect(bs).toMatch(/\{!closed && \(/);
    expect(bs).toMatch(/disabled=\{pending !== null \|\| intent !== null \|\| locked \|\| degraded\}/);
    expect(bs).not.toMatch(/Not available in this bill state/);
    expect(bs).not.toMatch(/Say the deal was kept/);
    // DEFECT-6 posture: the in-page credit self-suppresses for non-WebView
    // browsers through the existing capability probe (FooterTagline mirror).
    expect(read('src/components/CreditLine/index.tsx')).toMatch(
      /setSuppressed\(probeCapability\(\) !== "worldapp"\)/,
    );
  });
});

// UGLY-3 config re-freeze: canonical deploy coordinates single-sourced from the
// tanda repo docs/DEPLOY_STATE.json (V3 hardening, 2026-11-21) — same
// single-source doctrine as portalAnchors.ts (ruling 4, ADR-0010).
// Adjudicated by: Flux assignment 2026-11-24 (DIRECTOR'S AUDIT ruling ①).
// Chain: the rehearsal pair below stays the runtime DEFAULT (dev lane). The
// #241 mainnet stamp (2026-12-03) adds DEPLOY_STATE_480: builds targeting
// chain 480 resolve the LIVE mainnet coordinates from this file; the
// NEXT_PUBLIC_TANDA_* env trio remains a Vercel-side override only.
//
// #247 BUNDLE-CLEAN LAW: DEPLOY_STATE now RESOLVES BY THE FOLDED ENV LANE —
// the same direct string-comparison form as chainProfile.ts (do not refactor
// to Number()/map indirection: non-foldable env reads put every rehearsal
// string back into the shipped chunk). An env=480 production build folds the
// rehearsal branch away: chainId 4801 and the rehearsal factory/impl/usdc
// addresses never reach a served chunk. The 4801 dev lane (env unset or 4801)
// stays byte-identical to every pre-stamp golden.
//
// Live-verified 2026-11-24 (Nimbus, alchemy /public):
//   eth_getCode(impl) = 9817 B, keccak256 == IMPL_RUNTIME_KECCAK below
//   == tanda proofs/_v3_impl_runtime.hex byte-exact == DEPLOY_STATE lineage.
import type { Address } from 'viem';

// The 4801 rehearsal pair (V3 hardened lineage) — lane-gated literal per the
// header law, so a 480 build treats the whole object as dead code.
const REHEARSAL = {
  chainId: 4801,
  factory: '0x010872d47bd7bb001037577a15d090556bfd24c3' as Address,
  implementation: '0xd0cc3595679a36b64c860568217b623605980e6a' as Address,
  implRuntimeKeccak:
    '0x3683cfe0de28d6e06e53f74b6879789a81a6286a0ea1d69b1997880999eba0d8',
  implRuntimeBytes: 9817,
  sourceMainSha: '0e3966dc9ba5f3f9c71107684645b7586826b50e',
  usdc: '0x66145f38cBAC35Ca6F1Dfb4914dF98F1614aeA88' as Address,
  // Permit2 canonical CREATE2 deployment — live-verified 2026-11-29 on 4801
  // (eth_getCode(worldchain-sepolia.g.alchemy.com/public) returned runtime bytecode).
  permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3' as Address,
  provenance:
    'FluxNimbusAi/tanda docs/DEPLOY_STATE.json + proofs/DEPLOY_RECEIPT_V3_HARDENED_20261121.json',
} as const;

// #241 DEPLOY STAMP (Owner GURU STEP 4 complete, 2026-12-03): the World Chain
// Mainnet (480) stack is LIVE. Every coordinate below was re-verified by
// eth_getCode on https://worldchain-mainnet.g.alchemy.com/public on
// 2026-12-03 (non-empty runtime code at all six addresses); deployment
// lineage: signer 0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F (nonce 3),
// cutover-verified @ tanda 998c45c6b. Single-source law (issue #100): the
// render path and the write plane import THIS block — no per-component
// literals, no fabricated placeholders (§3.2 anti-stub law unchanged).
export const DEPLOY_STATE_480 = {
  chainId: 480,
  // TandaRouter (PR #263 static router) — CREATE tx
  // 0x92cb8ba344242198f0783875ef528fee2d7c37cd2818afffecff5c3ff75f2d69
  router: '0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6' as Address,
  // Bill factory (V3-compatible forwarder era) — CREATE tx
  // 0x7297674fda09da26bdb482b35fb8345a61ebeb3bc7bc75c2af28243668634c16
  factory: '0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691' as Address,
  // TandaBillV2 implementation (1 h / 72 h holds — holdConstants 480 lane) —
  // CREATE tx 0x8b27e33eb9e0c1c7adb0d5c5e46e30e7c5cc0b3315a2bcabf9bc44f23bf89b10
  implementation: '0x783661CB862b5044Ad9F0BE8a4AFb4E91041d95a' as Address,
  usdc: '0x79A02482A880bCE3F13e09Da970dC34db4CD24d1' as Address,
  wld: '0x2cFc85d8E48F8EAB294be644d9E25C3030863003' as Address,
  // Canonical Permit2 CREATE2 singleton — same deployment both chains,
  // eth_getCode-verified on 480 2026-12-03.
  permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3' as Address,
  // SC1: the router rejects any Permit2 slot armed further than 300 s out.
  maxTtl: 300,
  deployer: '0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F' as Address,
  verifiedAt: '2026-12-03',
  sourceRef: 'tanda 998c45c6b (cutover-verified, eth_getCode on the public 480 RPC)',
  provenance:
    'FluxNimbusAi/tanda PR #263 lineage + live 480 eth_getCode census 2026-12-03 (Nimbus)',
} as const;

/** The fields every consumer lane shares (issue #100 surface). */
export type ActiveDeployState = {
  chainId: number;
  factory: Address;
  implementation: Address;
  usdc: Address;
  permit2: Address;
  provenance: string;
};

/**
 * #247: DEPLOY_STATE is the ACTIVE-CHAIN coordinate block — the lane the
 * build env selected, resolved by the folded comparison above (mainnet stamp
 * on env=480, rehearsal otherwise, exactly matching the old runtime default
 * for every dev lane). Consumers that need the mainnet-only extras (router /
 * wld / maxTtl / deployer) keep importing DEPLOY_STATE_480 directly.
 */
export const DEPLOY_STATE_REHEARSAL = REHEARSAL;

export const DEPLOY_STATE: ActiveDeployState =
  process.env.NEXT_PUBLIC_TANDA_CHAIN_ID === "480" ? DEPLOY_STATE_480 : REHEARSAL;

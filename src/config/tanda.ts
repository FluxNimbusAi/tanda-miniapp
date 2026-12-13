// Tanda shell config — chain-resolved targets: the rehearsal pair by default
// (dev lane), the LIVE stamped mainnet coordinates (#241) on World Chain builds.
// UGLY-3 re-freeze (Flux ruling 2026-11-24, DIRECTOR'S AUDIT ①): defaults now
// single-sourced from ./deployState.ts — the canonical V3 hardened pair that
// docs/DEPLOY_STATE.json (tanda repo) and tandabill.world both cite.
// The old W10 pair (0x96B6…/0xD33A…) stays registered in knownFactories as a
// HISTORICAL era: bills minted there predate pull-claim (no claimSettlement
// selector — live-probed 2026-11-24) and must keep decoding correctly.
// W9 cutover (#241): the 480 profile is CODE-STAMPED from DEPLOY_STATE_480;
// Vercel flips NEXT_PUBLIC_TANDA_CHAIN_ID=480 and the optional *_480 env
// overrides still win when present.
import type { Address } from 'viem';

import { DEPLOY_STATE, DEPLOY_STATE_480 } from './deployState';
import { CHAIN, CHAIN_SUPPORTED } from './chainProfile';

const addr = (v: string | undefined, d: Address): Address =>
  (v as Address) ?? d;

// #241 DEPLOY STAMP (2026-12-03): mainnet-profile builds resolve the factory
// lane to the LIVE 480 coordinates; unset/4801 keeps the frozen rehearsal
// pair byte-identical to every pre-stamp golden. Garbage chain ids stay
// loud-safe (CHAIN_SUPPORTED guard, switch-posture law #79 preserved).
const MAINNET_LANE = CHAIN_SUPPORTED && CHAIN.isMainnet;
const BASE = MAINNET_LANE ? DEPLOY_STATE_480 : DEPLOY_STATE;

export const TANDA = {
  chainId: Number(process.env.NEXT_PUBLIC_TANDA_CHAIN_ID ?? DEPLOY_STATE.chainId),
  rpcUrl: process.env.NEXT_PUBLIC_TANDA_RPC_URL ?? (CHAIN_SUPPORTED ? CHAIN.rpcUrl : ''),
  // V3 canonical pair (DEPLOY_STATE single source): forwarder factory
  // (callBill) + pull-claim + rotate-capable impl. ALL new bill writes
  // target this factory — clones are never client targets (MiniKit
  // invalid_contract entrypoint gate, audit correction #1).
  factory: addr(
    process.env.NEXT_PUBLIC_TANDA_FACTORY ??
      (MAINNET_LANE ? process.env.NEXT_PUBLIC_TANDA_FACTORY_480 : undefined),
    BASE.factory,
  ),
  implementation: addr(
    process.env.NEXT_PUBLIC_TANDA_IMPL ??
      (MAINNET_LANE ? process.env.NEXT_PUBLIC_TANDA_IMPL_480 : undefined),
    BASE.implementation,
  ),
  // Era lineage for probeBill: which factory minted a bill decides its ABI.
  //   V3 pair (DEPLOY_STATE)              -> pull-claim + rotate + forwarder era (canonical)
  //   W10 pair 0x96B6Ebc3…                -> rotate-capable, forwarder era, NO pull-claim
  //   fast twin 0x65Ba0bB4 / 0x52d2b14c -> same code, 60s/120s constants (rehearsal bills)
  //   pre-forwarder 0x70A5dC7E / 0x1Cb98A8C -> V2 ABI minus rotate/callBill
  //   not in any registry + has code -> W5 legacy V1 (runtime-locked 0x8644…b12)
  knownFactories: [
    DEPLOY_STATE.factory,
    DEPLOY_STATE_480.factory, // #241: 480 factory mints V3-compatible V2 clones
    '0x96B6Ebc35aD760561d26a6C57d5b3F491B524332',
    '0x65Ba0bB4959c2b6121d9e4Da822452aEEC6e61e6',
    '0x70A5dC7Ea69D19618335D89d84a32c2a605c2Ac6',
  ] as Address[],
  // Chain-native settlement USDC (#241 rename from usdcSepolia — canonical
  // mainnet USDC on 480 builds, frozen rehearsal twin otherwise). approve
  // stays a DIRECT client call (spender is the clone; USDC is the second
  // portal entrypoint).
  usdc: addr(process.env.NEXT_PUBLIC_TANDA_USDC, BASE.usdc),
  // W5-era direct deploy (non-factory). Legacy bills stay live — shell must
  // support both eras: isBill()==false + getCode non-empty => legacy binding.
  legacyBill: addr(process.env.NEXT_PUBLIC_TANDA_LEGACY_BILL,
    '0x8644095B9722a41281314158006d194C59ab9b12'),
} as const;

// Issue #92 (Flux directive 2026-11-28): World Chain alignment audit — canonical
// anchors pinned from the OFFICIAL source of truth (docs.world.org), not memory.
// Pinned facts (verified against docs.world.org on 2026-12-01):
//   Chain IDs: Mainnet 480 (EIP-3770 'wc'), Sepolia testnet 4801 ('wcsep').
//     Our rehearsal plane is 4801 — DEPLOY_STATE.chainId matches the official
//     table; W9 cutover flips to 480. RPCs: worldchain-mainnet.g.alchemy.com/public
//     and worldchain-sepolia.g.alchemy.com/public. Explorer: worldscan.org /
//     sepolia.worldscan.org.
//   World ID verification surface (groupId = 1, Orb-only on-chain):
//     - Legacy v3 proofs -> WorldIDRouter.verifyProof. Router is a proxy; pin per chain.
//     - World ID 4.0 uniqueness proofs -> WorldIDVerifier.sol upgradeable proxy
//       (the current authority per docs; Contracts-3.0 page is LEGACY).
// Engine-81 law: verify proofs via the Router/Verifier path below — never a
// legacy direct WorldID identity contract address from memory.
import type { Address } from 'viem';

export const WORLD_CHAIN = {
  mainnetChainId: 480,
  sepoliaChainId: 4801,
  rpcMainnet: 'https://worldchain-mainnet.g.alchemy.com/public',
  rpcSepolia: 'https://worldchain-sepolia.g.alchemy.com/public',
} as const;

// WorldIDRouter (legacy v3 path, groupId=1) — per-chain pin from the official table.
export const WORLD_ID_ROUTER = {
  mainnet: '0x17B354dD2595411ff79041f930e491A4Df39A278' as Address,
  sepolia: '0x57f928158C3EE7CDad1e4D8642503c4D0201f611' as Address,
} as const;

// WorldIDVerifier (World ID 4.0 uniqueness proofs) — upgradeable proxies on
// World Chain. Staging proxy exists only on Sepolia (4801); production proxy
// lives on Mainnet (480). Arc production is out of our lane but recorded for
// completeness in the audit receipt.
export const WORLD_ID_VERIFIER = {
  prodMainnet: '0x00000000009E00F9FE82CfeeBB4556686da094d7' as Address,
  stagingSepolia: '0x703a6316c975DEabF30b637c155edD53e24657DB' as Address,
} as const;

export const GROUP_ID = 1; // Orb-only on-chain path — frozen by the official guide.

// Adjudication gate for Engine-81 / verify paths: which address is canonical
// for a given chain + proof era. Anything outside this table must NOT be used
// as a verification target (returns null -> caller fails loud, not silently).
export function worldIdVerifyTarget(
  chainId: number,
  era: 'v3-legacy' | 'v4-uniqueness',
): Address | null {
  if (era === 'v3-legacy') {
    if (chainId === WORLD_CHAIN.mainnetChainId) return WORLD_ID_ROUTER.mainnet;
    if (chainId === WORLD_CHAIN.sepoliaChainId) return WORLD_ID_ROUTER.sepolia;
    return null;
  }
  if (chainId === WORLD_CHAIN.mainnetChainId) return WORLD_ID_VERIFIER.prodMainnet;
  if (chainId === WORLD_CHAIN.sepoliaChainId) return WORLD_ID_VERIFIER.stagingSepolia;
  return null;
}

/// <reference types="react" />
// SSOT — the single source of truth for chain IDs, portal app ids, the World
// ID contracts and official social assets (owner directive 2026-12-01, card
// t_e2e1f9a1 item 1). Before this file those values were scattered per-page
// literals — the portal-rotation incident showed config sprawl is a real
// failure mode. Pinned by src/lib/__tests__/config.golden.test.ts: every
// value below is a contract; move it here, never into a component.
//
// PRODUCT LAW (owner 2026-12-01): USDC is sacred for bill settlement. $TANDA
// exists strictly for World ID-gated engagement/loyalty (behavior-based spin 2x
// multiplier, group-complete bonuses, viral share rewards) — never in the
// core checkout path.

import { CHAIN } from "@/config/chainProfile";

export const CONFIG = {
  miniApp: {
    // TandaBill's own portal app — powers the worldapp:// / world.org launch
    // links (src/lib/worldAppLaunch.ts reads this; do not re-hardcode).
    appId: "app_d3f03e8bce15b7c4580069bf4ea882c2",
  },
  chains: {
    /** Production chain id; the mainnet era is LIVE (cutover #241, 12-03). */
    mainnetId: 480,
    /** Explorer tx base for share/dispute receipts (BATON-6, Flux lane key —
     *  golden pinned same commit; worldscan helper consumes via CONFIG, no
     *  re-hardcoding per the worldAppLaunch rule). #241: single-sourced via
     *  chainProfile — rehearsal URL unchanged by default, mainnet URL on 480
     *  profile builds (config.golden pin + chainProfile switch law). */
    explorerTxBase: CHAIN.explorerTxBase,
  },
  // #247 BUNDLE-CLEAN (Flux audit): the worldId router/verifier-proxy block is
  // DELETED — no app module consumed it (Engine-81 wiring imports nothing from
  // CONFIG for proofs), and its verbatim 4801 staging-proxy literal + the
  // routerTestnet key shipped those testnet strings in every env=480 chunk.
  // The canonical per-chain anchors live in src/config/worldChainAnchors.ts
  // (lane-folded, #247), not in this render-path SSOT.
  tanda: {
    /** $TANDA on World Chain Fusion Launchpad — engagement/loyalty ONLY.
     *  Never a settlement asset (product law above). */
    symbol: "$TANDA",
    token: "0x41037758b5C51594CADEFf954529064600F48CDb",
    launchpadAppId: "app_037888545fd6af21d686a535524c0e11",
    fusionUrl:
      "https://world.org/mini-app?app_id=app_037888545fd6af21d686a535524c0e11&path=/launchpad/token/0x41037758b5C51594CADEFf954529064600F48CDb",
  },
  social: {
    x: "https://x.com/TandaBill",
    telegram: "https://t.me/TandaBill",
    email: "TandaBill@agentmail.to",
  },
  faqUrl: "https://fluxnimbusai.com/tandabill/faq",
  // Track C item 2 follow-up (Flux decision rule): once /tandabill/rewards
  // shipped (fluxnimbusai-web #5, live 2026-12-04), the CommunityCard guide
  // points at the dedicated Rewards Guide; faqUrl stays the Security FAQ.
  rewardsGuideUrl: "https://fluxnimbusai.com/tandabill/rewards",
  ledger: {
    /** Snapshot ages past this are labeled "stale" on /proofs — the
     *  bad-tick incident proved silent walker failure is a real failure mode. */
    staleAfterMs: 30 * 60 * 1000,
  },
} as const;

/* W3 LAUNCH-PREP (owner directive 12-03): ONE chain-config source for every
   user-facing chain string + RPC + explorer. Flipping NEXT_PUBLIC_TANDA_CHAIN_ID
   to 480 makes the entire app mainnet-clean — zero manual find-and-replace, and
   the C6 gate (scripts/c6_testnet_string_gate.py) allowlists ONLY this file as
   the sole place testnet strings may exist, because selection is by env at
   runtime, not by source edits at cutover. */
export type ChainProfile = {
  displayName: string;  // "World Chain" | "World Chain Sepolia"
  chipName: string;     // wallet chip / pill short form
  shortLabel: string;   // with id suffix where the copy wants it
  explorerBase: string;
  explorerTxBase: string;
  rpcUrl: string;
  chainId: number;
  isMainnet: boolean;
  fundsNote: string; // ONLY sanctioned home for disclaimer wording (gate-allowlisted)
  termsLine: string;
  privacyLine: string;
  balanceBullet: string;
  guideMoneyAnswer: string;
};

const PROFILES: Record<number, ChainProfile> = {
  480: {
    chainId: 480,
    displayName: "World Chain",
    chipName: "World",
    shortLabel: "World Chain (480)",
    explorerBase: "https://worldscan.org",
    explorerTxBase: "https://worldscan.org/tx/",
    rpcUrl: "https://worldchain-mainnet.g.alchemy.com/public",
    isMainnet: true,
    fundsNote: "real funds",
    termsLine: "TandaBill is a production app deployed on World Chain (chain 480) with real funds.",
    privacyLine: "TandaBill runs on World Chain (480) with real funds.",
    balanceBullet: "Balances are real money; the same consumer-protection terms apply as any payment app.",
    guideMoneyAnswer: "Yes - this is World Chain mainnet with real USDC. Every path was proven on real phones first.",
  },
  4801: {
    chainId: 4801,
    displayName: "World Chain Sepolia",
    chipName: "World Test",
    shortLabel: "World Chain Sepolia (4801)",
    explorerBase: "https://sepolia.worldscan.org",
    explorerTxBase: "https://sepolia.worldscan.org/tx/",
    rpcUrl: "https://worldchain-sepolia.g.alchemy.com/public",
    isMainnet: false,
    fundsNote: "testnet, not real funds",
    termsLine: "TandaBill is a production app deployed on World Chain Sepolia (chain 4801) with mainnet GA planned; testnet transactions carry no real funds.",
    privacyLine: "TandaBill runs on World Chain Sepolia (4801); mainnet GA is planned. Testnet transactions carry no real funds.",
    balanceBullet: "Testnet balances are not money. Mainnet GA terms will be published before any real-funds launch.",
    guideMoneyAnswer: "No - it runs on the World Chain Sepolia test network with test USDC while every path is proven on real phones. Real-money mainnet comes only after that, and this page will change the day it does.",
  },
};

// env-direct (no import of ./tanda: tanda.ts consumes THIS module for its rpc
// default — importing back would cycle). Mirrors DEPLOY_STATE.chainId default.
const CHAIN_ID = Number(process.env.NEXT_PUBLIC_TANDA_CHAIN_ID ?? 4801);
const profile = PROFILES[CHAIN_ID];
// W9 switch-posture law (chainConstants.switch.test.ts): garbage chainId must
// fail LOUD-SAFE — module load succeeds, NaN propagates to readers, and any
// ACTUAL use of the profile throws. A hard throw at import would regress the
// pre-existing contract; a silent 4801 default would be "silently wrong".
export const CHAIN_SUPPORTED = !!profile;
export const CHAIN: ChainProfile = profile ?? new Proxy({} as ChainProfile, {
  get() {
    throw new Error(`chainProfile: unsupported chain id ${CHAIN_ID} (add a profile)`);
  },
});

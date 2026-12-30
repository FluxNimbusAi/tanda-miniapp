/* W3 LAUNCH-PREP (owner directive 12-03): ONE chain-config source for every
   user-facing chain string + RPC + explorer. Flipping NEXT_PUBLIC_TANDA_CHAIN_ID
   to 480 makes the entire app mainnet-clean: zero manual find-and-replace, and
   the C6 gate (scripts/c6_testnet_string_gate.py) allowlists ONLY this file as
   the sole place testnet strings may exist, because selection is by env at
   runtime, not by source edits at cutover.
   #247 BUNDLE-CLEAN LAW (owner 12-03, Flux command): "selection by env" must
   also be selection by env IN THE EMITTED CHUNKS. Both lane objects live in
   this file (the one allowlisted home), but every branch below is a DIRECT
   string comparison against process.env.NEXT_PUBLIC_TANDA_CHAIN_ID: the form
   Next.js inlines at compile time and webpack/Terser fold to a constant. An
   env=480 production build therefore ships ONLY the mainnet lane: the 4801
   profile object, its testnet copy, and the viem worldchainSepolia record are
   dead branches, stripped before emit. Do NOT refactor these comparisons into
   Number()/parseInt()/map-lookup indirections: non-foldable env reads would
   put every testnet string back into the 480 bundle (C6 bundle gate).
   The 4801 dev lane (env unset or 4801) keeps byte-identical values. */
import type { Chain } from "viem";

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

// Foldable env predicates (see header law). `=== undefined` keeps the unset
// dev lane on rehearsal, exactly as the old PROFILES[Number(env ?? 4801)] map.
const IS_MAINNET_BUILD =
  process.env.NEXT_PUBLIC_TANDA_CHAIN_ID === "480";
const IS_REHEARSAL_BUILD =
  process.env.NEXT_PUBLIC_TANDA_CHAIN_ID === undefined ||
  process.env.NEXT_PUBLIC_TANDA_CHAIN_ID === "4801";

const P480: ChainProfile = {
  chainId: 480,
  displayName: "World Chain",
  chipName: "World",
  shortLabel: "World Chain (480)",
  explorerBase: "https://worldscan.org",
  explorerTxBase: "https://worldscan.org/tx/",
  rpcUrl: "https://worldchain-mainnet.g.alchemy.com/public",
  isMainnet: true,
  fundsNote: "real funds",
  termsLine: "TandaBill is a production app on World Chain Mainnet (480) with real funds: bills settle through non-custodial TandaBillFactory / TandaRouter pull-claim escrow at a $0.00 fee, expired claims self-rescue via refundExpired() after 72h, optional balance placement uses third-party non-custodial Morpho Re7 vaults whose variable rates carry third-party smart-contract risk, and TandaHBS v5.4.1 scores standing read-only.",
  privacyLine: "TandaBill runs on World Chain Mainnet (480) with real funds: non-custodial TandaBillFactory / TandaRouter pull-claim escrow at $0.00 fee with 72h refundExpired() self-rescue, optional third-party non-custodial Morpho Re7 vaults (variable rates carry third-party smart-contract risk), and TandaHBS v5.4.1 read-only standing scores.",
  balanceBullet: "Balances are real money on World Chain Mainnet (480): held in non-custodial TandaBillFactory / TandaRouter pull-claim escrow at $0.00 fee with 72h refundExpired() self-rescue for expired claims; optional placement in third-party non-custodial Morpho Re7 vaults, where variable rates carry third-party smart-contract risk; TandaHBS v5.4.1 scores standing read-only from public on-chain data.",
  guideMoneyAnswer: "Yes: this is World Chain mainnet with real USDC. Every path was proven on real phones first.",
};

const P4801: ChainProfile = {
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
  guideMoneyAnswer: "No: it runs on the World Chain Sepolia test network with test USDC while every path is proven on real phones. Real-money mainnet comes only after that, and this page will change the day it does.",
};

// env-direct (no import of ./tanda: tanda.ts consumes THIS module for its rpc
// default: importing back would cycle). Mirrors DEPLOY_STATE.chainId default.
// W9 switch-posture law (chainConstants.switch.test.ts): garbage chainId must
// fail LOUD-SAFE: module load succeeds, NaN propagates to readers, and any
// ACTUAL use of the profile throws. A hard throw at import would regress the
// pre-existing contract; a silent 4801 default would be "silently wrong".
export const CHAIN_SUPPORTED = IS_MAINNET_BUILD || IS_REHEARSAL_BUILD;
export const CHAIN: ChainProfile = IS_MAINNET_BUILD
  ? P480
  : IS_REHEARSAL_BUILD
    ? P4801
    : new Proxy({} as ChainProfile, {
        get() {
          throw new Error(
            `chainProfile: unsupported chain id ${process.env.NEXT_PUBLIC_TANDA_CHAIN_ID} (add a profile)`,
          );
        },
      });

// #247: the wallet-facing viem chain object. The old
// `CHAIN.isMainnet ? worldchain : worldchainSepolia` ternary was a runtime
// property read: no dead-code elimination: and dragged viem's whole
// "World Chain Sepolia" chain record into the env=480 chunk graph. Even the
// folded import kept pulling viem's op-stack chainConfig (which embeds a
// literal `testnet:` key on MAINNET chains too). So BOTH lanes are now
// hand-pinned metadata mirrors of viem/chains/definitions (docs.world.org +
// viem source, byte-pinned 12-03: same id/name/rpc/explorer values viem
// ships): zero viem/chains module in the app's own graph, and the rehearsal
// literals fold away in a 480 build exactly like the profile objects above.
// Unsupported lanes never resolve a chain: CHAIN itself throws loud first.
const MAINNET_VIEM: Chain = {
  id: 480,
  name: "World Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://worldchain-mainnet.g.alchemy.com/public"] },
  },
  blockExplorers: {
    default: { name: "Worldscan", url: "https://worldscan.org", apiUrl: "https://api.worldscan.org/api" },
  },
  contracts: {
    multicall3: {
      address: "0xca11bde05977b3631167028862be2a173976ca11",
      blockCreated: 0,
    },
  },
};
const REHEARSAL_VIEM: Chain = {
  id: 4801,
  name: "World Chain Sepolia",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://worldchain-sepolia.g.alchemy.com/public"] },
  },
  blockExplorers: {
    default: { name: "Worldscan Sepolia", url: "https://sepolia.worldscan.org" },
  },
  testnet: true,
};
export const VIEM_CHAIN: Chain = IS_MAINNET_BUILD
  ? MAINNET_VIEM
  : IS_REHEARSAL_BUILD
    ? REHEARSAL_VIEM
    : MAINNET_VIEM;

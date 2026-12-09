# VPGB Web3 Charter — Bill & Create Connectivity, Security & Usability

- **Schema:** `vpgb-web3-charter/v1`
- **Role:** `VPGB` (VP Guru of Blockchain & Web3 Functionality — Bill & Create)
- **Active Mini App:** `app_d3f03e8bce15b7c4580069bf4ea882c2`
- **Canonical Chain:** World Chain Mainnet (`480`, `eip155:480`)

---

## 1. Mission & Non-Negotiable Architecture

`VPGB` governs the on-chain write/read surface, multi-rail wallet connectivity, and zero-blind-signing cryptography for **Create (`/create`)** and **Bill (`/bills/[id]`)** so both World App humans and external Web3 wallets transact safely with zero dead ends.

### Dual-Rail Wallet Connectivity Matrix
1. **World App Native Rail (`probeCapability() === "worldapp"`):**
   - Authentication via `MiniKit.walletAuth()` (SIWE + server-signed HMAC nonce).
   - Writes execute exclusively via `MiniKit.sendTransaction()` targeting only the 5 static World Developer Portal allowlisted Chain-480 entrypoints.
   - Inside World App, EIP-6963 provider hunting is suppressed so World Wallet stays the single clean path.
   - Permit2 deposits use the 2-leg same-transaction fuse (`expiration = 0`, `skipTokenApprove = true`, relying on World App's built-in Permit2 token approval).
2. **External Browser Rail (`probeCapability() === "eip1193"`):**
   - Authentication via `browserWalletAuth()` using `resolveBrowserProvider()` (EIP-6963 RDNS + named wallet + signed-in session-signer pinning with authorized-account probing and legacy `window.ethereum` fallback).
   - **Live Wallet Rail Telemetry (`WalletRailStatus`):** Surfaces the exact named wallet (`Rabby Wallet`, `MetaMask`, etc.), passive `eth_chainId` / `eth_accounts` state with 1-tap `Switch to World`, multi-wallet EIP-6963 switcher, and live session account-drift alerts across `/create` (`CreateBillForm`) and `/bills/[id]` (`BillScreen`).
   - Writes execute via `sendBrowserOps()` (`src/lib/browserWrite.ts`):
     - **Session Account-Drift Shield:** Verifies active signer matches `expectedFrom` / `readPreferredSessionWallet()`, failing closed with `wallet_account_mismatch` if the browser extension switched accounts mid-session.
     - **Verified Chain Guard:** Confirms `eth_chainId` post-switch (`wallet_switchEthereumChain` / `wallet_addEthereumChain` on `4902`); refuses signing if the wallet remains on another network.
     - **Pre-Flight Readiness:** Queries `ERC20.balanceOf` (`insufficient_balance`) plus `eth_call` simulation (`simulation_failed`) across single-leg ops and non-spend multi-leg batches (`ClaimSweep`) prior to popping a wallet signature sheet.
     - **EIP-5792 Atomic Batching First:** Probes `wallet_getCapabilities` and submits multi-leg bundles via `wallet_sendCalls` + `wallet_getCallsStatus` (supporting smart wallets & EIP-7702 EOAs in one signature).
     - **Receipt-Verified Sequential EOA Fallback & Live Step Telemetry:** Falls back cleanly on `-32601`/`4200` to sequential `eth_sendTransaction`, dispatches `"tanda:browser-tx-step"` events to `TxFlightStrip` (`Step X of Y`), awaits `eth_getTransactionReceipt` between approval and action legs, and skips redundant final zero-clear legs when `TandaRouter.fundFrom()` already cleared the Permit2 allowance on-chain.
     - **Direct Transaction Receipt Bridge:** `/api/v2/minikit/transaction/[hash]` seamlessly bridges 64-hex direct `txHash`es via JSON-RPC `eth_getTransactionReceipt` (`via: "chain_receipt"`) so `useUserOpStatus` (`pending -> mined -> indexed`) and `TxFlightStrip` (`1. Signed -> 2. On World Chain -> 3. Locked in` + Worldscan link + Retry action) stay unified across both rails.
3. **Plain Browser Rail (`probeCapability() === "plain"`):**
   - Signed-out CTAs invoke `signInAtIntent()` to launch the canonical universal `https://world.org/mini-app` deep link carrying the exact `/create` or `/bills/[id]` destination.
4. **Multi-Surface Write & Feed Parity (`/home` `ClaimSweep` & `/bill/[address]` `TandaBill`):**
   - Multi-bill payout sweeps (`src/components/ClaimSweep/index.tsx`) and `/bill/[address]` writes (`src/components/TandaBill/index.tsx`) route through unified `sendOps()` + `laneAction()` so connected EIP-6963 / EIP-5792 browser wallets work identically to World App across create, confirm, execute, claim (`Claim my payout`), refund, and seat rotation; `TandaBill` probes `router()` and `claimedMask` on factory clones, forwards `billRouter`, validates seat rotation with `parseWeb3AddressInput`, and renders `TxFlightStrip`.
   - Clone-wide `BillInitialized` gap scanning (`src/lib/snapshot.ts`) and `/api/chain-direct` normalize 20-byte addresses cleanly, and `/api/bill-status/[hash]` falls back to `eth_getTransactionReceipt` (`via: "chain_receipt"`) when `?tx=` is omitted on direct L2 transaction hashes.

---

## 2. The 5 Static Chain-480 Portal Entrypoints

Client transactions never target ephemeral `45 B` EIP-1167 bill clones directly. Every write targets one of the 5 immutable Chain-480 static contracts:

1. `TandaRouter`: `0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6`
2. `PERMIT2`: `0x000000000022D473030F116dDEE9F6B43aC78BA3`
3. `USDC`: `0x79A02482A880bCE3F13e09Da970dC34db4CD24d1`
4. `WLD`: `0x2cFc85d8E48F8EAB294be644d9E25C3030863003`
5. `TandaBillFactory`: `0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691`

---

## 3. Exact-Bound Security, Address Hygiene, AA Receipt Decoding & Exit Guarantees

- **Address & URI Cryptographic Hygiene (`src/lib/web3Address.ts`):** Recipient, seat-rotation, URL-prefill (`src/lib/createUrlPrefill.ts`), and `@handle` / address token parsers (`src/lib/worldUsernames.ts`, `CreateBillForm`, `TandaBill`) enforce strict EIP-55 mixed-case checksum validation without throwing (offering 1-tap `suggestedChecksum` repair), parse World Chain ERC-3770 (`wld:`, `wc:`, `worldchain:`), CAIP-10 (`eip155:480:`), and EIP-681 `transfer` QR URIs, reject non-transfer contract call URIs, and fail closed on foreign-chain Safe prefixes (`eth:`, `arb1:`, `base:`, etc.).
- **Zero Infinite Approvals (`SC1–SC3`):** `uint160.max` is rejected on the `TandaRouter` lane; `ttl <= 300s` (`DEFAULT_DEPOSIT_TTL = 120s` outside World App); `approved == pulled == credited`; residual Permit2 allowance cleared in-tx (`SC2`).
- **Chain-Derived Witness Cards (`GuardianVisionCard` & `ConfirmPreview`):** Pre-sign cards derive solely from chain state + Permit2 payload (`src/lib/guardianCard.ts`), render human TTL/spender/`$0.00 protocol fee` pills, run a live 1-second TTL countdown that auto-locks signing at `0s`, clarify `Wallet spend: 0.00` on incoming/non-funding escrow operations (`confirm-zero-outflow`), and fail closed on unknown tokens, mismatched assets, expired windows, or over-asks.
- **Zero Raw Error Leaks (`src/lib/txErrorNarrator.ts` & `src/lib/deadEnds.ts`):** Every browser & MiniKit error taxonomy code (`insufficient_balance`, `wrong_network`, `account_mismatch`, `not_ready`, `not_signed_in`, `daily_limit`, `contract_not_allowed`, `simulation_failed`) maps to calm human recovery guidance without raw internal keys.
- **AA & Router-Agnostic Receipt Decoding (`src/lib/chainBillCreated.ts`):** `billCreatedFromReceipt()` verifies `status === "0x1"` and authenticates `BillCreated` logs strictly by `log.address === factory` (`topic0`), supporting `TandaBillFactory`, `TandaRouter`, ERC-4337 `EntryPoint`, `Safe`, and EIP-7702 outer `tx.to` envelopes across multi-RPC failover (`Alchemy -> dRPC -> Tenderly`).
- **Unstoppable Self-Rescue (`I-1..I-3`, `A10`):** Zero custody, `$0.00` (`0 bps`) live MVP protocol fee, and structurally unpausable `confirm / execute / claim / refund / refundExpired` (72-hour self-rescue with `0` TandaHBS penalty).

---

## 4. 7-Gate Verification Contract

Every `VPGB` change in `tanda-miniapp` must pass all 7 CI gates before merge:

1. `python3 scripts/ssot_check.py`
2. `npx tsc --noEmit`
3. `npm test`
4. `npm run test:goldens`
5. `node e2e/lifecycle_leg.mts --mock`
6. `NEXT_PUBLIC_TANDA_CHAIN_ID=480 npm run build && npm run build`
7. `python3 scripts/c6_testnet_string_gate.py --mainnet`

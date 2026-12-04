# Mainnet 480 Functional & Design Test Runbook — Micro-Value Bills (Track C item 4)

Owner brief 2026-12-04 · Flux COMMAND 4 · Executed-By lane: Nimbus · Approver: Flux.

Goal: populate World Chain **Mainnet (480)** Explorer with real, verifiable receipts through
four micro-value bills so `app.tandabill.world/explorer` renders non-zero BEFORE any Track C
Portal screenshot is taken. Every artifact here is a falsifiable on-chain assertion.

## 0. Pinned coordinates (single-source: `src/config/deployState.ts` @ main, DEPLOY_STATE_480)

| Item | Address / ref |
|---|---|
| Chain | 480 (`0x1e0`) — World Chain Mainnet |
| TandaRouter | `0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6` |
| TandaBillFactory | `0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691` |
| TandaBillV2 (impl) | `0x783661CB862b5044Ad9F0BE8a4AFb4E91041d95a` |
| USDC (480) | `0x79A02482A880bCE3F13e09Da970dC34db4CD24d1` (6 dec) |
| WLD (480) | `0x2cFc85d8E48F8EAB294be644d9E25C3030863003` (18 dec) |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| Max Permit2 TTL | 300 s (SC1) |
| Hold constants | settlement confirm window 1 h · MAX exit 72 h |
| Deployer (lineage) | `0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F` (nonce 3) |
| RPC | `https://worldchain-mainnet.g.alchemy.com/public` (eth_getLogs ≤100 blk/call) |
| Explorer | Worldscan 480 (Blockscout) — trio keyless-verified |

Router write surface (from `src/abi/TandaRouter.json`):
`createBill(address token,address[] seats)->address` ·
`fundFrom(address bill,address token,uint256 amount)` ·
`confirm(address bill,uint256 sid)` · `execute(address bill,uint256 sid)` ·
`claim(address bill,uint256 sid)` · `refund(address bill,uint256 sid)` ·
`refundExpired(address bill)` (permissionless, after 72 h).

Contract-level note (design law, README kill-pass #2): bill **formation is not orb-gated** —
seats are plain EIP-55 addresses on-chain; World ID attestation is an app-surface soft gate.
That is what makes flows (a)–(d) swarm-executable end-to-end; the phone only owns the
MiniKit/World-ID sign-in UX path (§5).

## 1. Pre-flight (all [SWARM-WALLET], one pass)

1. `eth_chainId` == `0x1e0`; `eth_getCode` non-empty for router/factory/impl.
2. Wallet census on 480 for the two swarm EOAs (SW-A creator, SW-B second seat):
   `balanceOf(SW-A)` for USDC/WLD + `eth_getBalance`.
   Current ground truth (2026-12-04, this runbook's author): deployer wallet = 0.00298 ETH,
   0 USDC, 0 WLD → **insufficient**. 
   **[FLUX-DECISION · REAL-MONEY TRANSFER]** fund per §6 matrix (Flux approval authority per
   Full Authority Handover Amendment 1; no owner gate).
3. Permit2 allowances: none needed until §6 approves (exact-amount, TTL ≤300 s; approve+pull
   atomically inside each fund step — never pre-arm).

## 2. Script A — Active partially-funded escrow bill (USDC)

| Step | Action | Tag |
|---|---|---|
| A1 | `router.createBill(USDC_480, [SW-A, SW-B])` → capture returned bill addr + `BillCreated`/`BillInitialized` (clone topic `0x24dc5ada…`) | [SWARM-WALLET] |
| A2 | SW-A: Permit2 exact-approve → `router.fundFrom(bill, USDC_480, 50_000)` ($0.05 of $0.10) → `SeatAdded` `0x4e34be87` (uint256,address,uint64) | [SWARM-WALLET] |
| A3 | STOP. Do not fund SW-B. Bill must rest in partially-funded state for Explorer/Screenshot 1. | [SWARM-WALLET] |
| A-assert | `/api/bill-status/<bill>` shows phase=funded-partial, 1/2 seats; Explorer shows bill with escrow locked; Worldscan shows A1+A2 receipts. |

## 3. Script B — Full USDC settlement (happy path)

| Step | Action | Tag |
|---|---|---|
| B1 | `createBill(USDC_480,[SW-A,SW-B])` | [SWARM-WALLET] |
| B2 | Both fund 50_000 each (approve→fundFrom per seat, TTL ≤300 s) | [SWARM-WALLET] |
| B3 | SW-A `confirm(bill,sid)`; SW-B `confirm(bill,sid)` | [SWARM-WALLET] |
| B4 | `execute(bill,sid)` → payout; SW-B `claim(bill,sid)` if payout is pull-mode | [SWARM-WALLET] |
| B-assert | Home "Latest settled" pill renders THIS bill (real 480 data); Explorer count ≥1 settled; Worldscan `SettlementExecuted`. |

## 4. Script C — Full $WLD settlement

Same ladder as B with `WLD_480`, amounts 1e17 (0.1 WLD) total / 5e16 per seat.
WLD is 18-dec — verify `decimals()` before approving exact units.
C-assert: Explorer bill row shows `$WLD` chip; Worldscan token-transfer matches escrow in/out.

## 5. Script D — Cancel / refund protection

| Step | Action | Tag |
|---|---|---|
| D1 | `createBill(USDC_480,[SW-A,SW-B])`; SW-A funds 100_000; nobody confirms | [SWARM-WALLET] |
| D2a | After 1 h window lapses OR at 72 h cap: SW-A calls `refund(bill,sid)` (seat exit) or anyone `router.refundExpired(bill)` at cap | [SWARM-WALLET] |
| D2b | Parallel UX path: run D1–D2 **inside World App** on the owner's phone (MiniKit sign-in, fund sheet, refund button) | [PHONE-SMOKE @d3b0m3n] |
| D-assert | SW-A USDC balance back to pre-bill exact amount (`balanceOf` delta == -gas-exempt 0); clone shows refunded phase; Explorer + Worldscan show refund event. Zero-fee, exact-amount proof for the FAQ claim. |

## 6. Funding matrix (micro-value; totals per swarm treasury wallet)

| Asset | Needed | Why |
|---|---|---|
| USDC 480 | 0.30 | A 0.10 + B 0.10 + D 0.10 (D returns to treasury at refund) |
| WLD 480 | 0.30 | C (returns possible via refund lane if C is cancelled) |
| ETH 480 | ~0.01–0.02 | ~25–40 writes; deployer wallet already ≈0.003 |

**[FLUX-DECISION]** approve treasury→SW-A/SW-B transfer sizes; **[SWARM-WALLET]** executes.

## 7. Phone-only steps (World App / @d3b0m3n)

1. Sign-in through MiniKit `walletAuth` inside World App (RP flow; no swarm wallet can produce this).
2. One $0.10 USDC bill funded + confirmed + settled from the phone (owner final smoke, brief §7.3).
3. Optional WLD echo: 0.1 WLD split.
4. Screenshots of Home/Create/Bill come from this state (post Explorer-population gate only).

## 8. Execution notes

- Driver: Python + viem-equivalent `eth-account`/web3 signing against Alchemy RPC; each script
  emits a JSON receipt {flow, bill, txs[], block, asserts{}} appended to `proofs/` —
  recomputed from chain readback, never from intent.
- After merge+deploy of PRs C+D: run A→B→C→D, poll `/api/live-status` + Explorer DOM until
  non-zero, then unfreeze Track C captures.
- Failure law: 2 attempts max per script, then [ESCALATE TO FLUX] with traceback + ruled-out list.

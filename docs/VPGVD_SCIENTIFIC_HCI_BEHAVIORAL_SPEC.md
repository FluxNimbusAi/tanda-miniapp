# VPGVD Scientific HCI, Behavioral Economics & Unified 5-Tab Architecture Spec

**Owner:** VP Guru of Visual Design (`vpg_visual_design` · CIC Guru Charter `t_9d113001`)  
**Scope:** `FluxNimbusAi/tanda-miniapp` (Canonical 5-Tab App: `Home | Save | New | Learn | Profile`)  
**Palette:** Night Ledger v2 — Obsidian (`#090B10` / `#0B0D12`), Barbie Pink (`#FF3B9A`), Zima Blue (`#38BDF8`), Bitcoin Orange (`#F7931A`)

---

## Part 1: Empirical & Scientific Foundations of High-Retention Financial UX/UI

TandaBill resolves the core fintech HCI paradox: supporting multi-party escrow, itemized tax/tip allocation, N-1 group tab netting, TandaSave Morpho reserves, and `$TANDA` participation proof while matching consumer P2P immediacy with near-zero extraneous cognitive load.

### 1.1 Cognitive Load Theory (Sweller) & 3-Layer Progressive Disclosure
Working memory holds $4 \pm 1$ novel information chunks simultaneously (Cowan, 2001):
- **Primary Layer (Novice Default):** Renders only **Who**, **How Much**, and **What For**, with equal split pre-selected and 6 instant amount presets (`\$5`, `\$25`, `\$50`, `\$100`, `\$200`, `\$250`).
- **Secondary Layer (Contextual Expansion):** Advanced itemized tax/tip math and multi-party N-1 group debt simplification live inside closed-by-default `<details>` drawers (`ScientificSplitDrawer`), zero-clutter on initial render.
- **Tertiary Layer (Verified Standing & Programmable Flow):** Multi-seat circles, Morpho reserves (`TandaSave`), and Human Standing verification (`World ID`) link cleanly via single-action WIIFM doors.

### 1.2 Quantitative Psychophysics Laws
1. **Hick-Hyman Law ($T = b \cdot \log_2(n + 1)$):** Primary decision views cap at **1 dominant primary CTA** (`#FF3B9A` Barbie Pink) and **$\le 3$ structured next-step doors** (WIIFM Strip).
2. **Fitts's Law ($MT = a + b \cdot \log_2(2D / W)$):** Primary transactional triggers (`Split in Escrow`, `Create Bill`, `Hold to Confirm`, `Verify`) use `min-h-[48px]` touch targets anchored in the lower mobile thumb zone; all interactive controls, preset chips, and accordion summaries respect the `>= 44x44px` accessibility tap floor.
3. **Doherty Threshold ($< 400\text{ ms}$):** Every interaction triggers immediate visual + optimistic UI state feedback and `< 100ms` hardware haptics (`fireHaptic`) decoupled from asynchronous on-chain settlement.

### 1.3 Behavioral Economics & Social Money Ethics
- **Kahneman-Tversky Loss Aversion ($\lambda \approx 2.25$):** Debt/settlement prompts use calm, group-harmony restoration copy (`"Settle 24.00 USDC to close Taco Tuesday"`), strictly banning punitive debt-shaming language or coercive urgency.
- **Ethical Habit Loop:** Variable feedback comes from shared social closure receipts, `$0.00` split protocol fees, and verifiable participation proofs (`$TANDA`), with **zero streaks** and zero dark-pattern engagement traps.

---

## Part 2: Calibrated Positive Friction & Mathematical Integrity

### 2.1 Calibrated Positive Friction (`assessPositiveFrictionCeremony`)
| Transaction Type & Size | Ceremony Mode | Fee Disclosure | Behavior |
| :--- | :--- | :--- | :--- |
| Outflow `< $100` USD-eq (`USDC` or `WLD @ $0.40`) | `instant_tap` | `Fee: $0.00` | Single-tap `48px` primary button (`< 100ms` haptic + confirm) |
| Outflow `>= $100` USD-eq (`createBill`, `fundSeat`, `deposit`) | `hold_to_confirm` | `Fee: $0.00` | `1.2s` (`1200ms`) compositor `scaleX` tactile hold + keyboard/checkbox accessibility fallback |
| Inflows, Claims & 72h Self-Rescue (`claimSettlement`, `refundSettlement`, `refundExpired`, `confirmSettlement`, `executeSettlement`) | `instant_tap` | `Fee: $0.00` | Always zero friction regardless of bill amount |

### 2.2 Fixed-Point `BigInt` Determinism & N-1 Graph Simplification
- Floating-point currency math is banned (`0` IEEE 754 floats for balances/shares). All currency arithmetic uses integer atomic units (`10^6` for `USDC`, `10^{18}` for `WLD`).
- **Proportional Itemized Allocation:** Tax and tip allocate strictly proportionally to each participant's subtotal using Hamilton largest-remainder method + deterministic round-robin remainder rotation so $\sum \text{Shares}_i = \text{Subtotal} + \text{Tax} + \text{Tip}$ to the exact atomic unit.
- **Min-Cash-Flow Clearing:** Circular group balances across $N$ members reduce to $\le N - 1$ minimum settlement transfers while maintaining deterministic ordering.

---

## Part 3: Invisible-Chain Rule & Web3 Translation

Standard user screens eliminate raw protocol jargon (`gas`, `gwei`, `nonce`, `seed phrase`, `RPC`, `smart contract`, `revert`, raw `0x...` hex strings) enforced statically by `scanUiCopyForScienceViolations`:
- Sponsored transaction submission delivers `$0.00` user split fee and instant readable status semantics.
- Biometric passkey confirmation + World ID Human Standing (`profile-worldid-verify`) elevate fair escrow caps transparently without exposing private balances or ledger histories.

---

## Part 4: Category 5 Unified 5-Tab UX & Pre-Commit Gate

### 4.1 Category 5 Deliverables (`tanda-miniapp@19a34c5f`)
1. **Above-the-Fold Trust Hero (`/`)**: Compact preset chips into a single horizontal scroll strip so `showcase-ring-score` renders above the `390x844` mobile fold, followed on `score > 0` by a 3-Door WIIFM Next-Step Strip (`/create`, `/save`, `/save#tandariver` or `/profile#worldid-verify`).
2. **P0 Live 404 External Link Repair (`/learn`, `/circles`)**: Point TandaSave (`#save`), `$TANDA` Rewards (`rewards/`), and Trust Weights (`trust/`) links to verified live destinations.
3. **Global `HeaderAccountPill` & `/profile` Parity**: Signed-in header surfaces `@username` + `#FF3B9A` `HBS {score}/100 ({bandId})` -> `/profile#standing-statement` + `#38BDF8` `Sign Out` across all 5 tabs; `/profile` adds signed-out `#worldid-verify`, hides redundant `profile-open-in-wa` when signed in, and prepends `[My Wallet]` chip `#1` in `HbsTrustCard`.
4. **Trust-Visibility Delight Cues**: Shared-History Seat Chips on `/create` (`Settled N splits together`) and Live-Bill Consensus Heartbeat Dots (`bill-consensus-heartbeat`) on `BillScreen`.

### 4.2 Mandatory 4-Step Pre-Commit Reflection Loop
1. **Novice vs. Power Test:** Can a first-time user complete `/`, `/create`, or `/profile` in one glance while power users reach itemized/netting tools within two taps?
2. **Cognitive & Protocol Leak Scan:** Are all screens clean under `scanUiCopyForScienceViolations`, `ssot_check.py`, and `c6_testnet_string_gate.py --mainnet`?
3. **Edge-Case Financial Determinism Check:** Do uneven splits, zero/single-seat totals, WLD `$0.40` thresholds, and circular tabs conserve every atomic unit?
4. **Security & Invariant Check:** Are outflows `>= $100` calibrated with `$0.00` fee disclosure, idempotency-guarded, and claims/72h refunds frictionless?

# REWARDS & TRUST — Single Source of Truth (SSOT)

**Status:** Active Canonical Specification (`TandaHBS` v0.3 / Two-Part v2.1 + Community River v2.1)  
**Cross-Repo Authorities:** `FluxNimbusAi/tanda` (`docs/TANDAHBS_TRUST_BANDS_V03.md`, `docs/TANDAHBS_VOCABULARY_LOCK.md`, `docs/TANDA_RIVER_ULTIMATE_SPEC_V2.md`, `docs/TANDA_RIVER_COPY_WATERMARK.md`, `docs/COMMUNITY_CONTRIBUTION_AND_CUSTODY_CHARTER.md`)

Where any older memo disagrees with this document on trust bands, checkout currency separation, or `$TANDA` Community River design, this document governs on `tanda-miniapp`. Feedback pipeline SLA and inbox routing remain governed by `docs/USER_VALUE_CHARTER.md`.

---

## 1. Canonical System Name & Two-Part Trust Model (`TandaHBS`)

Every user-facing surface and internal API uses **TandaHBS** (`schema: tandahbs-two-part/v2`).

1. **Part I — Multi-Chain Wallet Hygiene (Independent of TandaBill):**
   - Evaluates read-only batch JSON-RPC telemetry across 6 EVM networks (**World Chain `480`**, **Ethereum `1`**, **Base `8453`**, **Arbitrum One `42161`**, **OP Mainnet `10`**, **Polygon PoS `137`**) with zero third-party indexing paywalls.
   - Four qualitative pillars: Multi-Chain Ecosystem Breadth, All-Time Tx Depth & Vintage, Economic & Stablecoin Posture, and Contract Hygiene & Risk Shield (`v2.1` entity-aware EOA vs. Smart Contract / AA framing).
   - **Confidential IP Guard:** Production weights and calibration bounds stay strictly inside encrypted server-side `TANDAHBS_PROPRIETARY_PROFILE_V1` (private `FluxNimbusAi/agentmail-receiver`); public repositories retain only neutral `0.25` CI placeholders.
2. **Part II — Chain-480 TandaBill Cooperative Activity:**
   - Evaluates verified Chain-`480` group bill settlements (one-tap claims), distinct counterparties under `[A1]` rolling 4-epoch cycle netting, 72-hour the 72h automatic refund self-rescue stewardship, and World ID Proof-of-Humanity anchors.
   - **World Chain `480` PoH Non-Bypass Law:** External L1/L2 transaction history improves Part I clarity without unlocking higher `B2–B5` TandaBill escrow ceilings; escrow bands unlock solely through Chain-`480` settlements and World ID verification.

---

## 2. Canonical 5-Band Caps, Three Neutral Classes & PSTI

| Band | Label | Verified Human (`USDC`) | Guest / Guest (`USDC`) | Sponsored Agent (`USDC`) | Threshold (`settled / peers / clean epochs`) |
|---|---|---|---|---|---|
| **B1** | first trust | `50` | `25` | `0` | `0` / `0` / `0` (cold start) |
| **B2** | steady hands | `250` | `100` | `0` | `3` / `2` / `2` |
| **B3** | proven pattern | `1,500` | `300` | `150` | `10` / `4` / `4` |
| **B4** | anchor status | `5,000` | `500` | `750` | `25` / `8` / `8` |
| **B5** | full faith | `15,000` | `500` | `2,500` | `60` / `15` / `16` |

### Hard Invariants (Non-Tunable)
1. **Positive Sum Trust Inequality (PSTI):** Above cold-start `B1`, unlocked per-bill escrow caps sit strictly below earned standing (`earnedStandingUsdc > capUsdc`) so breaching a cap forfeits more value than the breach moves. Fresh wallets always begin at `B1` with `reset_advantage_usdc == 0`.
2. **Three Neutral Actor Classes:**
   - **Verified Humans:** World ID PoH unlocks `B1–B5` (`50` to `15,000 USDC`) and `1.00x` Phase-1 shadow River accrual.
   - **Guests:** Unverified humans splitting bills receive **zero judgment and equal escrow safety**, capped at the CODEC ceiling `25 / 100 / 300 / 500 / 500 USDC` (`$500` maximum) with `0.40x` provisional accrual unlocked retroactively once verified.
   - **Bounded Human-Backed Agents (HBAs):** Sponsored agents obey `cap <= min(mandateCap, bandColumn, rolling24hRemaining / n)` with instant `0`-cap mid-flight revocation; standalone bots without a human sponsor cap permanently at `$250` and draw `0.0` `$TANDA` River accrual.
3. **Founder Neutrality (`FounderExcluded`):** `0xb3d6c7745d84bcd845dbbc996994fe698dd171f8` holds zero custody keys, cannot receive `TandaToken` genesis vaults, and stays pinned to `B1` (`50 / 25 USDC`) and `0` `$TANDA` River leaves.

---

## 3. `[A4]` Self-Rescue Law ("Using Your Exit Ramp Is Never Held Against You")

- A participant who funds an escrow seat and later exercises the permissionless 72-hour the 72h automatic refund exit after counterparties fail to complete **never** suffers a TandaHBS standing or clean-epoch penalty (`standingPenaltyUsdc == 0`, `epochPenalty == 0`).
- Attribution distinguishes initiator abandonment from victim self-rescue: the 72h automatic refund callers retain full standing and earn Spring-4 public-good stewardship credit.

---

## 4. Sacred Checkout Separation & `$TANDA` Community River v2.1 Role

- **Settlement Currencies (Forever Separated):** TandaBill escrow bills settle exclusively in **USDC** and **WLD** via one-tap claims pull payouts and 72-hour the 72h automatic refund self-rescue. `$TANDA` never enters escrow funding, Permit2 batches, or World Dev Portal allowlists.
- **Zero-Fee MVP:** Live `TandaBillV2` and `TandaRouter` contracts charge **`$0.00` (`0 bps`)** protocol fees. Any post-V1 protocol service fee is an explicit `[HUMAN_GATE]` owner decision (`d3b0m3n`) before shipping.
- **Supply & Four-Spring River Design Direction:**
  - `TandaToken.sol` mints a fixed `33,000,000` `$TANDA` once at constructor genesis (`98.0%` = `32,340,000` `communityRiverVault`, `2.0%` = `660,000` proportional `polVault`, `0%` founder/team/investor) with zero `mint()` function and `FounderExcluded()` hard-reverts.
  - Today, `$TANDA` runs strictly as **Phase-1 non-transferable Shadow Ledger accounting** (`extractable_market_usd == 0.0`, deterministic epoch Merkle roots).
  - Under the four-spring River v2.1 design (`65%` concave pairwise-saturated work, `20%` 4-epoch active trickle with cycle netting, `10%` atomic nullifier-once ascent + FIFO carry-over, `5%` public-good stewardship), recognition is earned solely by verified participation—with **zero streaks**, zero passive return on held balances, and no public rank leaderboards.
- **Presentation Law:** *"Would this still be worth it if nobody could see anyone else's number?"* Counterparty band clarity appears only where it protects participants before entering a bill; no streaks or competitive leaderboards ship anywhere.

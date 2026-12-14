# VPG of Try TandaBill: Symbiotic Demo and App Kaizen Playbook

Status: **Canonical VPG Runbook (`v3` · Wave 108)** · Authority: **FluxNimbusAi Swarm & VPG-Try-TandaBill** · Primary Surfaces: `/learn` (`LearnHub`, `/try` 308 redirect), `/api/og/try`, `/`, `/create?preset=micro`, `/api/ce-kaizen`, `tandabill.world/#playground`, `fluxnimbusai.com/tandabill/`

---

## 1. Research Synthesis: PhD HCI, Behavioral Economics & Web3 Principles

Across peer-reviewed fintech HCI (Sweller Cognitive Load Theory, Cowan `4±1` working memory chunks, Hick-Hyman decision latency, Fitts's Law motor ergonomics, Doherty `< 400ms` feedback), Behavioral Economics (Kahneman-Tversky loss aversion, Thaler mental accounting, Prelec-Loewenstein pain of paying, Eyal/Fogg habit loops), and non-custodial Web3 UX, six principles govern high-trust onboarding:

1. **Progressive Disclosure & Interactive Exploration (`3` steps / `<= 4` clusters):** Compact interactive flows outperform passive 7+ step tours (~72% vs ~16%). `/try` redirects (`308`, preserving `door`, `who`, `lang`, `persona`, `invited`) straight into `/learn` (`LearnHub`), pairing a single clean 2-card hub with optional deep drawers.
2. **The Invisible-Chain Rule (Human Semantics First):** Standard novice screens translate contract mechanics (`gas`, `gwei`, `nonce`, `seed phrases`, `rpc`, `smart contracts`, `revert`, `0x...` hexes) into plain financial outcomes: funds locked in shared escrow, one-tap verifiable receipts, and automatic 72h self-rescue.
3. **Integer-Only Monetary Math (`BigInt` `10^6` Micro-USDC):** Floating-point currency math is banned. Both `LearnHub` and `AdventureJourney` share `@/lib/splitMath` (`splitEvenly`) and `@/lib/settlementVector` (`formatUnits6`), verifying exact remainder distribution across seats (`sum === totalUnits`) with zero rounding drift.
4. **Fitts's Law (`>= 48dp`) & Calibrated Positive Friction (`1.2s` Hold-to-Confirm):** Primary transactional CTAs use `min-h-[48px]` touch ergonomics. Micro splits stay 1-tap, while macro splits (`>= $500`) progressively disclose an interactive `1.2s` Hold-to-Confirm rehearsal so users experience protective ceremony without slowing routine flows.
5. **Dignity, Non-Punitive Rescue & Falsifiable Proof:** Guests (`25/100/300/500/500 USDC`), Verified Humans (`50/250/1,500/5,000/15,000 USDC` B1-B5), and Bounded Agents (`$250` solo / `$2,500` sponsored HBA) see transparent caps, `[A4]` 72h zero-penalty exit guarantees, and real Chain-480 receipts.
6. **Closed-Loop Kaizen ("You Flagged It -> We Shipped It"):** Gate-0 screened CE pulses (`/api/ce-kaizen`, `immediateHbsPoints: 0`, `untrustedDataOnly: true`) route friction hotspots into targeted App & Learn PRs surfaced in `SHIPPED_CE_LOOPS` (`KZ-SHIPPED-01..06+`).

---

## 2. Reconciled SSOT & PhD Spec Guardrails (Adopt vs. Hold)

| Spec Pillar | Status | Boundary Rule |
| :--- | :--- | :--- |
| Cognitive Load (`<=4` chunks), Hick-Hyman, Fitts `>=48px`, Doherty `<400ms` | **ACTIVE** | Compact `/learn` (`LearnHub`) 2-card layout, single dominant CTA (`min-h-[48px]`), instant state transitions |
| Invisible-Chain Copy + Integer `BigInt` Split Math (`splitEvenly`) | **ACTIVE** | Verified automatically by Pillar 6 in `scripts/vpg_try_kaizen_audit.mjs` |
| Calibrated Positive Friction (`1.2s` Hold-to-Confirm on `>= $500`) | **ACTIVE** | Progressive disclosure inside `LearnHub` when macro preset `$500` is selected |
| Group Streaks, Deposit Slashing, Reputation Decay | **EXCLUDED** | Banned by `REWARDS_TRUST_SSOT` (`zero streaks`) and `[A4]` 72h Self-Rescue zero-penalty immunity |
| Passive Yield Rebates on Checkout / `$TANDA` in Escrow | **EXCLUDED** | Checkout remains `USDC`/`WLD` only (`$0.00` MVP fee); `TRAIN-2` stays paused; TandaSave remains isolated in `/save` |

---

## 3. Symbiotic Hotspot-to-App Mapping (`symbioticKaizenQueue`)

`getCeKaizenDigest()` in [ceKaizenAirlock.ts](../src/lib/ceKaizenAirlock.ts) ranks non-`"clear"` pulses (`simpler`, `idea`, `bot`) by friction topic or focus step and maps each hotspot straight to the owning App surface:

- **`approvals` / `step_1`** -> `/create & TxLane Permit2 copy`: Clarify single-bill 5-minute approval bounds and exact-share math.
- **`refund-72h` / `step_2` / `step_3`** -> `/bills/[id] & StewardshipCloseoutCard`: Clarify 1h safety hold vs 72h automatic refund self-rescue and one-tap claims.
- **`hbs-progression`** -> `/profile, HbsTrustCard & /learn`: Clarify `B1`-`B5` (`3/10/25/60`) milestones, `[A4]` 72h rescue immunity, and PR-eligible contribution lanes.
- **`guest-limits`** -> `/profile & HbsTrustCard`: Keep Guest (`$25-$500`) vs Verified Human B1-B5 (`$50-$15,000`) rules calm and clear.
- **`invite-flow` / `step_0`** -> `/create & worldUsernames`: Improve `@username` resolution, `?to=` prefill validation, and invite preview clarity.
- **`agent-json`** -> `/api/hbs-standing & /mcp`: Refine Chain-480 JSON calldata snippets and `$250` solo HBA mandate documentation.

---

## 4. 4-Step Pre-Commit Reflection Loop & Daily Audit Gate

Before opening any PR touching `/learn`, `/try`, or `AdventureJourney`, run all four checks plus the CLI verification suite:

1. **Novice vs. Power Test:** Can a non-crypto visitor complete the equal split happy path at one glance while unlocking macro (`$500+`), pillar deep dives, and 4-locale guides within two taps?
2. **Cognitive & Web3 Leak Scan:** Zero `gas`, `gwei`, `nonce`, `seed phrase`, `rpc`, `smart contract`, `revert`, or raw `0x...` hexes in novice views.
3. **Financial Determinism Check:** Exact integer `BigInt` allocation (`splitEvenly`) verified against rounding remainders and calibrated positive friction resets cleanly across presets.
4. **Security & SSOT Gate:** Zero banned terms (`ssot_check.py`), zero testnet leaks (`c6_testnet_string_gate.py --mainnet`), `6/6` VPG pillars green, and `provgate` cross-agent trailers on every commit.

Run from `/home/antigravity/FluxNimbusAi/tanda-miniapp`:

```bash
node scripts/vpg_try_kaizen_audit.mjs --offline-self-test
node scripts/qcfix_spotcheck.mjs --offline-self-test
python3 scripts/ssot_check.py
python3 scripts/c6_testnet_string_gate.py --mainnet
npx tsc --noEmit && npm run lint && npx vitest run && npm run test:goldens && npm run build
```

When shipping any PR derived from user feedback or live hotspot triage, append a concise entry to `SHIPPED_CE_LOOPS` inside `src/lib/ceKaizenAirlock.ts` referencing the PR number or Swarm-Card so both `/learn` and `/tandabill/rewards/` reflect real, customer-driven improvements.

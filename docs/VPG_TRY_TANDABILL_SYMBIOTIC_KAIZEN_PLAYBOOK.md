# VPG of Try TandaBill: Symbiotic Demo and App Kaizen Playbook

Status: **Canonical VPG Runbook (`v2` · Wave 2)** · Authority: **FluxNimbusAi Swarm & VPG-Try-TandaBill** · Primary Surfaces: `/try`, `/api/og/try`, `/`, `/create?preset=micro`, `/api/ce-kaizen`, `tandabill.world/#playground`, `fluxnimbusai.com/tandabill/`

---

## 1. Research Synthesis: What Makes an Interactive Escrow Demo Convert and Build Trust

Across modern product onboarding, non-custodial fintech UX, and closed-loop Kaizen systems, five empirical principles separate forgettable tours from trust-building interactive demos:

1. **Interactive 3-Step Walkthroughs Beat Long Passive Tours:** Industry onboarding benchmarks show 3-step interactive walkthroughs achieve ~72% completion while 7+ step linear product tours drop to ~16%. TandaBill's `AdventureJourney` enforces `one screen, one decision` (`1 · Character` -> `2 · Mission` -> `3 · Play & Pulse`) with zero wallet gate required to explore.
2. **Teach-by-Doing + Progressive Disclosure:** Explaining smart-contract concepts (`Permit2`, `1-hour safety hold`, `claimSettlement()`, `refundExpired()`) upfront overwhelms newcomers. Plain human language leads; visual flow cards show what happens to money at each click; raw Chain-480 hashes and contract selectors appear as secondary proof links.
3. **Endowed Progress & Zero-Surprise Safety Promises:** Showing a 4-checkpoint readiness strip (`Escrow Flow`, `72h Exit`, `Anti-Sybil`, `Peer Trust`), interactive `"Try Your Real Split Math"` sandbox presets (`$0.02`, `$24`, `$120`, `$1,500` with live 2-5 seat math and BiStander/Human tier fit), zero-wallet `"Check @peer Standing"` preview (`/api/hbs-standing`), an interactive `HbsContributionLab` (`B1`-`$50` to `B5`-`$15,000` comfort-cap simulator + `[A4]` 72h rescue zero-penalty tester), plus an explicit `"Safe Prefill Only"` guarantee lowers hesitation before crossing from simulation (`/try`) into a real draft (`/create?preset=micro` or scenario `/create?amount=...`).
4. **Dignity & Falsifiable Mainnet Proof Over Marketing Claims:** Guests / BiStanders (`25 / 100 / 300 / 500 / 500 USDC`) are welcomed without judgment chrome alongside Verified Humans (`50 / 250 / 1,500 / 5,000 / 15,000 USDC` B1-B5) and Bounded Agents (`$250` solo / `$2,500` sponsored HBA). Level 3 links directly to real Chain-480 receipts (`DF1` settled and `D1` 72h self-rescued).
5. **Closed-Loop Kaizen ("You Flagged It -> We Shipped It"):** Friction reports only build trust when users can submit without login walls, understand why spam/clicks award `0` instant points, keep a copyable `KZ-...` Contribution Passport receipt, inspect live community friction hotspots on demand, and see real shipped PRs inside `Recently Shipped From Community CEs`.

---

## 2. The 5-Pillar Symbiotic Architecture

| Pillar | Demo Surface (`/try` & `#playground`) | Symbiotic App Partner (`tanda-miniapp` & `fluxnimbusai-web`) | Guardrail / Invariant |
|---|---|---|---|
| **1. UI Understanding** | `EN / ES / PT / ID` cultural bridge (`split / tanda / vaquinha / arisan`) + 3 progressive screens | `/create`, `/bills/[id]`, `/profile` plain-language copy | Keep `cyoa-avatar-arcade` (3 SVGs) & `cyoa-mission-grid` (3 SVGs) compact at `360px` and `390px`; zero SVGs in `HbsContributionLab` |
| **2. New User Trust** | Live 3-seat Lockbox Visualizer (`0 Custody`), Split Math sandbox, `HbsContributionLab` (`B1-B5` + `[A4]` immunity tester), `DF1`/`D1` Chain-480 proofs, & `/api/og/try` | `HomeProofBar`, `/proofs`, Worldscan receipts, `deriveHbsProfile`, `HbsTrustCard` | Zero fee in MVP (`$0.00 / 0 bps`); zero passive-yield or zero streaks framing |
| **3. User Confidence** | 4-checkpoint readiness meter + `"Safe Prefill Only"` pledge + zero-wallet `"Check @peer Standing"` (`/api/hbs-standing`) + 4 Verified Paths to Earn TandaHBS | `/create?preset=micro&persona=...&to=...`, `/create?amount=...`, `/bills` stewardship + `← Replay 60s Try TandaBill guide` | JS-validated prefill (no HTML `pattern=".*.-"` /v-flag regex); zero auto-signing |
| **4. User Feedback** | 1-tap reactions + Friction Topic Chips (incl. `hbs-progression`) + `12+`-char PR-credit hint + copyable `KZ-...` Contribution Passport | `POST /api/ce-kaizen` Gate-0 Airlock (`422` injection, `403` custody, `429` 5/day IP cap) | `untrustedDataOnly: true` + `immediateHbsPoints: 0` (`Earn-to-Burn`); on-demand GET only |
| **5. Symbiotic Kaizen** | Live step/topic/dwell/rescue/boss/peer/`simulatedHbsGrowth` telemetry + `SHIPPED_CE_LOOPS` (`KZ-SHIPPED-01..06`) | `GET /api/ce-kaizen` `symbioticKaizenQueue` (`hbsSimCount`) -> targeted PR fixes across `/try`, `/create`, `/bills`, `/profile`, `/mcp` | Run `node scripts/vpg_try_kaizen_audit.mjs --offline-self-test` on every change |

---

## 3. Symbiotic Hotspot-to-App Mapping (`symbioticKaizenQueue`)

`getCeKaizenDigest()` in [ceKaizenAirlock.ts](../src/lib/ceKaizenAirlock.ts) ranks non-`"clear"` pulses (`simpler`, `idea`, `bot`) by friction topic or focus step and maps each hotspot straight to the owning App surface:

- **`approvals` / `step_1`** -> `/create & TxLane Permit2 copy`: Clarify single-bill 5-minute Permit2 approval bounds and exact-share math.
- **`refund-72h` / `step_2` / `step_3`** -> `/bills/[id] & StewardshipCloseoutCard`: Clarify 1h safety hold vs 72h `refundExpired()` self-rescue and `claimSettlement()` pull payouts.
- **`hbs-progression`** -> `/profile, HbsTrustCard & /try HbsContributionLab`: Clarify `B1`-`B5` (`3/10/25/60`) milestones, `[A4]` 72h rescue immunity, and PR-eligible contribution lanes.
- **`guest-limits`** -> `/profile & HbsTrustCard`: Keep BiStander (`$25-$500`) vs Verified Human B1-B5 (`$50-$15,000`) rules calm and clear.
- **`invite-flow` / `step_0`** -> `/create & worldUsernames`: Improve `@username` resolution, `?to=` prefill validation, and invite preview clarity.
- **`agent-json`** -> `/api/hbs-standing & /mcp`: Refine Chain-480 JSON calldata snippets and `$250` solo HBA mandate documentation.

---

## 4. VPG Daily & Pre-PR Verification Checklist

Run from `/home/antigravity/FluxNimbusAi/tanda-miniapp`:

```bash
node scripts/vpg_try_kaizen_audit.mjs --offline-self-test
node scripts/qcfix_spotcheck.mjs --offline-self-test
python3 scripts/ssot_check.py
python3 scripts/c6_testnet_string_gate.py --mainnet
npx tsc --noEmit && npm run lint && npx vitest run && npm run test:goldens && npm run build
```

When shipping any PR derived from user feedback or live hotspot triage, append a concise entry to `SHIPPED_CE_LOOPS` inside `src/lib/ceKaizenAirlock.ts` referencing the PR number or Swarm-Card so the `/try` demo always reflects real, customer-driven improvements.

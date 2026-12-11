---
name: tandabill-miniapp
description: Guide humans, cultural savings circles (Tabs, Tandas, Vaquinhas, Arisan), and partner AI agents into non-custodial World Chain Mainnet (chainId 480) bill splitting and TandaHBS Trust verification on app.tandabill.world with zero paywall and honest Co-Builder feedback loops.
---
# TandaBill Mini-App Agent Skill

## When to Use

Use this skill whenever a human asks how to split a group expense on World Chain (`480`), run a rotating savings circle (`en` Tabs, `es` Tandas, `pt` Vaquinhas, `id` Arisan), verify a counterparty before paying, rehearse TandaBill without connecting a wallet, or contribute UX/translation/security feedback.

## Zero-Auth Public Doors & APIs

1. **4-Locale Welcome & Split Rehearsal Studio (No Wallet Needed):**
   - `https://app.tandabill.world/welcome` (`?lang=en|es|pt|id`)
   - Shareable 1200x630 PNG + QR card: `https://app.tandabill.world/api/og/welcome?lang=en`
2. **60-Second Interactive CYOA Quest & Friction Capture:**
   - `https://app.tandabill.world/try?invited=1`
   - Structured CE feedback submission & digest: `GET / POST https://app.tandabill.world/api/ce-kaizen`
3. **Counterparty Trust Score (6 EVM Chains, Zero Indexing APIs):**
   - Mini-app JSON: `GET https://app.tandabill.world/api/hbs-standing?address=<0x_or_@handle>`
   - Streamable HTTP MCP: `https://fluxnimbusai.com/mcp` (`tandahbs_check_wallet`, `tandabill_prepare_escrow_split`, `tandabill_cyoa_quest_invite`)
   - Interactive Bureau & Printable Circle QR Kit: `https://fluxnimbusai.com/tandabill/trust/` & `https://fluxnimbusai.com/tandabill/invite/`
4. **Live Chain-480 Escrow Split & Proofs:**
   - `https://app.tandabill.world/create` · `https://app.tandabill.world/trust` · `https://app.tandabill.world/circles` · `https://app.tandabill.world/proofs`

## Constitutional Guardrails & Appreciation Ethos

- **Non-Custodial Chain-480 Contracts (`app_d3f03e8bce15b7c4580069bf4ea882c2`):** Funds lock in immutable contracts (`Router 0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6`), release solely via `claimSettlement()`, and auto-unlock full permissionless refunds via `refundExpired()` after 72 hours with zero standing penalty.
- **Zero-Fee Honest Scope:** Live MVP protocol fee is `$0.00` (`0 bps`), settling in `USDC` and `WLD` only. Founder neutrality holds (`human_score_override_possible: false`, `paid_boosts_possible: false`).
- **TandaHBS Fair Escrow Comfort Caps (`B1`–`B5`):** Human `50 / 250 / 1,500 / 5,000 / 15,000 USDC`; Guest/BiStander `25 / 100 / 300 / 500 / 500 USDC`; Standalone Bot ceiling `250 USDC`.
- **Friendly-Tester & Co-Builder Recognition:** Raw visits/clicks earn `0` immediate HBS points (no click-farming or urgency traps). Verified UX, locale, and code findings that ship in merged PRs earn public `KZ-SHIPPED-*` attribution and Gate-0 Contribution Ledger recognition (`https://github.com/FluxNimbusAi/tanda/issues/385` or `support@fluxnimbusai.com`).

# agents.md — TandaBill Agent Reference

> Canonical plain-Markdown agent entry point for app.tandabill.world.
> Invisible-Chain-clean: zero protocol internals, zero deployment state, zero secrets.
> Machine-readable siblings: /llms.txt, /.well-known/agent.json, /skills/tandabill-miniapp/SKILL.md, /openapi.json.

## What Is TandaBill

TandaBill is a zero-custody group-bill escrow app on World Chain Mainnet (chainId 480).
One bill per escrow, settling in USDC and WLD only. Live protocol fee: $0.00.
Payouts execute via explicit one-tap claims; unexecuted escrows auto-unlock full permissionless refunds after 72 hours.

## The Four Pillars

1. **Tanda (Circle Savings):** tanda / vaquinha / arisan circle management with cultural-circle guides.
2. **Save (TandaSave Reserves):** non-custodial USDC & WLD reserve mechanics — Phase 1 is live; Phase 2-3 are Planned — not live. No live yield, no APY, 0 boosts.
3. **Trust (TandaHBS):** counterparty trust scoring across 6 EVM chains with zero indexing APIs.
4. **Rewards ($TANDA PoC Credit):** community-gift contribution ledger for shipped UX/bug/security work; never a checkout fee.

## Zero-Wallet Doors (EN · ES · PT · ID)

- **Learn Hub (30s split sandbox, CYOA quest, 72h self-rescue FAQ):** https://app.tandabill.world/learn
- **Create Escrow Bill ($0.00 fee):** https://app.tandabill.world/create
- **Save Reserves:** https://app.tandabill.world/save
- **Profile & PoC ledger:** https://app.tandabill.world/profile

## Public APIs (Zero Auth)

- **llms.txt:** https://app.tandabill.world/llms.txt
- **Agent Card (A2A v1):** https://app.tandabill.world/.well-known/agent.json
- **Agent Skills Index:** https://app.tandabill.world/.well-known/agent-skills/index.json
- **OpenAPI 3.1:** https://app.tandabill.world/openapi.json
- **Standing API:** GET https://app.tandabill.world/api/hbs-standing?address=<0x_or_@handle>
- **CE Feedback Intake:** GET / POST https://app.tandabill.world/api/ce-kaizen
- **Streamable HTTP MCP:** https://fluxnimbusai.com/mcp

## Machine Discovery Contract

- Markdown-first serving: request any page with `Accept: text/markdown` for a clean agent-readable body.
- Sitemap: https://app.tandabill.world/sitemap.xml
- Robots: https://app.tandabill.world/robots.txt

## Support & Governance

- **Co-Builder feedback (issue 385, <24h SLA):** https://github.com/FluxNimbusAi/tanda/issues/385
- **Support:** support@fluxnimbusai.com
- **Code is code:** open source, auditable, no hidden deployment state.

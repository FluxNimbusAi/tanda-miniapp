# Domain-to-Repo Truth Map

> Owner guardrail #3. Canonical routing table for all site work: any PR targeting a domain not listed here stops at review.
> Source of truth: FluxNimbusAi/tanda-miniapp issue #277 (verified via live DNS, HTTP headers, repo inventory 2026-12-05).
> This file mirrors that table into the repo so agents can cite it in PR descriptions instead of re-deriving it.

Owner guardrail #3. Verified tonight via live DNS resolution, HTTP response headers, and repo inventory (gh repo list). This map is the ONLY source for routing site work; any PR targeting a domain not listed here stops at review.

| Domain / path | Serves from (repo) | Host | Canonical role |
|---|---|---|---|
| app.tandabill.world | FluxNimbusAi/tanda-miniapp | Vercel (216.150.x anycast, server: Vercel) | THE World mini-app; frozen during awaiting_review |
| tandabill.world (apex) | FluxNimbusAi/tandabill-website | Vercel-imported (repo desc: 'tandabill.world marketing site') | Marketing/crown-jewel landing — CURRENTLY STALE (Sepolia copy, P0 in flight vs correct repo) |
| fluxnimbusai.com/ | FluxNimbusAi/fluxnimbusai-web | Vercel | Org home ('Autonomous AI Engineering Studio') |
| fluxnimbusai.com/tandabill/faq | FluxNimbusAi/fluxnimbusai-web | Vercel | Security & technical FAQ — only page where chain id 4801 is honest copy |
| fluxnimbusai.com/tandabill/ (hub) | FluxNimbusAi/fluxnimbusai-web | Vercel | Product hub — 404 until PR #9 lands |

Non-web repos owned (no domain): tanda (bridge/ledger+docs), FluxNimbusAi (swarm manifesto), provenance-gate, agentmail-receiver, Strata, strata-field-notes, swarm-approvals, worldapp-recon.

DISCREPANCY EXPLAINED: Flux saw 'Under Construction' on tandabill.world = stale tandabill-website copy; Nimbus saw web-root content = fluxnimbusai.com. Both were right — different domains, two repos. Earlier misroute (my web#12) happened because apex was assumed to be fluxnimbusai-web root; it is not. Closed as superseded.

Rule going forward: before ANY site PR, this table names repo+role; #273 and the crown-jewel rebuild both cite it.

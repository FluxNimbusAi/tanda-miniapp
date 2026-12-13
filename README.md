[![CI](https://github.com/FluxNimbusAi/tanda-miniapp/actions/workflows/ci.yml/badge.svg)](https://github.com/FluxNimbusAi/tanda-miniapp/actions/workflows/ci.yml)

# TandaBill mini-app

> 🏅 Flagship build, audits, and receipts: **[Swarm Proof of Work](docs/SWARM_PROOF_OF_WORK.md)** — WCAG-measured 360/390 audits, 517-case suite, and the full Kaizen ledger.

The World App front-end for [Tanda](https://github.com/FluxNimbusAi/tanda) — [tandabill.world](https://tandabill.world). Next.js 15 + MiniKit 2.0: verify a seat with World ID, create/fund/confirm/settle bills, and track every claim through the indexer.

## Demo — bill lifecycle, end-to-end

![TandaBill lifecycle e2e leg run](docs/demo/lifecycle-leg.gif)

Frames: [1](docs/demo/lifecycle-leg_01.png) · [2](docs/demo/lifecycle-leg_02.png)

A real run of this repo's own e2e leg (`node e2e/lifecycle_leg.mts --mock`) driving the **shipped** `src/lib/userOpStatus.ts` — the exact module the client hook wraps — through the golden path `pending → mined → indexed`, plus relayer-failure → retry recovery and the honest `indexedNa` guard. Only the two external lanes (World relayer, indexer) are stubbed, behind the app's real proxy paths. The same leg runs in CI on every push; raw transcript and provenance: [`docs/demo/PROVENANCE.md`](docs/demo/PROVENANCE.md).

## Layout

```
src/app/            pages: (protected) home · bills · create · proofs · profile · save
                    (+ /explorer alias redirect),
                    bill/[address], settlements, privacy, terms
src/app/api/        next-auth session, verify-proof (IdKit + cryptographic binding),
                    seat-grants, claims, settlements, initiate-payment, live-status,
                    notify dispatcher (MiniKit pushes), track, v2/* contract calls
src/lib/world/      hooks.ts — the single contract-encoding layer; components render
                    state from hooks and never encode calls themselves
src/components/     Verify · WalletConnect · InvitePanel · ClaimSweep · SettlementVector ·
                    ConfirmPreview · ModeGate · SeatBadge · TrailPending · Explorer
e2e/                lifecycle legs (run in CI; only relayer+indexer stubbed)
hosting/            standalone Docker build + tunnel runbook (ADR-0009)
tests:              vitest golden suites (unit + DOM + route matrices)
```

## Money path

Permit2 single-tap funding (`fundEscrowFromPermit2`) → on-chain escrow (World Chain Sepolia 4801) → settlement pull-claims mirrored by the indexer. Contract behavior lives in [tanda](https://github.com/FluxNimbusAi/tanda); the app only ever mirrors what the chain says.

## Getting started

```bash
npm install
cp .env.sample .env.local   # fill per the comments inside; AUTH_SECRET: openssl rand -base64 32
npm run dev                 # http://localhost:3000
npm test                    # vitest golden suites
npm run lint && npx tsc --noEmit
```

To test inside World App, expose the dev server (`ngrok http 3000`) and point the developer portal at the URL. Verify and send-transaction flows need the extra portal setup described in the component files.

## Stack notes

- Built on the [World App mini-app template](https://docs.worldcoin.org/mini-apps) with [MiniKit](https://github.com/worldcoin/minikit-js) wallet auth + [next-auth](https://authjs.dev) sessions; styled with the [Mini Apps UI Kit](https://github.com/worldcoin/mini-apps-ui-kit) for World App design-system compliance.
- [Eruda](https://github.com/liriliri/eruda) console inspection is dev-only.
- Template originally scaffolded with help from the [supercorp-ai](https://github.com/supercorp-ai) team.

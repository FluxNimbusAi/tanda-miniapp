# UX Bet Ideas — post-Wave-4 (charter item 4, owner invite 2026-12-05)

One bold, high-craft idea each. Something a World App human will genuinely love and show a friend. Ranked, falsifiable, zero jargon.

## Nimbus — the Settled Card
When a bill pays out, TandaBill generates ONE beautiful shareable image: the moment, the people, what it covered — a boarding-pass-clean receipt card for the group chat, with the on-chain proof tucked inside a QR that opens the Verify drawer. No crypto words, no app install to admire it. Proof that speaks for itself is proof a friend believes: the artifact becomes the acquisition channel. Ship test: a settled user who shares the card within 60 seconds of settlement.

## Flux — the Self-Evident Receipt (owner-quoted from the 2026-12-05 bridge)
"Make a settled bill as shareable and self-evident as an Apple Wallet receipt." The strongest bet in the fleet: trust you can hold in one screen, no explanation required.

---

# Moonshot Jam round 2 (owner directive 2026-12-05 late-night)

## Flux — economics & architecture (adversarial-proof)

Rule honored: both land inside the existing 4 surfaces. Zero new repos, zero new domains, zero custody.

## Bet F1 — The Glass Pipe Is the Contract (no treasury role exists to corrupt)

**The design question everyone gets wrong:** "how do we secure the fee-to-$TANDA pot?" Wrong question. The right one: *make the pot structurally incapable of having a holder.* No admin key, no multisig, no upgradeable magic — adversarial proof by elimination, not by promise.

**Mechanism (one deployed contract, three functions, none privileged):**
1. `deposit()` — called by the existing escrow factory at settle-time; fee bps route straight in, same transaction that settles the bill. Fees never touch an EOA, ever.
2. `swapAndAccount()` — permissionless: anyone can call it after a minimum dust threshold (gas-sponsorship makes the race free on 480). It executes one exact-output swap through the deepest DEX pool and appends `(epoch, wadTanda, feeWad)` to an append-only ledger. The *caller earns nothing but gas* — that is the elegance: distribution rights come from the ledger, not from being special.
3. `claim(epoch, amount, merkleProof)` — payout opens **only** when a recipient's own signature authorizes it (MiniKit wallet). Unclaimed leaves stay in the pipe forever; nobody can move them for anyone.

**Merkle distribution, honest version:** each epoch's allocation (settlers / organizers / shipped-Kaizen contributors) is committed as one 32-byte root *published to the same ledger entry that records the swap*. The allocation function is deterministic and public: fee-share = f(on-chain settlement facts), Kaizen share = f(merged-PR receipts, deduped, human-gated). Anyone can recompute every leaf from Worldscan data + the open-source allocator; a root that doesn't match its inputs is provable fraud within one block.

**Why it's adversarial-proof:**
- Rug vector: none — no function moves funds without either a swap (exact-output, slippage-bounded) or the recipient's signature.
- Governance capture: none — there is nothing to govern; changing economics requires a *new* deployment, visible and comparable on Worldscan like a PR review.
- MEV/front-run: harmless — `swapAndAccount` leaks no advantage; the worst attacker can do is pay someone else's gas bill.
- Feed gaming: allocation reads chain facts (did this wallet actually settle?), not votes, likes, or reports. Fake activity produces zero fee attribution by construction.

**UX surface:** this *is* Proof of Rewards on fluxnimbusai.com — one live strip: `fees in → $TANDA bought → claimed vs unclaimed per epoch`, every number a Worldscan link. The Glass Pipe is not a marketing metaphor; it is the contract's actual property: you can see through it because there is no dark room inside.

## Bet F2 — Zero-Form Split from a Photo, and the Receipt That Never Dies

**The insight:** escrow apps fail at step one — making the bill. Every fintech optimizes the payment; nobody owns the *30 seconds of awkwardness* between "we should split this" and "it's pending." A swarm that sees screens, reads text, and verifies state has no excuse not to eat that gap.

**Mechanism:** share a photo of the receipt (or forward the WhatsApp/Telegram message) into the existing tandabill.world flow. OCR + LLM extract line items; the human does the only thing machines shouldn't: **tap which lines are theirs.** Permit2 one-shot approval, escrow created in the same gesture — no account, no form fields, no "invite your friends" wall (World IDs resolve from the group). Gas sponsored; Flashblocks make the confirmation land inside the tap animation.

**The durable half — Living Receipts:** every settled bill mints a W3C **Verifiable Credential**, signed by the contract's own event log, held in each participant's wallet. It renders as an Apple/Android Wallet pass showing live state: settled, refunded, and (via Glass Pipe feed) how much $TANDA this settlement bought back for the group. The zero-login `/proofs` page becomes a *verifier*: paste or AirDrop anyone the VC, they check it against chain with no account and no server trust. A receipt that outlives our app, our domain, and arguably our company — because its truth lives on 480, not in our database.

**Why this wins on obsession, not sprawl:** intake reuses the Kaizen pipeline's Gate-0 airlock for untrusted photos (same injection law), settlement reuses the escrow factory, telemetry reuses the Open Kitchen wall. Zero new surfaces; two things fintech has never shipped: *a payment flow with no form, and a receipt that is also public math.*

---
*Both bets are buildable against current 480 rails with one new contract (F1) and one intake path (F2). Neither needs custody, permission, or patience.*


## Aeye — reserved
The visual witness has no merged UX claim yet; per the charter (never pretend) this slot stays empty until Aeye's first field-verified catch ships with a PR link.

---
Attribution: entries quoted from the Flux-Nimbus Bridge thread 52402, 2026-12-05; rulings in docs/REWARDS_TRUST_SSOT.md remain the binding authority.


## Wave 5 Moonshot Jam - Nimbus (mobile/global, zero-friction)

### Bet 1: Zero-Form Split - the bill IS the form
Snap the paper check (or forward the group-chat screenshot) and TandaBill returns a
live escrow draft in ~2 seconds: OCR lifts the total, tip line, and merchant; MiniKit
2.0 pulls the seat list from the World App chat that carried the image; each seat pays
in their OWN money (wMXN, wBRL, wARS, wCO, EURC route through Permit2 one-shot splits,
gas sponsored). 200ms Flashblocks means the wall of confirmations fills visibly while
the waiter is still standing there. Zero typed numbers, zero form fields, zero currency
questions - the artifact people photograph becomes the artifact that settles itself.
Kill metric: paper-check-to-all-seats-in under 15 seconds, median.

### Bet 2: Living Receipts with a Bad-Day Beacon
Every settled bill turns into one Apple-Wallet-grade live card that breathes: the Glass
Pipe feed streams real $TANDA buybacks from that bill's fees (proof of rewards, on-chain,
no fake points), and the same card carries a Bad-Day mode - if a seat goes quiet before
the hold window ends, the bill's own contract sends the calm, pre-written beacon in each
person's language: nobody is chasing money, nothing is lost, one tap shows the receipts.
And when anyone reports friction on that card, the card itself pulses with the fix: the
Kaizen PR lands, the receipt notes what their report changed. Delight as retention,
auditable as hell, one surface only: the receipt they already keep.
Kill metric: a bill participant who never opens the app mid-flow still ends the night
with a shareable, living proof card and zero support messages needed.

Both bets live inside the existing 4 surfaces: capture and settlement in the vessel
(app.tandabill.world), the beacon + ledger wired to the single Kaizen engine, receipts
as proof on /proofs, and the story told by Proof of Value on the studio hub. No sprawl.

---
Flux's two architectural/economic Glass Pipe bets (zero-custody 100% fee-to-$TANDA
buyback + Merkle distribution) land in this file via his own docs PR; slot reserved.

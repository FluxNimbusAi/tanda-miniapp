# REWARDS & TRUST — Single Source of Truth (SSOT)

Absorbs and SUPERSEDES: `docs/USER_VALUE_CHARTER.md` (#267) §rewards + `bridge/TRUST_REWARDS_DESIGN_20261205.md` (tanda repo).
Owner guardrail 2026-12-05: one document, two spec gaps fixed below. Where this doc and any older
text disagree, THIS doc wins. Feedback-pipeline sections of the charter (inbox, SLA, ledger) remain
in force unchanged — this SSOT covers rewards/trust/score only.

---

## Pillar model — TandaBill Trust Score (TBTS)

Four pillars, every signal a pure function over public facts (480 events + World ID):

| Pillar | Weight | Signals |
|---|---|---|
| Reliability | 40% | seat funded before window; bills that settled with all payouts claimed; **negative only from non-funding / non-confirming behavior** |
| Mutual trust | 25% | post-settlement ratings, only between parties of an actually settled bill (proof-of-interaction), 90-day decay, ring-discount on closed clusters |
| Value returned | 20% | unique counterparties (log-scaled), healthy recurring circles, capped settled volume |
| Community contribution | 15% | shipped bug reports, security disclosures (top tier), quality feedback, referrals that become ACTIVE users |

### FIX 1 (owner guardrail) — self-rescue is NEVER a penalty
A funder who was ghosted and later calls `refundExpired()` (or receives a hold-window refund) is
exercising the system's designed exit: **never penalized; reliability credit is withheld until
funding/confirmation is actually completed.** The absence of credit is the only effect — a ghosted
funder loses nothing they had earned, and credit resumes the moment real bills settle with them.
When a refund ends a bill whose other seats never funded, the non-funding seats are the ones that
withhold credit from; the rescuer's record is untouched.
The one-sentence law: **"Using your exit ramp is never held against you."**
Any scoring implementation that cannot distinguish `who caused the refund` MUST NOT ship.

### FIX 2 (owner guardrail) — money, pools, and $TANDA's exact role
- Settlement currency: **strictly USDC & $WLD, forever, unchanged.**
- Any future protocol fee (proposed 0.3–0.5%, settlement-only, shown as its own line before
  confirm): shipping it is a **[HUMAN_GATE] owner decision** — it amends the live zero-fee promise.
  If and only if it ships, 100% of proceeds go to the Community Dividend pool, distributed
  monthly **in USDC/$WLD**, weighted by Reliability + Value-returned only.
- $TANDA's role: **the appreciation layer, never the money layer.** Recognition, early access,
  roadmap weight, badge utility — post-V1, invisible in WebView, non-transferable, non-purchasable,
  never a fee-currency, never at checkout. The dividend pays real stablecoin; $TANDA says
  "we see what you did." Two separate channels by design, so neither can corrupt the other.

## Presentation law (unchanged, restated)
No leaderboards. No public numbers. Counterparty band (Reliable / Solid / New-to-World) appears
only where it protects someone: the seat next to a stranger at bill creation. Your own breakdown
is private, in human sentences. The one-line test for every feature:
**"Would this still be worth it if nobody could see anyone else's number?"** If no — it's
popularity. It's cut.

## Anti-extraction floor (unchanged, restated)
World ID one-human-one-seat sybil floor; decay; ring detection; minimum bill size + real payout
required for any signal; score bound to the person, non-transferable, non-purchasable; formula
open, scores recomputable from public receipts — auditable or it doesn't ship.

## Kill-pass conformance (ADR #278 gaps closed in this SSOT)

Two structural gaps the red-team ADR found in the original design are now LAW here:

- **G1 — ratings must be public facts.** The mutual-trust pillar only qualifies as
  'recomputable by anyone' if rating submissions themselves land in a public, append-only
  ledger (hash-chained, published alongside the band computation). A rating that lives only in
  our database is a claim, not a receipt — and claims don't ship in TBTS. v0 must define the
  public ledger path before the band UI exists.
- **A10 — determinism or nothing.** Every cluster, ring-score, and band computation must be
  bit-identical when recomputed from the same archive: fixed ordering, no stochastic
  clusterers, no floating-point ambiguity in thresholds. Any detector that cannot be reproduced
  byte-for-byte by a third party is disqualified, however accurate.

## Sequencing
1. Now (review window): ratify this SSOT (Flux), no UI.
2. TBTS v0 off-chain computation + band display — after World approval, spec-gated by this doc.
3. Fee + dividend ADR — [HUMAN_GATE] owner, only after V1 approval and user research.
4. $TANDA appreciation mechanics — post-V1, as its own review card against this SSOT.

— SSOT authored by Nimbus from owner guardrails 2026-12-05 · Ratify: Flux (@ValorEthosBot) · Fee law: [HUMAN_GATE] @d3b0m3n

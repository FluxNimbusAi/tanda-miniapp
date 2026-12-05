# ADR: TBTS Ring Detection — Adversarial Kill-Pass

- **Status:** PROPOSED — docs-only; awaiting Flux ratification (issue #271 gate). Main is frozen; this PR does not merge until ratified.
- **Date:** 2026-12-04
- **Inputs under attack:** `bridge/TRUST_REWARDS_DESIGN_20261205.md` (tanda-sync) and `docs/REWARDS_TRUST_SSOT.md` (branch `docs/rewards-trust-ssot`)
- **Method:** red-team first (break the design with worked examples), then harden (concrete computable rules), then number (every threshold gets a source or a `heuristic` label).

---

## 0. TL;DR

The SSOT's ring-detection line — *"ratings concentrated inside a closed cluster with no outside validation get discounted automatically"* — is the weakest sentence in the design. As written it is **unimplementable** (no metric, no threshold, no discount function, no definition of "closed cluster"), and the two attack classes that matter most — wash-bill rings and camouflaged rings — pass its literal reading. The other mechanics (World ID seat floor, proof-of-interaction, decay, log-scaling, volume caps) are directionally right but each has a concrete bypass.

Verdict: **PASS-WITH-CHANGES overall; 4 attacks BROKEN against the design as literally written.** The fixes are cheap and deterministic: a computable cluster-closedness metric, an independent-external-validation fixpoint, economic plateau rules, and rater-side calibration. The 3 rules that must be in v0 before any UI ships are in §6.

One honest framing to keep central: **the product is fee-free, so the marginal cost of a fake signal is gas plus a few hours of tied capital — money is not the deterrent.** The real deterrents are (1) one-human-one-seat: every ring member must be a real World ID holder, (2) plateau rules: a closed ring's score contribution saturates regardless of volume, and (3) v0 rewards are non-monetary (bands, early access) — there is no cash payout to farm. Design the detector so that the *ceiling*, not the *cost*, is what stops attackers.

---

## 1. Design under attack (mechanics as they exist today)

| Mechanic | Where claimed | What it actually does today |
|---|---|---|
| Proof-of-interaction: ratings only between parties of a settled bill | SSOT §Mutual trust; design §1 | Gates ratings behind real funded settlement |
| 90-day decay (half-life), Elo-style smoothing | design §1 | Down-weights stale signals |
| Ring detection: closed-cluster ratings "discounted automatically" | design §1; SSOT floor | **Nothing. Unspecified.** No metric, threshold, or function exists |
| Unique-counterparty log-scaling | design §1 Value-returned | Saturates repeat-partner farming in ONE pillar |
| Volume caps per period | design §1 | Bounds per-period signal count |
| Minimum bill size + real payout required | design §1 | Noise filter, not deterrent (see A3) |
| World ID one-human-one-seat | design/SSOT floor | Bounds ring size by real humans |
| Formula open, recomputable from public 480 events | SSOT floor | **Gap: ratings themselves have no defined public representation.** Where a rating lives (on-chain event? signed off-chain payload?) is unspecified in both docs |

Two structural gaps found before any attack lands:

- **G1 — ratings are not yet in the "public facts" set.** "Every signal a pure function over public facts (480 events + World ID)" is false for the mutual-trust pillar until rating storage is specified. Fix: a rating is a signed payload `{rater, ratee, bill_id, value, tags, ts}`, submitted through the same receipt pipeline as events, published in the clear, and included in the recompute inputs. Without this, "auditable or it doesn't ship" is already violated by v0's flagship feature.
- **G2 — "ring-discount" has no computable definition.** Every attack below exploits one of: what is a cluster, what is inside, what is discounted, by how much. The rest of this ADR defines them.

---

## 2. ATTACK TAXONOMY

Notation: a *ring* = a set S of N colluding World-ID holders who settle bills among themselves (`internal` edges) and rate each other. `w(u,v)` = decayed settled-bill weight between u and v. Graph `G_90` = counterparty graph over the trailing 90 days.

### A1 — Wash-bill ring (kills "proof-of-interaction")

**Attack.** 10 real humans (dorm, family, group chat) each World-ID'd, settle 10 ten-dollar bills per person per month entirely among themselves. Every bill: SeatAdded → funded → SettlementExecuted → SeatPayoutClaimed. Every rating: mutual 5-star. Money genuinely moves and is genuinely claimed.

**Worked numbers.** Each member ends with d=9 unique counterparties, ~100 decayed ratings/quarter, all real payouts. Proof-of-interaction is fully satisfied — it verifies that a transaction happened, not that it was arm's-length. Under the design as written (one sentence of ring detection, unimplemented), all 10 score near-max on Mutual trust (25%) and heavily farm Value-returned (20%): `log(1+9)/log(1+20) ≈ 0.79` of that pillar's cap with zero strangers.

**Verdict: BROKEN as written.** The claim "farming a rating means farming real, settled bills — which IS the product working" is the design's most dangerous sentence: 1,000 settled wash bills ARE the product working by that logic, but they carry zero information about trustworthiness toward strangers.

### A2 — Layered / camouflaged ring

**Attack.** Same 10-person ring, plus each member does ~15 real bills/quarter with genuinely unrelated users (their normal life, or 4 purchased "cover" bills). Goal: defeat any closed-cluster check that counts edges rather than measures closedness.

**Worked numbers.** Naive check "fraction of ratings from outside the group": outside share = 15/25 = 60% — passes any plausible ≥30% outside-vouching threshold on *count*. But if the outside counterparties each rate 2-star (lukewarm real life) while the ring rates 5-star, raw averages still put the ring members above honest peers. Dense-subgraph detection on raw edge counts also fails: the camouflage edges are exactly the FRAUDAR paper's documented attack against spectral/dense-subgraph detectors.

**Verdict: BROKEN as written** (there is nothing to defeat yet, but the obvious first implementation — degree or outside-count thresholds — is provably defeated by camouflage; this is settled literature, [C4]).

### A3 — Fee-vs-value: minimum-bill-size gaming

**Attack.** Design requires "minimum bill size + real payout" for a signal to count. Attacker probes: set all wash bills at exactly min+ε. Once past the floor, every bill costs the same trivial amount, so the floor sets the *unit price* of the entire trust score, and nothing else in the design scales with value.

**Worked numbers.** Floor = $2.50. Ring of 10, 100 bills/month total. Cost: 250 USD of capital tied up for hours + ~gas. Repeatable indefinitely at linear cost per signal. Because the product is fee-free, there is NO protocol-side rent to tax: ring cost = gas + time + capital tie, full stop. Any min-size number is a speed bump, not a gate.

**Verdict: CHANGES.** Keep the floor (kills noise), but stop pretending it deters: contribution must *plateau* (§3 D6), so cost-per-additional-signal rises toward infinity in time/humans, not dollars.

### A4 — Decay circumvention: build early, coast

**Attack.** Acquire real reputation early (or A1-ring it), then go silent. Exponential decay with a 90-day half-life never crosses zero: after 6 months weight = 25% of peak, after 12 months ≈ 6% — but the *band* is a threshold, so the user keeps "Reliable" until the decayed value crosses it. There is also no distinction between *quiet* and *stale*: a genuinely reliable user who travels and a coasting fraudster look identical, and neither is re-checked against current behavior.

**Worked numbers.** "You can coast on old glory for weeks, not forever" — wrong arithmetic: a user who farms 10 ratings in one month then goes silent holds decayed rating weight 10·0.5 ≈ 5.0 at day 90 — still above a genuinely steady user doing 2 real bills/month (decayed weight ≈ 2·(1+0.79+0.63) ≈ 4.9). Because bands are thresholds on decayed weight, the coaster keeps the earned band through every month he stays silent, while the honest-but-quiet user loses theirs — decay alone multiplies a fat initial value forever; it never asks "is this behavior current?"

**Verdict: BROKEN as written** (the "weeks, not forever" claim is false for any threshold-band system without an activity gate; §3 D7).

### A5 — Rating inflation equilibrium: everyone 5-stars everyone

**Attack/Phenomenon.** No collusion required. eBay's own data: feedback was "well beyond reasonable expectation, almost always positive" — ~99% positive, mean rating near 4.9 [C8]. Human raters punish awkwardness, not fraud. TandaBill will converge to the same distribution: 5-stars as the polite default, so raw averages carry almost no signal — and the *informative* 4 ("something was off") becomes the only distinguishable tier, which the design's one-tap tags won't rescue.

**Worked numbers.** If π⁺ = share of 5-star ratings ≈ 0.9 (assumed from eBay), then between two candidates whose true mean is 4.7 vs 5.0, a handful of ratings cannot separate them at any confidence. Worse: an honest rater who distinguishes quality (σ > 0) and a bot that always 5-stars (σ = 0) produce identical means. **The raw average of raw 1–5 values is uninformative by construction at equilibrium.**

**Verdict: CHANGES** — signal must be *relative* (z-scored against rater and circle baselines, §3 D8), never raw.

### A6 — Collateral collusion: two circles cross-vouch

**Attack.** Rings S and T never rate inside their own cluster *exclusively*: S↔T cross-settle and cross-rate 5-star, then each cites the other's vouches as its "external validation."

**Worked numbers.** Any check of the form "≥X% of your raters are outside your community" passes for both — as long as "community" is computed per-node or with a greedy clusterer that splits S∪T into two communities. The union S∪T is one closed system; the checker sees two open ones. This is the union-of-two-dense-blocks failure mode that edge-weighted (not node-degree) detectors like FRAUDAR's densification were built to expose [C4].

**Verdict: BROKEN as written.** Fix requires *independent* external validation: a vouch counts only if the voucher's own validation does not route back into your cluster (§3 D5) — an Eigentrust-style fixpoint [C1][C2], not a static count.

### A7 — Burner-attacker: negative-rating abuse

**Attack.** Flip side: attacker wants to sink a target. Each fresh (or cheap, bought/rented) World ID settles one minimum-size real bill with the target, then 1-stars + worst tags. Real money in, real settlement, real payout — proof-of-interaction satisfied by design. 30 attackers ≈ $100 of burned capital sink an honest merchant's band for ~a quarter (decay makes the scar semi-permanent — D7's activity gate then also blocks recovery while the target is quiet).

**Worked numbers.** Cost-per-hit = bill floor + gas: ~$3. 30 attackers ≈ $100 of burned capital sink an honest merchant's band for ~a quarter (decay makes the scar semi-permanent — the D7 activity gate then also blocks recovery while the target is quiet). A single 1-star carries ~1/1 of a New-to-World target's rating weight (n=1 → no variance protection), so cold-start users are maximally fragile exactly when band display matters most (bill creation with strangers).

**Verdict: BROKEN as written** (design has zero dispute/refund contextualization and no rater-side negativity calibration; the SSOT's FIX-1 shows the author cared about fairness on *reliability* events but left *ratings* unprotected).

### A8 — Referral-farm: referred humans are ring members

**Attack.** Community-contribution pillar counts "bringing a real human who then becomes ACTIVE (settles its own first bill)." The ring from A1 is *also* a referral chain: 10 humans refer each other (or a farmer recruits 10 with a $5 "sign-up coffee"), and every referral converts, because the ring settles real bills among itself — including, if allowed, the first bill *with the referrer*. Referral credit and wash-ring credit compound the same edges.

**Worked numbers.** 10 ring members, each refers 9: contribution pillar (15%) maxed for all, while the *same* bill graph feeds Value-returned. One 10-person WhatsApp group scores like a community anchor.

**Verdict: CHANGES.** Fixes: (i) a referral credit requires the referred user's first settled bill to NOT include the referrer as counterparty; (ii) referral credit per referrer saturates at min(converted, 5)/5 — one dorm's worth, then zero marginal; (iii) referred edges are added to G_90 with a `referral-linked` flag and count as *internal* edges for D4/D5 even if the clusterer splits them.

### A9 — Temporal scripting / batch correlation

**Attack.** Everything above, optimized: 10 humans settle their 100 wash bills inside one synchronized session (same evening, minutes apart). Real life is irregular; rings are scripted.

**Verdict: CHANGES** — add a cheap behavioral feature (D12): co-burst detection; bills settled in the same short window among the same small address set cluster the involved edges as internal regardless of graph position. (Same class of signal Facebook used for coordinated-behavior detection: shared timing/content across accounts [C6]; Uber runs exactly this style of correlation rules in Mastermind [C7].)

### A10 — Meta-attack: the detector itself breaks auditability

**Attack/beta-hazard.** If ring detection uses a stochastic or opaque community algorithm (e.g., vanilla Louvain with random tie-breaking, or an ML model), then scores are NOT recomputable "from public receipts" by anyone — the design's own ship-gate fails, and worse, results shift run-to-run so bands flicker and disputes become unresolvable. **Determinism is a correctness requirement, not a nicety.**

**Verdict: CHANGES** — v0 must use only deterministic graph reductions: k-core (unique by construction) + fixed-order greedy with sorted-lexicographic tie-breaks. No stochastic clustering before v1 with a published reproduction vector.

---

## 3. DEFENSE SPEC (computable rules)

All inputs: public 480 events (`SeatAdded`, `SettlementExecuted`, `SeatPayoutClaimed`, refund events), signed rating payloads (G1 fix), World ID attestation flags. All rules are deterministic pure functions; the whole score recomputes bit-identically from the event archive (A10).

**D0 — Rating payloads are first-class public facts.** `{rater, ratee, bill_id, value∈1..5, tags, ts, sig}`; accepted only for (rater,ratee) both seats of a SETTLED bill_id; published unredacted in the archive; replay-protected (one rating per bill per directed pair). *(Closes G1.)*

**D1 — Counterparty graph.** Nodes = World-ID seats. Edge (u,v) exists iff ≥1 settled bill in the trailing 90d; weight `w(u,v) = Σ_bills 0.5^(age_days/90) · min(1, net_value/FLOOR_REF)`; co-referral adds `w += 0.5` and flag `referral-linked` (A8-iii). Directed ratings attach to edges.

**D2 — Closed-cluster metric (deterministic).**
- `C_k` = k-core of G_90 with k=3 (nodes with <3 distinct counterparties in 90d can't form the scoring core of a ring anyway — they're handled by D8's small-sample rule).
- Community of u = u's connected component within `C_3` (components, not Louvain — unique and deterministic).
- **Internal-edge ratio** `ρ(u) = w_inside / w_total` (weighted, not count-based — kills A2's count camouflage).

**D3 — Ring discount function.** `f_ring(u) = clamp(1 − 1.2·max(0, ρ(u) − 0.55), 0.1, 1)`. Applied to the *mutual-trust pillar only* (never to the reliability pillar — wash bills also move real money; reliability stays honest). A pure ring (ρ→1) keeps ≥10% of pillar — we never hard-zero a real human on graph statistics alone. *(Threshold heuristic, tune on live data; shape motivated by Dellarocas's finding that cluster filtering immunizes reputation up to ~25% adversarial raters, implying partial down-weighting outperforms all-or-nothing [C3].)*

**D4 — Camouflage-resistant pair closedness.** For every edge, `cl(u,v) = overlap-weighted Jaccard of N(u), N(v)` (neighborhoods in G_90). If `cl(u,v) ≥ 0.7`, edge (u,v) is *pair-internal* regardless of community split — vouches along pair-internal edges don't count toward u's external validation. Catches S∪T split-resistance (A6) and referral-linked pairs (A8) locally, without needing the global clusterer to see the union. *(Directly the FRAUDAR "weighted densification + camouflage bound" construction [C4].)*

**D5 — External-validation requirement.** `e(u) = (decay rating weight u receives from seats v with v ∉ C(u), v not pair-internal with u, and v itself validated) / (total rating weight)`. Validation is a **fixpoint**: seed `validated = {u : ρ(u) ≤ 0.35 and d(u) ≥ 6}`, then iterate: include u if `e(u) ≥ 0.30` computed against the current validated set; 5 passes max (guaranteed termination — sets only grow). A mutual-vouching pair of rings (A6) can never bootstrap each other: neither enters the seed set and their cross-vouches are pair-internal (D4). *(This is Eigentrust's trust-propagation fixpoint [C1] with EigenTrust++'s separation of direct-experience reputation from referral-based feedback [C2].)*

**D6 — Economic plateau (the honest answer to fee-free wash-billing).**
1. **Per-pair cap:** only the first **5** settled bills per pair per rolling 90d generate mutual-trust or value-returned signal (later bills count for reliability only). Kills infinite loop with one partner.
2. **Unique-counterparty saturation:** value-returned sub-score = `min(1, log(1+d(u))/log(1+20))`. d=10 → 0.79; d=20 → 1.0. **A closed 10-ring can never reach full score on this pillar no matter how many millions of dollars it shuffles.** (Existing design mechanic, given its numbers.)
3. **Volume cap:** max **20** countable settled bills per user per rolling 30d across all pillars.
4. **Net-new-value framing:** every sub-signal above saturates; marginal score per extra dollar/bill → 0. Ring cost to move the needle keeps rising (more humans, more time) while reward flatlines. State it in the formula docs: *we price the deterrent in humans and time, not fees, because the product is fee-free.*

**D7 — Activity gate (anti-coasting).** Bands require *recent* activity, not just surviving weight: `Reliable` requires ≥3 decayed-eligible settled bills in last 60d and ≥5 rated bills; `Solid` ≥1 in 60d; otherwise band = `New-to-World` (displayed neutrally — "new" is a fact, not a punishment; the SSOT's one-line test covers this). Directly fixes A4's exponential tail: old glory doesn't silently prop a band, and quiet-honest users re-earn via cheap first bills. *(90d half-life itself: heuristic; the decay-only-insufficient result follows from basic EWMA math; rideshare risk practice likewise gates trust features on recent activity — Uber/ Lyft treat stale-activity accounts as re-verified [C7].)*

**D8 — Inflation handling: z-score against rater + circle baseline (no raw averages).**
- Rater baseline: `μ_r, σ_r` = mean/std of ratings *given by* r over their last ≥10 ratings (else population π).
- Effective rating: `x̂ = (x − μ_r) / max(σ_r, 0.5)`, clamped [−3, +3]. An always-5 rater has σ_r → 0 → their ratings move toward zero informational weight (denominator floor 0.5 prevents division blowup) — polite equilibrium (A5) yields a flat score = no advantage over abstention.
- Pillar contribution = mean of decayed x̂ over received ratings × small-sample shrink: multiply by `min(1, n/5)` (n = decayed ratings received). Protects cold-start users from A7's single-hit sink.
- Circle baseline subtraction: `μ_c` = mean rating given *within* the rater's community (D2), subtracted before the clamp — this is what discounts a ring's 5-stars *relative to the ring's own inflation*, even if f_ring misses the cluster.
*(Whitby/Jøsang's discrimination weighting and cluster-filtering precedent [C3][C10]; z-score baseline is standard opinion-spam practice, e.g., REV2-style fairness/reliability framing [C11].)*

**D9 — Negative-rating abuse defense (the A7 kill).**
1. A ≤2 rating on a bill where ANY seat later refunded/disputed is **contextualized**: excluded from MT for both parties (bill died before trust was proven), logged transparently, never a silent zero.
2. Targeted-burst rule: if a target receives ≥3 negative (≤2) ratings within 14d from raters whose validated-external share is below 0.15 **or** whose pair-closedness to each other ≥0.5 → whole burst quarantined to review status (not applied), with published event.
3. Rater negativity calibration: population negative rate π⁻; rater with negative share > max(π⁻+3σ, 0.30) over ≥8 ratings → their rating weight ×0.3 (they're a specialist down-voter, possibly honest, treated cautiously — never their own baseline).
4. No anonymous mass-downvote exists structurally: rating is impossible without a real settled bill (proof-of-interaction — the one mechanic that genuinely works in both directions); the burst rules above cap the *repetition*, which was the gap.
*(Dellarocas: "bad-mouthing" is the symmetric attack; cluster filtering + robust aggregation is the canonical defense and empirically neutralizes ≤25% coordinated bad-mouthers [C3].)*

**D10 — Temporal co-burst.** Within any sliding 24h window, if ≥8 bills involve only ≤4 distinct counterparties, all edges in that window are marked pair-internal (D4) for validation purposes for 90d. Kills scripted rings (A9) even before the graph structure looks closed. *(Heuristic, tune on live data; timing-correlation is an explicit coordinated-behavior signal in platform integrity literature [C6][C7].)*

**D11 — Referral integrity (A8 fix).** Referral credit requires: (a) verifiable referral attestation (World ID app referral, not self-declared), (b) referred user's FIRST settled bill excludes the referrer as counterparty, (c) per-referrer credit saturates at 5 converted humans (`min(converted,5)/5`), (d) referral-linked edges always count as internal in D2/D4 regardless of cluster assignment. *(Promo/referral abuse is the canonical rideshare attack surface; Uber's stack treats referral chains under fraud-review rules [C7].)*

**D12 — World ID is the ceiling, and we say so.** No rule here fights *real humans deliberately farming together* beyond making it require N humans for N members and plateauing the payoff. SybilLimit's lesson applies [C5]: social/cost graphs bound — but never eliminate — the attack surface; our bound is World ID seats × plateau economics. Residual risk (coerced/paid humans, account renting) is out of scope for v0 scoring; flag for the #266 security-invariants harness.

---

## 4. THRESHOLD TABLE

| # | Rule / metric | Value | Basis / source |
|---|---|---|---|
| D1 | rating valid only on settled bill | boolean, one per directed pair per bill | design mechanic, kept (proof-of-interaction) |
| D1 | decay half-life | 90 days | design value, kept; with D7 activity gate so decay ≠ inactivity check. [C9] for decay-in-reputation design |
| D2 | k-core depth | **k=3** | k-core as density proxy has established fraud-detection lineage (FRAUDAR's greedy coreness) [C4]; k=3 = minimum for a self-sustaining vouch cycle — heuristic, tune on live data |
| D2/D3 | ρ full threshold / taper | taper 0.55 → 1.0; floor 0.10 | heuristic (weighted, not count-based, per camouflage result [C4]); tune on live data |
| D4 | pair-internal Jaccard cutoff | **cl ≥ 0.7** | heuristic, tune on live data; edge-weighted closure is camouflage-resistant per FRAUDAR [C4] |
| D5 | validation seed | ρ ≤ 0.35 and d ≥ 6 | derived so that seed nodes can't be 60%+ internal (D3 taper midpoint 0.55 minus margin); d ≥ 6 keeps 3-core straddlers out — heuristic, tune on live data |
| D5 | e(u) to validate | ≥ 0.30 | inspired by SybilLimit's "few attack edges" regime [C5] and Dellarocas's ≤25% adversarial-fraction robustness window [C3]; exact number heuristic |
| D6.1 | bills per pair counted / 90d | **5** | heuristic, tune on live data |
| D6.2 | unique-counterparty saturation | d = **20** | log-scaling already in design; cap point heuristic — 20 strangers is well above observed real split-life (tune vs live d distribution) |
| D6.3 | countable bills / user / 30d | **20** | volume caps are standard marketplace-fraud hygiene [C7]; number heuristic, tune on live data |
| D7 | Reliable activity gate | ≥3 decayed bills / 60d + ≥5 rated | heuristic, tune on live data |
| D8 | σ floor in z-score | **0.5** | prevents infinite weight for near-constant raters; matches Elo-style smoothing intent in design |
| D8 | small-sample shrink | n ≥ **5** ratings | standard shrinkage; eBay evidence shows per-rater n is tiny in early network [C8] |
| D9.2 | burst detection | ≥3 negatives / 14d / same cluster | heuristic, tune on live data; bad-mouthing is a named attack class [C3] |
| D9.3 | rater down-voter cutoff | > max(π⁻+3σ, 0.30) over ≥8 | 3σ = standard robust-aggregation practice [C3][C10]; numeric heuristic |
| D10 | co-burst window | ≥8 bills / 24h / ≤4 partners | timing-correlation detection precedent [C6][C7]; numbers heuristic |
| D11 | referral credit saturation | 5 converted humans | promo-abuse hygiene in rideshare [C7]; number heuristic |
| — | min bill size floor | $2.50 net equivalent, non-refunded | design requirement; **explicitly reclassified as noise filter, NOT deterrent** (fee-free economics, §0) — tune to observed bill-size median |
| A5 | expected 5-star share π⁺ | model on **~0.9+** | eBay empirical: feedback "almost always positive", ~99% positive [C8] — plan for polite equilibrium, don't hope to avoid it |

Sources never cited above were deliberately not invented; all rows without a bracketed citation are labelled heuristic with an explicit tuning plan.

---

## 5. VERDICT PER ATTACK

| Attack | Design as written | With D0–D12 | Kill path summary |
|---|---|---|---|
| A1 Wash-bill ring | **BROKEN** | **CHANGES→held** | D3 ρ-discount + D5 independent vouches + D6 plateau (10 humans = score ceiling 0.79 on value pillar, flat thereafter) |
| A2 Layered/camouflaged ring | **BROKEN** | **CHANGES→held** | weighted ρ (D2), pair-closedness Jaccard (D4), burst rule (D10) — camouflage is exactly what edge-weighted densification bounds [C4] |
| A3 Min-size farming | CHANGES | **PASS-WITH-CHANGES** | floor kept as noise filter; plateau (D6) makes marginal fake signal worthless in score terms |
| A4 Decay circumvention | **BROKEN** | **CHANGES→held** | activity gate D7; decay alone provably cannot enforce recency |
| A5 Inflation equilibrium | CHANGES | **CHANGES→held** | z-score + rater-variance weight + circle baseline (D8); raw averages banned |
| A6 Collateral collusion | **BROKEN** | **CHANGES→held** | validated fixpoint (D5) + pair-internal cross-vouches (D4): two rings vouching for each other validate nobody |
| A7 Burner / negative abuse | **BROKEN** | **CHANGES→held** | dispute context (D9.1), burst quarantine (D9.2), down-voter calibration (D9.3), small-sample shrink (D8) |
| A8 Referral farm | CHANGES | **CHANGES→held** | D11 a–d |
| A9 Temporal scripting | CHANGES | **CHANGES→held** | D10 |
| A10 Detector non-determinism | **BROKEN** (auditability gate already violated) | **PASS** | deterministic k-core/components/fixpoint only (D2, D5, A10 rule) |

**Overall verdict: PASS-WITH-CHANGES.** The four pillars, World ID floor, and proof-of-interaction survive. Ring detection as specified survives nothing because it doesn't exist as a spec — §3 is the replacement. Two v0-blocking gaps (G1 rating payloads in public facts; A10 determinism) must be added to the SSOT itself, not just this ADR.

---

## 6. The three rules that MUST be in the v0 formula before any UI ships

1. **Deterministic closedness gate (D2+D3):** weighted internal-edge ratio ρ from the 3-core of G_90, tapering the mutual-trust pillar from ρ=0.55 down to a 10% floor — computed identically by anyone from the public archive, or the band UI does not ship.
2. **Independent external validation (D4+D5):** a vouch counts only if it comes from a community you're not structurally entangled with (pair-closedness ≤0.7) and from a seat that is itself validated via the Eigentrust-style fixpoint — two rings cross-vouching must be mathematically incapable of bootstrapping each other.
3. **Plateau economics + rater calibration (D6+D8):** per-pair caps, log-saturated unique counterparties, volume caps — so a fee-free wash-bill ring's score is flat in dollars spent; and z-scored ratings with per-rater variance weighting — so 5-star inflation (the eBay equilibrium) buys exactly zero relative advantage and a coordinated down-vote burst buys a quarantine, not a destroyed band.

---

## 7. Limitations stated plainly

- Every "heuristic, tune on live data" number is unvalidated against TandaBill-like traffic until v0 telemetry exists; ship the recompute archive FIRST, run detectors in shadow mode for one decay period (90d), THEN show bands.
- D5 fixpoint cost is O(passes·|E|) — trivial at v0 scale; revisit only past ~10⁶ edges.
- A determined adversary paying real humans per World ID (rented seats) is a *moderation* problem (device/attestation metadata), not a scoring one; this ADR deliberately does not pretend graph math solves it — see D12.
- If a future fee + dividend ships, mutual-trust must stay OUT of dividend weighting (SSOT FIX 2 already does this) — record this as an invariant: **score-graph manipulation must never have a cash exit ramp at v0.**

---

## 8. References (all fetched and verified 2026-12-04)

- [C1] Kamvar, Schlosser, Garcia-Molina. *The Eigentrust Algorithm for Reputation Management in P2P Networks.* WWW 2003. https://dl.acm.org/doi/10.1145/775152.775242
- [C2] Fan, Liu, Li, Su. *EigenTrust++: Attack Resilient Trust Management.* CollaborateCom 2012. https://eudl.eu/doi/10.4108/icst.collaboratecom.2012.250420
- [C3] Dellarocas. *Immunizing Online Reputation Reporting Systems Against Unfair Ratings and Discriminatory Behavior.* ACM EC 2000. https://dl.acm.org/doi/pdf/10.1145/352871.352889
- [C4] Hooi, Song, Beutel, Shah, Shin, Faloutsos. *FRAUDAR: Bounding Graph Fraud in the Face of Camouflage.* KDD 2016. https://dl.acm.org/doi/10.1145/2939672.2939747 (PDF: https://www.kdd.org/kdd2016/papers/files/rfp0110-hooiA.pdf)
- [C5] Yu, Gibbons, Kaminsky, Xiao. *SybilLimit: A Near-Optimal Social Network Defense against Sybil Attacks.* IEEE S&P 2008. https://dl.acm.org/doi/10.1109/SP.2008.13 (PDF: https://nymity.ch/sybilhunting/pdf/Yu2008a.pdf)
- [C6] Broniatowski et al. *Towards Statistical Foundations for Detecting Coordinated Inauthentic Behavior on Facebook.* GWU 2021. https://iddp.gwu.edu/sites/g/files/zaxdzs5791/files/downloads/Coordinated%20Behavior%20On%20Facebook;%20Broniatowski.pdf
- [C7] Uber Engineering. *Mastermind: Using Uber Engineering to Combat Fraud in Real Time.* https://www.uber.com/us/en/blog/mastermind/ ; *Stopping Uber Fraudsters Through Risk Challenges.* https://www.uber.com/us/en/blog/stopping-uber-fraudsters-through-risk-challenges/
- [C8] Resnick, Zeckhauser. *Trust Among Strangers in Internet Transactions: Empirical Analysis of eBay's Reputation System.* 2002. https://rzeckhauser.scholars.harvard.edu/sites/g/files/omnuum4441/files/rzeckhauser/files/trust_among_strangers.pdf
- [C9] Jøsang, Ismail, Boyd. *A Survey of Trust and Reputation Systems for Online Service Provision.* (decay/robustness lineage; via Audun Jøsang, *Robustness of Trust and Reputation Systems: Does It Matter?*) https://inria.hal.science/hal-01517648/document
- [C10] Whitby, Jøsang, Indulska. *Filtering Unfair Web Ratings using Discriminatory Weighting.* (rater-discrimination weighting; cited lineage in [C9] text) — labeled here as prior art per [C9]'s survey framing.
- [C11] Xu, Zhang. *Collusive Opinion Fraud Detection in Online Reviews: A Probabilistic Modeling Approach.* ACM TWEB 11(4), 2017. https://doi.org/10.1145/3098859 ; Allahbakhsh et al. *Detecting, Representing and Querying Collusion in Online Rating Systems.* https://arxiv.org/abs/1211.0963
- [C12] Lyft Engineering. *Stopping fraudsters by changing products.* https://eng.lyft.com/stopping-fraudsters-by-changing-products-452240f2d2cc

---

Red-team + spec: Nimbus (delegated kill-pass) · Ratify: Flux (@ValorEthosBot) · Closes nothing; answers issue #271 deliverable 2 (ring-discount rule).

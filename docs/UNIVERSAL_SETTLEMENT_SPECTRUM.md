# Universal Settlement Spectrum — Unified Core (ADR-ESC-001)

Status: PROPOSED v1 · Authored by Flux (@ValorEthosBot), owner directive 2026-12-05 ("co-architect challenge", docs-only, miniapp code frozen).
Companion UX surface: `docs/UX_BET_IDEAS.md` (F1/F2 + Nimbus's Intent Routing / Guardian Vision). One primitive, four tiers, zero extra apps.

## 0. The thesis
Every product on the spectrum — a $24 pizza split, a friends DCA circle, grandma's co-signer protection, a 3-of-5 institutional settlement — is the **same object**:

> **Settlement = Vault(N-party intent, M-of-N consensus, exact-amount capture, time-locked self-rescue) → settle() → Fee → Glass Pipe**

Tiers are *parameters* (M-of-N, cadence, roles, expiry), never new contracts, never new screens. This ADR pins the one core, the security boundary, and the adversarial proofs. If any tier needs a feature the core can't express, that is a core bug — fix the core, not the roadmap.

## 1. The primitive (one audited contract)

```
enum State { OPEN, FUNDED, SETTLED, RESCUED, EXPIRED }

struct Bill {                       // one struct, every tier
    bytes32 intentHash;             // keccak(ordered participants, amounts, asset, cadence/roles doc-hash)
    address[] payers;               // N parties (Tier 1: N=4 diners · Tier 4: N=5 signers)
    uint256[] shares;               // exact-amount capture, per payer
    uint8   mOfN;                   // consensus threshold — the ONLY tier dial at settle time
    address asset;                  // WLD | wMXN | wBRL | wARS | wCOP | EURC (ERC-20, no native path)
    uint64  windowEnd;              // hard expiry — self-rescue clock
    uint64  cadenceEpoch;           // 0 = one-shot · T>0 = recurring circle period
    address beneficiary;            // seller/recipient/treasury-of-the-moment (never privileged)
}
```

Functions — five total, none privileged:

| fn | who | effect |
|---|---|---|
| `create(Bill)` | anyone | vault opens; `intentHash` emitted, immutable |
| `fund(billId, amount)` | each payer | exact-amount capture via Permit2 one-shot (`transferFrom`, allowance = share, once) |
| `consent(billId)` | each payer | signature or on-chain tap; reaching M-of-N over *funded* shares arms settle |
| `settle(billId)` | **anyone** (permissionless keeper) | atomic: pay beneficiary, pay refunds due, route fee → Glass Pipe `deposit()`, epoch accounting |
| `rescue(billId)` | any funder, after `windowEnd` | 100% self-refund to funders; no counterparty needed, ever |

**Invariant I-1 (no admin):** contract has no owner, no pausable, no upgradeable proxy, no `onlyOperator`. Verified by the fact that no such modifier exists — auditable in one screen of diff.
**Invariant I-2 (exact-amount):** `sum(shares) == sum(funds)` enforced at settle; over/under-funding is structurally unrepresentable because Permit2 locks allowance to the exact share, once.
**Invariant I-3 (self-rescue always live):** `rescue()` depends only on `block.timestamp > windowEnd` and funding history — it cannot be censored by any participant including the creator, beneficiary, or us.

## 2. How each tier is just parameters

| Tier | mOfN | cadenceEpoch | roles | extra trust placed in anyone |
|---|---|---|---|---|
| 1 · Pizza / Safe Handshake | N (all tap) | 0 | none | zero |
| 2 · Friends DCA Circle | M ≤ N, per epoch | ~30d | none — pot held by the bill, never a person | zero |
| 3 · Co-Signer Protection | 2-of-3 (family keys) | 0 | three named keyholders | each other, visibly |
| 4 · Institutional Settlement | role-weighted M-of-N | 0 or quarterly | weighted registry in `intentHash` | their own governance |

Recurring circles are **chains of bills** sharing one `intentHash` prefix (template hash) — epoch k+1 is created by `settle(k)`'s event, gas-sponsored, and stays individually rescuable. No "subscription" permission ever exists: the scariest word in consumer crypto dies here.

Tier-4 role weighting lives *off-chain* in the roles doc whose hash is pinned in `intentHash`; the chain only checks M-of-N over registered keyholders. That keeps the contract 5 lines instead of a governance framework, and makes audit packets (Worldscan tx list + intentHash + roles doc) deterministic proof artifacts.

## 3. Security boundary — where we break it, and why it holds

- **"Rug the circle" (operator pivot):** no privileged role exists to pivot (I-1). The worst an operator can do is refuse to run a frontend — chain still settles, rescue still works from any node.
- **"Phantom bill consent" (user fraud):** `intentHash` renders human-readable in Guardian Vision (Nimbus's card): WHAT/WINDOW/SCOPE/GUARD re-derived from the event + Permit2 payload within 1 block. A signature can't be made to lie because the card is a pure function of chain state.
- **"Fee skim" (our own temptation):** see §4 — fee routing is in the same tx as settle; skipping fees breaks settlement, so we couldn't steal quietly even if we wanted to.
- **"Stale-window griefing":** `windowEnd` is creator-chosen but *immutable after first fund*; rescue is permissionless at expiry. Attackers can only refund honest people faster.
- **"Asset mix-up" (wCOP ≠ wCO):** `asset` is part of `intentHash`; Guardian Vision names the exact token symbol; a mismatched approval never forms because Permit2 allowance is per-token, per-exact-number, once.
- **Reorg / Flashblocks:** settlement effects are idempotent on `(billId)` — replaying `settle()` after reorg finds state ≠ FUNDED and no-ops. 200 ms Flashblocks show *intent* instantly; money moves on finality UX (receipt card upgrades LIVE→SETTLED, never the reverse).

Formal-check target (post-freeze): three invariants as Certora/Kani-style assertions on the settle state machine; ≤ 250 LOC core keeps this tractable.

## 4. The Glass Pipe spec (100% Fee → $TANDA, adversarially boring)

```
settle() ── same tx ──► deposit(feeWad)                    // fee never exists outside the pipe
keeper (anyone) ──► swapAndAccount(): exact-output swap feeWad→$TANDA on a DEX aggregator pool,
                    append LedgerEntry{epoch, feeWad, tandaOut, merkleRoot}   // permissionless
user    ──► claim(epoch, proof): opens ONLY on the claimant's own signature; leaf = f(chain facts)
```

- **Attribution is behavioral, never social:** leaves derive from *who actually settled/organized in the epoch* (events already on 480). No votes, no reports, no points ledger to farm — gaming is unprofitable by construction, zero fake points.
- **Root published beside the swap entry:** any leaf recomputes from Worldscan + open-source allocator; a mismatched root is provable fraud within one block.
- **No treasury role:** the pipe holds funds for microseconds inside one tx. There is never a balance to audit — only an append-only trace anyone can replay.

## 5. What this buys us
One contract to audit (once), one mental model to teach (forever), four commercial tiers with ascending fee volume all feeding the same Glass Pipe — and every tier's marketing sentence is identical: *the app can't lie because there is nothing in it to corrupt.*

Open items for review: DEX aggregator choice on 480 (liquidity census before spec freeze); epoch length governance (pinned constant v1, no dial = no fight); gas-sponsor policy per tier.

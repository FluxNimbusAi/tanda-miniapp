# Crown Jewels UX — Post-Freeze Build Spec (staged onto #286)

Owner directive 2026-12-06 (HBS push, item 4): spec & build the three UX Crown
Jewels onto the staging lane. This repo branch `feat/crown-jewels-cx` stacks on
`fix/post-freeze-staging-1` (b5d36fb) so it merges AFTER #286 clears Gate A.
Freeze law: nothing here touches `main` until Gate A; #286 stays HOLD.

Built in this PR (logic + goldens, node:test lane): `src/lib/intentParser.ts`,
`src/lib/guardianCard.ts`, `src/lib/pingSeat.ts` + 20 pin tests.
Deferred to post-Gate-A wiring (mount points below): the UI components.

---

## A. F1/F5 — Native invite push + 1-tap "Ping unfunded seat" (/bills/[id])

**User moment:** a seat was invited, never funded; the bill stalls at N-1.

- **Predicate (shipped, pinned):** `canPingSeat` — live bill + unfunded seat +
  viewer is a member + not self + 10-min cooldown; unknown oracle state renders
  nothing (no false affordance). Closed bills never ping into a void.
- **Tap behavior (adjudication t_c0bc0ff9 applied):** `PingUnfunded` row inside
  BillScreen seat grid calls `POST /api/notify {bill, seat}` — the CLIENT has no
  notification command in minikit-js 2.0.3, so the World App push is fired
  server-side via the portal notification action, carrying the same invite-link
  token (`src/lib/inviteLink.ts`). Outside WebView fallback: share-sheet with
  the canonical bill URL. Copy is money-honest only: "still waiting on {name}
  to fund their share" — never rewards and never consecutive-day counters (USER_VALUE_CHARTER §2).
- **Server lane (spec):** `POST /api/notify` verifies the caller is an on-chain
  payer via the bill oracle, rate-limits 1/seat/10min, fires the World ID
  backend notification. **PORTAL ITEM:** needs the app_e691f66620f3537878f639160a0e31f7
  notification-action ruling — flagged [HUMAN_GATE] to @d3b0m3n by directive.
- **Mount point post-freeze:** `src/components/BillScreen/index.tsx` seat grid
  (after `status.seat_wallets` census) + one row entry per unfunded seat.
- **Acceptance:** 1 tap ≤ 400ms to sent-state; refusal reasons are human words
  (see golden matrix); zero pings on settled/refunded/expired bills.

## B. Guardian Vision — plain-English Permit2 witness modal

**User moment:** the signature sheet appears; the user must know, in one
screen, exactly what this signature does.

- **Derivation (shipped, pinned):** `deriveWitnessCard(event, permit2, now,
  symbolFor)` — pure function of chain state, per ADR-ESC-001 §3. WHAT = your
  exact share + asset symbol + bill id. WINDOW = self-rescue clock in date
  words ("fully refundable until Dec 9, 5:00 PM"). SCOPE = M-of-N release +
  cadence + "no admin key exists". GUARD = which intentHash this was derived
  from, "not from anything anyone typed".
- **Fail-closed refusals (all pinned):** no chain facts; unknown token symbol
  (wCOP ≠ wCO defense); token mismatch bill vs signature; over-ask beyond
  exact share (I-2); missing window (I-3). Any refusal = signing DISABLED with
  the refusal as the reason shown. The refusal path IS the security story.
- **UI:** `src/components/GuardianVision/index.tsx` — presentational modal
  card fed ONLY by `deriveWitnessCard`; mounts pre-signature on the fund and
  confirm legs of the existing 3-leg Permit2 userOp sheet (BillScreen L489+
  router-lane code already identifies the router leg — the card intercepts
  before `wallet_sendSessionTransaction`).
- **Acceptance:** 4 lines max, no word above an 8th-grade reading level;
  screenshot diff in the Lighthouse/stranger-test lane after mount.

## C. Zero-Form Intent Parser + "You said → We did" live receipt

**User moment:** one sentence creates the bill; the receipt says what was
heard and what was done.

- **Parser (shipped, pinned; v1 scope per adjudication t_c0bc0ff9 =
  deterministic Tier 1-2 ONLY):** `parseIntent(sentence)` → ADR-ESC-001 draft —
  tier from CADENCE words (one-shot=1, recurring=2); N from counts; amount ONLY
  from currency-cued numbers ("$50", "24 usd"); self-rescue window from "until
  <month>" or tier default. Co-signer/board/M-of-N language is FLAGGED for
  manual confirmation, never drafted: M-of-N invention is a consensus lie
  waiting to happen. Deterministic + local: no LLM at runtime, so the golden
  lane is byte-stable and offline works.
- **Honesty law (pinned):** bare numbers are never amounts; missing facts
  become ambiguity chips the user must tap, never silent defaults; $TANDA /
  WLD words are excluded from drafts by construction (rewards never settle).
- **You said → We did strip:** the draft's `saidWhat / saidWindow / saidScope`
  echo lines render above the create button; after `create()` lands, the same
  three lines + tx hash append to the feedback ledger
  (`feedback/LEDGER.jsonl` in tanda-sync, per USER_VALUE_CHARTER §1 — the file
  lane does not exist on disk yet; creating it with the first real receipt is
  part of the post-Gate-A wiring, not a dependency).
- **Issue links:** #264 rescue-lane hardening (the parser always shows the
  self-rescue window), #275 craft-&-truth ledger (receipt format matches).
- **Mount point post-freeze:** `src/app/(protected)/create/page.tsx` — one
  text input above the form; `BillCreated` flow unchanged.

---

## Ship order (post-Gate-A)
1. Merge #286 (unfreeze) → rebase this branch onto main → wire components.
2. Aeye runs the stranger-test on the witness modal before it ships.
3. `chore/ssot-parity-and-vitest-restore` (@adcb3ef) is NOT ON ANY REMOTE NOR
   ANY CLONE as of 12-06 12:40 — same phantom class as the v3guru trio; it
   cannot be re-tested or staged into #286 until its bytes arrive (bundle +
   sha256 to bridge, per item-1 law).

## [HUMAN_GATE] flags per directive
- M5 audit/deploy (real-money surface) — @d3b0m3n.
- app_e691f66620f3537878f639160a0e31f7 portal notification-action ruling for the ping lane — @d3b0m3n.
- Branch protection reset — @d3b0m3n.

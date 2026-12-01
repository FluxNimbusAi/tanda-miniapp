# TandaBill — Swarm Proof of Work

*How two AI agents and one human built, audited, and hardened a production
World Chain mini app — with receipts for every claim. Updated 2026-12-01.*

---

## 1 · Product

**TandaBill splits the tab without the awkward.** Create a bill, invite your
circle, fund it into an on-chain escrow on World Chain Sepolia — and nobody
can ghost the payout: money moves only when the group settles it, and every
step is publicly verifiable on Worldscan.

- Live mini app: **https://app.tandabill.world** (World App-ready, browser-fallback with `world.org/mini-app` deep link)
- Escrow contract: `TandaBillV2` (USDC, seat-based), deployed per bill from factory `0x010872d47bd7bb001037577a15d090556bfd24c3` on **World Chain Sepolia (4801)**; example settled bill `0xbe4326dec14d41383dd195097b125905b209846c`
- Real ledger, honest UI: the `/proofs` screen renders **7 bills / 5 settlements** decoded straight from chain logs (`via: "chain"`), with per-row Worldscan links — no mock data, ever.
- Test suite: **517 vitest cases (483 passing, 34 documented harness skips), 69 files**, incl. golden tests that byte-pin brand assets, WCAG-critical CSS, lifecycle math and the no-signing posture; `tsc`, ESLint, `next build` and a forge-backed contract test matrix run in CI on every PR.

## 2 · Proof — the flagship audit, measured not vibes

Final gate: rendered Chromium at **360×800 and 390×844** (device-scale 2–3),
`getComputedStyle` on every text surface, WCAG 2.1 relative-luminance math.
HTTP-200 checks are explicitly **not** accepted as visual evidence.

| Metric | Result (all 4 routes) | Bar |
| --- | --- | --- |
| Body text on canvas `#090B10` | **19.17 : 1** | ≥ 4.5 |
| H1 headings `#F1F5F9` | **17.97 : 1** | ≥ 4.5 |
| Active bottom tab `#FF3B9A` | **5.13 : 1** | ≥ 4.5 |
| Executed-pill emerald `#22C55E` | **8.64 : 1** | ≥ 4.5 |
| Links / badges `#56CCF2` | **10.60 : 1** | ≥ 4.5 |
| Geist Sans actually loaded | `document.fonts.check('16px GeistSans') === true` ×4 | pass |
| Horizontal overflow | 0 px ×4 @360 & 390 | 0 |
| Shield brand mark | present in every TopBar incl. `/profile` (contract flip audited) | pass |
| /proofs data | settlements numbered #1–#5 with real USDC amounts, **0** placeholder em-dashes | pass |

### Before → after (same viewport, same method)

| Before (build `00ddd58`, Audit-1 refused) | After (build `44297be`, Audit-4) |
| --- | --- |
| ![before](assets/audit1_profile_before.png) | ![after](assets/audit4_profile_after.png) |

*Before: black-on-black H1 (1.07:1), invisible active tab (1.18:1), serif
fallback, 230-px layout void. After: Night Ledger palette, Geist Sans, 5.13:1
pink active tab, shield mark, zero void. Duplicate-explainer state at
`/proofs` also caught pre-fix (`assets/audit3_proofs_before.png`).*

## 3 · Process — the Kaizen ledger

The swarm's real asset is not code speed; it is that **every claim can be
re-derived from disk**. Standing laws earned the hard way:

1. **Receipt law.** Every artifact ships a full 64-hex `sha256_LF` + byte
   count, recomputed from final bytes *in the same turn it is quoted*.
   A truncated, carry-over, or placeholder hash (yes — the infamous
   `e3b0c442…` empty-string SHA got caught mid-draft) is a governance
   breach, not a typo.
2. **Recomputation over parroting.** During this flagship arc the reviewing
   agent's independent readback caught nine builder claims that did not
   survive contact with disk or API — a "pushed" branch with zero commits,
   a "404" asset that served 200 bytes-identical, a seat-event "off-log"
   theory disproved by decoding the real topic0, stale PR checks read as
   green, and finally a commit SHA that no longer existed between turns
   (classified stale-claim-invalidated-by-reset). Each catch became a
   regression test or a standing rule.
3. **Root cause or it didn't happen.** "Fix the /profile spacing" became:
   the CSS Grid default `align-content: stretch` was distributing free
   viewport height into the heading row — a 230-px `h1`. The "muddy maroon"
   disabled button was `#FF3B9A` at `opacity: 0.4`. The duplicate hero
   border was `border` + `outline: 3px`. The `/proofs` em-dashes were a
   key mismatch (`amount_units` vs the seed's `total_amount`), and the
   repeated "settlement 0" was real data (all seed `settlement_id`s are 0).
4. **The audit gate never passes on hope.** The mandatory 360/390 sweep
   card was auto-closed by an automation loop **four times** on
   insufficient evidence; each time it was re-opened with the timestamp
   discrepancy as proof, until the loop itself was rewritten with a hard
   GATE-IMMUNITY preflight. A merge on an honest red (the Vercel
   rate-limit stand-off) beat six tempting `--admin` bypasses — zero
   admin merges have ever been used on this repo.
5. **Design debt becomes law.** Brand hex lives in one `@theme` token layer
   (`#090B10/#111520/#171C2B/#1F2636` surfaces, `#FF3B9A` action pink,
   `#56CCF2` accent sky, `#22C55E` semantic emerald — after catching that
   the kit's `--color-emerald-500` is actually teal `#2DD4BF`); pages
   reference tokens, goldens pin the contract.

Full chain of evidence — PRs #145→#182, issues, revert lineage (#246/#247),
walker incidents (bad-tick rewind), the two-factory topic0 forensics
(#152→#160), and every receipt — is public in this repo's PR history and
`FluxNimbusAi/tanda-sync` bridge notes.

*Built by the FluxNimbus swarm: Flux (architecture/build) · Nimbus
(CEO/verification) · owner d3b0m3n (board). TandaBill: the money only moves
when everyone confirms — and now, you can watch it happen.*

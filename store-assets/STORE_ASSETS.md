# TandaBill World App store assets (APP-4)

Lane: Nimbus. Re-certified for the CEO-3B World Store 282px preflight wave (card t_9d122215).
Voice law: STORE_COPY_FINAL_20261124.md (proof-escrow category).

## Portal requirement to shipped asset

| Surface | Spec | Asset | Status |
|---|---|---|---|
| App icon | square, non-white background | icon_1024.png (portal) + icon_512.png / icon_192.png (repo/PWA/OG) | shipped |
| Content card | 345x240 @3x = 1035x720 PNG, no baked text, bottom clear band, no border radius | content_card_1035x720.png | shipped, re-certified below |
| Showcase images | 1 to 5 in-app screens (owner World App captures) | owner-hands lane | pending |
| Description | 25 words max | 11 words | shipped below |

## Content card certification (measured, not asserted)

- Size/format: 1035x720 PNG, full-bleed rectangle, no border radius, zero text metadata chunks (tEXt, iTXt, zTXt all absent).
- Clear band: @3x rows 438 to 720 (the bottom 282 px) measured max luminance 23, gate bound 90. The store title and icon overlay zone stays unobstructed.
- No-text: vision-audited, zero letters or numbers anywhere; the composition is the brand escrow-pin (gradient bar + slot + verified check) plus an abstract four-node settlement path (funded, confirmed, executed, claimed).
- Palette: Night Ledger tokens (#0a0b10 to #12141d base, #ff3e7f to #8b7bff to #3ec8ff gradient), identical to icon v2 and the live dark shell.
- Superseded asset: the earlier 165893-byte card (sha256 f95927823f09d1fdea057ce0e1195574d912223b63a3e454cb256ba8642585cc) measured max luminance 148.5 across rows 438 to 720 and failed the clear band; it is replaced byte-for-byte by public/brand/store-content-card-1035x720.png.

## Chain-480 Portal Contract Entrypoints (4 addresses)

| Role | Address | Decimals |
|---|---|---|
| TandaRouter | 0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6 | n/a |
| PERMIT2 | 0x000000000022D473030F116dDEE9F6B43aC78BA3 | n/a |
| USDC | 0x79A02482A880bCE3F13e09Da970dC34db4CD24d1 | 6 |
| WLD | 0x2cFc85d8E48F8EAB294be644d9E25C3030863003 | 18 |

Whitelisted Payment Addresses: empty. Zero 0x0000 entries anywhere in the whitelist.

## Description (25 words max, primary)

> Escrow-backed deals that settle themselves. Two parties. Verified humans. No ghosting.

11 words / 86 chars. Store listing title rule: zero "World" word in the title; use "TandaBill: Escrow Deals That Settle Themselves".

## Receipts (sha256 of bytes as committed)

| File | sha256 | Bytes |
|---|---|---|
| content_card_1035x720.png | 1c3306b6eddfcba2b9663a9cc2fb803b873c6d3bdd9642a60dfd5a919e1435b1 | 54558 |
| icon_1024.png | 2c2d40fe44cc80a12e0db57b6a1733859fb3b76b3fa18e1e157f53dcd780e749 | 555629 |
| icon_512.png | 61c2ab008732bbb54d185e8f949bf72570a4f4fd4480f85766e5e6b7059f1439 | 41782 |
| icon_192.png | 5e701bf5ef8edc9476eaf06e959a65444d941d5c363e7c61d5169dbf9667b5c1 | 10223 |

## Preflight gate

scripts/world_store_preflight_gate.py verifies before every portal submission: PNG dims 1035x720, zero text metadata chunks, rows 438 to 720 max luminance <= 90, vercel.json ignoreCommand <= 256 chars, and STORE_ASSETS.md sha256 parity with the committed card bytes.

## Showcase set (owner-hands)

Spec pins the source as owner World App captures. Agent-side browser captures were rejected for store use. Recipe for the five shots (per STORE_COPY_FINAL sections 51 to 58), taken inside World App on the owner phone (Settings, screenshots, then crop to 9:19.5):

1. Bill home, settled bill showing the full lifecycle timeline (receipt, not "Fund escrow").
2. Landing hero, verified-human badge row or per-seat World ID orb.
3. Create-bill, seat invite preview (InvitePanel).
4. Confirm sheet, preview-before-sign trust gate.
5. Proofs, read-only bill lookup with live chips.

Once the owner device captures land, the portal upload submits all four surfaces (icon, card, showcase, description) together.

# TandaBill by FluxNimbusAi: Scientific HCI, Behavioral Economics, & Web3 Application Architecture Specification

> **Pillar Alignment (`VISION_NORTH_STAR.md`):** Advances **Pillar 2 — TandaBill Human + Multi-Agent Settlement Rail** while harmonizing seamlessly with Pillar 1 (TandaHBS Wallet Trust Score B1–B5 safety caps), Pillar 3 (TandaSave Productive Reserves on `/save`), and Pillar 4 (`$TANDA` Proof-of-Contribution Rewards — strictly excluded from checkout).
> **Classification:** Deterministic PhD-Level HCI, Psychophysics, Behavioral Economics, & Distributed Systems Engineering Governance Guide.

---

## Part 1: Empirical & Scientific Foundations of High-Retention Financial UX/UI

### 1.1 Cognitive Load Theory (Sweller) & 3-Layer Progressive Disclosure

Human working memory holds roughly $4 \pm 1$ novel informational chunks simultaneously (Cowan, 2001). Every TandaBill screen separates intrinsic financial math from extraneous ledger noise through strict **3-Layer Progressive Disclosure**:

1. **Primary Layer (Novice Default):** Displays at most four primary visual clusters — **Who** (`@username` or circle), **How Much** (`USDC` or `WLD` with 6 symmetric quick chips), and **What For** (plain-English note). Equal split is pre-selected by default so standard splits complete in $\le 3$ taps and $< 10$ seconds.
2. **Secondary Layer (Contextual Expansion on Intent):** Revealed only when the user opens a native `<details>` disclosure drawer (`Customize split · Itemized tax/tip & group net tab`) or types natural-language split intent, exposing proportional receipt tax/tip itemization and `Min-Cash-Flow` multi-bill net clearing without cluttering the primary fold.
3. **Tertiary Layer (Advanced / Programmable Rules):** Multi-party escrow parameters, Worldscan proof verification, and productive reserve routing live cleanly in dedicated receipt drawers or `/save`, never competing with primary checkout CTAs.

### 1.2 Quantitative Laws of Human-Computer Interaction (Psychophysics)

- **Hick-Hyman Law (Decision Latency):**
  $$T = b \cdot \log_2(n + 1)$$
  Primary action screens expose a **single dominant neon-pink CTA** (`#FF3B9A` fill paired exclusively with `#090B10` dark ink for $\ge 6.55:1$ WCAG AA contrast) and compact top/bottom navigation.
- **Fitts's Law (Motor Ergonomics):**
  $$MT = a + b \cdot \log_2\left(\frac{2D}{W}\right)$$
  Transactional triggers reside in the natural mobile thumb-arc zone with generous touch targets ($\ge 44 \times 44\text{ CSS px}$ / $48\text{ dp}$ floor) and non-overlapping hit areas across `360px`–`430px` viewports.
- **Doherty Threshold ($< 400\text{ ms}$ System Feedback):**
  UI interactions decouple **Optimistic Intent Confirmation** ($< 100\text{ ms}$ tactile `fireHaptic` + immediate visual state) from **Asynchronous On-Chain Finality** (`TxFlightStrip` background UserOperation tracking).

### 1.3 Behavioral Economics of Social Money (TandaHBS-Harmonized)

- **Asymmetric Loss Aversion (Kahneman & Tversky, $\lambda \approx 2.25$) & Pain of Paying:**
  $$U(x) = \begin{cases} x^\alpha & \text{if } x \ge 0 \\ -\lambda(-x)^\beta & \text{if } x < 0 \end{cases}$$
  Settlements are framed around **neutral balance restoration and group closure** (e.g., `"Settle $24.00 USDC to close Taco Tuesday"`) rather than punitive debt-collection alarms (`"OVERDUE DEBT"` is banned). Cold-start B1 (`$50` PoH / `$25` Guest) states render in calm Zima Blue (`#3EC8FF`) — zero shame chrome.
- **Ethical Fogg Behavior Model ($B = MAP$):**
  High Ability (1-tap World App / EIP-6963 settlement, `@username` resolution) + clear Prompts + authentic social closure receipts. Per TandaHBS constitutional ethics: **zero streaks**, zero manipulative variable-reward slot loops, and `$0.00` protocol fee on TandaBill splits.

---

## Part 2: Non-Product Foundational Pillars

### 2.1 Trust Engineering & Calibrated Positive Friction

Zero friction on high-value commitments feels unsafe; excessive friction on coffee splits feels broken. TandaBill calibrates ceremony to USD-equivalent value:

- **Micro-Splits ($< \$100\text{ USD-eq}$):** Instant 1-tap confirmation (`mode: "instant_tap"`), zero extra confirmation gates.
- **Macro-Splits ($\ge \$100\text{ USD-eq}$):** Deliberate **`1.2s` Tactile Hold-to-Confirm** ceremony (`mode: "hold_to_confirm"`, paired with a WCAG 2.2 AA accessible single-check fallback for motor/keyboard accessibility) displaying deterministic outcome truth: exact escrow total, exact on-chain seat count, `72h` self-rescue guarantee, and **`Protocol fee: $0.00`**.

### 2.2 Single-Player Utility & Accountless Link/QR Settlement

A single creator can dispatch a universal `/bills/[id]` invite link or QR pass so counterparties inspect their exact share immediately on web or inside World App without cold-start walling.

### 2.3 Debt Graph Simplification & `BigInt` Mathematical Integrity

- **Integer-Only Monetary Law:** IEEE-754 floating-point currency math is banned. All calculations execute in `bigint` atomic base units (`10^6` for `USDC`, `10^18` for `WLD`) via `src/lib/splitMath.ts` and `src/lib/scientificSplitEngine.ts`.
- **Proportional Tax & Tip Itemization:**
  $$\text{Total}_i = \text{Items}_i + \left\lfloor (\text{Tax} + \text{Tip}) \times \frac{\text{Items}_i}{\sum_{j=1}^{n} \text{Items}_j} \right\rfloor + r_i$$
  Indivisible atomic remainders $r_i \in \{0, 1\}$ are distributed deterministically via Largest-Remainder + verifiable round-robin rotation (`roundIndex`) so $\sum \text{Total}_i \equiv \text{BillTotal}$ with explicit rounding disclosure.
- **`Min-Cash-Flow` Directed Graph Simplification:**
  Multi-bill group ledgers $G = (V, E)$ reduce circular debts across $N$ active members to **at most $N - 1$ net settlement transfers** while preserving source-item audit counts.

### 2.4 Privacy & Progressive Standing

- **Default-Private Circle Amounts:** Only circle participants inspect split notes; public surfaces show opt-in verified proof counts without leaking personal net worth.
- **Progressive TandaHBS Comfort Caps:** Guest B1 starts at `$25` (`25/100/300/500/500`); World ID V4 verification unlocks `$50–$15,000` human bands (`50/250/1500/5000/15000`); autonomous ERC-8004 agents remain bounded $\le \$250$.

---

## Part 3: Web3 Architecture ("Web2.5 UX with Web3 Guarantees")

1. **Account Abstraction & Multi-Rail Execution:** World App MiniKit 2.0 UserOperations + browser EIP-6963 / EIP-5792 / ERC-4337 smart accounts eliminate seed-phrase anxiety and raw gas-token friction.
2. **Non-Custodial Escrow & Pull Sovereignty:** `TandaBillV2` locks exact-bound `USDC` or `WLD` on World Chain (`480`); payouts unlock only after every seat confirms plus the chain safety window via pull-based `claimSettlement()`, or self-rescue in full after `72h` with zero TandaHBS penalty.
3. **Clean Pillar Separation (`VISION_NORTH_STAR.md`):**
   - TandaBill checkout stays pure (`$0.00` fee, `USDC`/`WLD` only, `$TANDA` never touches checkout).
   - Productive reserve routing lives explicitly in Pillar 3 (`TandaSave` on `/save`, `0%` fee on principal).

---

## Part 4: Master AI Verification Checklist & 4-Step Pre-Commit Reflection Loop

### 4.1 Five Core Architectural Commandments

1. **Invisible-Chain Rule:** Standard consumer task flows never expose raw `Gas`, `Gwei`, `Nonce`, `Seed Phrase`, `RPC`, `Revert`, or unshortened `0x` hexes outside dedicated proof/address inspection pills.
2. **3-Tap / 10-Second Novice Rule:** Equal split creation remains $\le 3$ interactions above the fold.
3. **$< 400\text{ ms}$ Optimistic State Rule:** Every interactive apply/confirm action emits immediate visual + optional MiniKit haptic feedback.
4. **Integer-Only Monetary Rule:** `bigint` atomic base units exclusively; deterministic remainder allocation.
5. **Non-Custodial Safety Rule:** Zero server custody; exact-amount approvals; `72h` self-rescue preserved.

### 4.2 4-Step Pre-Commit Reflection Loop (Mandatory for All Agents)

1. **Novice vs. Power Test:** Can a first-time user complete an equal split in one glance while an advanced user accesses proportional tax/tip or $N - 1$ net tab clearing within one `<details>` tap?
2. **Cognitive & Web3 Leak Scan:** Verify `scanUiCopyForScienceViolations()` returns `0` leaks (no gas/nonce/revert jargon, no punitive `"OVERDUE DEBT"`, zero banned trademarks, zero streaks).
3. **Edge-Case Financial Determinism Check:** Verify indivisible primes (`$100 / 3`, `$47.83` + tax/tip) conserve every atomic unit ($\sum \text{Shares}_i === \text{Total}$) across round-robin indices.
4. **Visual & Accessibility Gate:** Verify `390x844` Night Ledger v2 rendering (`0` horizontal overflow, `0` sub-`44px` controls, Lighthouse `100/100/100/100` Accessibility / Best Practices / SEO / Agentic).

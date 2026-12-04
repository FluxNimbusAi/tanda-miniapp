// UX-TRUST §3 viewport 2 (owner brief 2026-12-03) — the #how-it-works scroll
// section that REPLACES the D-grade /guide page: relatable use-case cards, a
// visual 3-step escrow timeline, four trust badges, and the bottom action
// pair (first bill + external Security & Technical FAQ). Server component:
// zero client JS, plain-English copy only (§5 vocabulary law: People /
// Circle / Friend, never "counterparty", "escrowing", "selector", contract
// code words). Total height stays ~1.5-2 mobile viewports — tight, no fluff.
const USE_CASES: Array<{ title: string; line: string; glyph: string }> = [
  {
    title: "Group trips & dinners",
    line: "Everyone locks their share up front. No chasing friends in the group chat.",
    glyph: "🍝",
  },
  {
    title: "Shared tickets or rent",
    line: "One bill, equal seats. Funds move only when the whole circle confirms.",
    glyph: "🎟️",
  },
  {
    title: "Freelance & P2P trades",
    line: "Buyer funds first, seller sees the money is real. Nobody goes first alone.",
    glyph: "🤝",
  },
];

const STEPS: Array<{ n: string; title: string; line: string }> = [
  {
    n: "1",
    title: "Set the split",
    line: "Pick people by @username, choose USDC or $WLD, set the amount. No money moves yet.",
  },
  {
    n: "2",
    title: "Lock funds in escrow",
    line: "Everyone funds their exact share into a neutral World Chain contract. Never a stranger's wallet, never ours.",
  },
  {
    n: "3",
    title: "Confirm & release",
    line: "When everyone confirms, the contract pays out on its own. Ghosted? Pull 100% back after 72 hours.",
  },
];

const BADGES: Array<{ title: string; line: string; glyph: string }> = [
  {
    title: "Zero custody",
    line: "Money travels wallet to bill contract. TandaBill never holds your funds, so there is nothing to run off with.",
    glyph: "🛡",
  },
  {
    title: "Exact-amount approvals",
    line: "You approve the bill amount and nothing more, for 5 minutes. Unlimited approvals are blocked at the contract.",
    glyph: "🎯",
  },
  {
    title: "Real humans",
    line: "Every seat is a World ID verified person. No bot can take a seat in your circle.",
    glyph: "👥",
  },
  {
    title: "72h automatic exit",
    line: "An unconfirmed bill returns your money in full, self-service, even called directly on-chain without this site.",
    glyph: "⏱",
  },
];

export const HowItWorks = () => (
  <section
    id="how-it-works"
    data-testid="how-it-works"
    className="flex w-full flex-col gap-8 pt-2"
    aria-label="How TandaBill works"
  >
    <div className="grid gap-3" data-testid="hiw-usecases">
      <h2 className="text-lg font-bold tracking-tight">Built for real life</h2>
      <div className="grid gap-2">
        {USE_CASES.map((u) => (
          <article
            key={u.title}
            className="flex items-start gap-3 rounded-xl border border-card-edge bg-neutral-900/70 p-4"
          >
            <span aria-hidden className="text-xl leading-none">{u.glyph}</span>
            <div>
              <h3 className="text-sm font-semibold text-neutral-100">{u.title}</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{u.line}</p>
            </div>
          </article>
        ))}
      </div>
    </div>

    <div className="grid gap-3" data-testid="hiw-steps">
      <h2 className="text-lg font-bold tracking-tight">How escrow protects everyone</h2>
      <ol className="relative grid gap-3">
        {STEPS.map((s, i) => (
          <li key={s.n} className="flex items-start gap-3">
            <span
              aria-hidden
              className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-xs font-bold text-sky-300"
            >
              {s.n}
            </span>
            <div className={i < STEPS.length - 1 ? "border-l-0" : undefined}>
              <h3 className="text-sm font-semibold text-neutral-100">{s.title}</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{s.line}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>

    <div className="grid gap-3" data-testid="hiw-badges">
      <h2 className="text-lg font-bold tracking-tight">Why your wallet stays safe</h2>
      <div className="grid grid-cols-2 gap-2">
        {BADGES.map((b) => (
          <article
            key={b.title}
            className="rounded-xl border border-card-edge bg-neutral-900/70 p-3"
            data-testid={`trust-badge-${b.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
          >
            <p aria-hidden className="text-base leading-none">{b.glyph}</p>
            <h3 className="mt-1 text-[13px] font-semibold text-neutral-100">{b.title}</h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{b.line}</p>
          </article>
        ))}
      </div>
    </div>

    {/* §3 bottom action pair: primary into the app, secondary to the hosted
        Security & Technical FAQ (allowlisted domain, external sheet). */}
    <div className="grid gap-3 pb-2" data-testid="hiw-actions">
      <a
        href="/create"
        data-cta
        data-testid="hiw-cta-create"
        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-rose-500 px-4 text-sm font-bold text-white hover:bg-rose-600"
      >
        Create your first bill
      </a>
      <a
        href="https://fluxnimbusai.com/tandabill/faq"
        target="_blank"
        rel="noreferrer"
        data-testid="hiw-cta-faq"
        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/5 px-4 text-sm font-medium text-sky-400 active:bg-sky-500/10"
      >
        Security &amp; Technical FAQ ↗
      </a>
    </div>
  </section>
);

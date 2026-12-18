import React from "react";
import Link from "next/link";
import { CONFIG } from "@/lib/config";

type IconName = "utensils" | "ticket" | "handshake" | "shield" | "target" | "users" | "timer";
const ICONS: Record<IconName, React.ReactNode> = {
  utensils: (
    <path d="M7 3v7a2 2 0 0 0 2 2v9M7 3v5M11 3v5M17 3c-1.5 1.4-2 3.2-2 5.2 0 1.6.9 2.8 2 2.8v10" />
  ),
  ticket: (
    <>
      <path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.5a2.5 2.5 0 0 0 0 5V16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.5a2.5 2.5 0 0 0 0-5Z" />
      <path d="M13 6v2M13 12v2" />
    </>
  ),
  handshake: (
    <path d="M3 11l3-3 4 4 1 1a1.8 1.8 0 0 0 2.6 0L15 12l3 3M3 11v4l3 3h2M21 11l-4 4M8 8l2-2.5a2 2 0 0 1 2.8 0L16 8" />
  ),
  shield: (
    <>
      <path d="M12 3l7 3v5c0 4.4-3 8-7 10-4-2-7-5.6-7-10V6Z" />
      <path d="M9.5 12l1.8 1.8L15 10" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.4a3.2 3.2 0 0 1 0 5.2M17.5 19a5.6 5.6 0 0 0-2-4.3" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="13.5" r="7" />
      <path d="M12 10v3.5l2.4 2.4M9.5 3.5h5" />
    </>
  ),
};

const Icon = ({ name, className }: { name: IconName; className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    className={className ?? "h-5 w-5"}
  >
    {ICONS[name]}
  </svg>
);

const USE_CASES: Array<{ title: string; line: string; icon: IconName; tint: string }> = [
  {
    title: "Group trips & dinners",
    line: "Everyone locks their share up front. No chasing friends in the group chat.",
    icon: "utensils",
    tint: "text-sky-400",
  },
  {
    title: "Shared tickets or rent",
    line: "One bill, equal seats. Funds move only when the whole circle confirms.",
    icon: "ticket",
    tint: "text-rose-400",
  },
  {
    title: "Freelance & P2P trades",
    line: "Buyer funds first, seller sees the money is real. Nobody goes first alone.",
    icon: "handshake",
    tint: "text-sky-400",
  },
];

const STEPS: Array<{ n: string; title: string; line: string }> = [
  {
    n: "1",
    title: "Set the split",
    line: "Pick people by @username, choose how to pay, set the amount. No money moves yet.",
  },
  {
    n: "2",
    title: "Lock funds in escrow",
    line: "Everyone funds their exact share into a neutral World Chain contract. Never a stranger's wallet, never ours.",
  },
  {
    n: "3",
    title: "Confirm & release",
    line: "When everyone confirms, settlement completes. Ghosted? Pull 100% back after 72 hours.",
  },
];

const BADGES: Array<{ title: string; line: string; icon: IconName; tint: string }> = [
  {
    title: "Zero custody",
    line: "Money travels wallet to bill contract. TandaBill never holds your funds, so there is nothing to run off with.",
    icon: "shield",
    tint: "text-sky-400",
  },
  {
    title: "Exact-amount approvals",
    line: "You approve the bill amount and nothing more, for 5 minutes. Unlimited approvals are blocked at the contract.",
    icon: "target",
    tint: "text-rose-400",
  },
  {
    title: "Real humans",
    line: "Seats are transparent: Human (World ID verified), Guest, or bounded AI agent. Every badge names what it is.",
    icon: "users",
    tint: "text-sky-400",
  },
  {
    title: "72h automatic exit",
    line: "An unconfirmed bill returns your money in full, self-service, even called directly on-chain without this site.",
    icon: "timer",
    tint: "text-rose-400",
  },
];

const ACCORDIONS: { q: string; a: React.ReactNode }[] = [
  {
    q: "Bill creation & seats",
    a: (
      <>
        Pick your people by @username, choose how to pay, set each share.
        Seats are Human (World ID verified), Guest, or bounded AI agent;
        every badge names what it is, so a seat never hides its role.
        Creating a bill moves no money. Funds only move when each person
        funds their own seat.
      </>
    ),
  },
  {
    q: "How escrow locks and releases",
    a: (
      <>
        When someone funds a seat, their exact share moves straight from
        their wallet into that bill&apos;s own escrow contract on World Chain.
        Not our wallet, not a stranger&apos;s. Once everyone confirms, a
        1-hour safety hold runs before payouts unlock; then each seat claims
        their exact share from the escrow in one click.
      </>
    ),
  },
  {
    q: "Unpaid seat, cancel & refund protection",
    a: (
      <>
        If a seat never funds, the bill simply never goes live. If anything
        stalls, an unconfirmed bill is fully refundable after the hold window
        ends. The refund path works even if our website vanished tomorrow.
      </>
    ),
  },
  {
    q: "Public receipts on World Chain",
    a: (
      <>
        Every funding, confirmation, and payout is a public World Chain
        receipt. Open the Proofs page or check any bill on Worldscan to see
        the same truth our servers see. No private ledger, no &ldquo;trust
        us.&rdquo;
      </>
    ),
  },
  {
    q: "Trust bands B1 to B5 (live)",
    a: (
      <>
        Trust bands are live. Your standing runs from B1 (first trust)
        to B5, and your band sets your escrow ceiling; clean settles
        lift it. Mainnet history is recorded on-chain for everyone
        to inspect. Bills settle in your chosen method. $TANDA never
        touches checkout.
      </>
    ),
  },
];

export const HowItWorks = () => (
  <section
    id="how-it-works"
    data-testid="how-it-works"
    className="flex w-full flex-col"
    aria-label="How TandaBill works"
  >
    {/* Chapter 03: Obsidian Canvas */}
    <div
      data-testid="home-chapter-03"
      className="obsidian-chapter-obsidian py-14 min-[960px]:py-20"
    >
      <div className="tb-chapter-inner mx-auto flex w-full max-w-[1080px] flex-col gap-10 px-5 min-[960px]:px-8">
        <div className="grid gap-4" data-testid="hiw-steps">
          <div className="space-y-1.5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#38BDF8]">
              03 · Escrow Mechanics
            </p>
            <h2 className="text-xl font-bold tracking-tight text-foreground min-[960px]:text-2xl">
              How escrow protects everyone
            </h2>
          </div>
          <ol className="obsidian-tonal-well grid grid-cols-1 gap-5 rounded-2xl p-5 min-[960px]:grid-cols-3 min-[960px]:gap-6">
            {STEPS.map((s) => (
              <li key={s.n} className="flex items-start gap-3 min-[960px]:flex-col min-[960px]:gap-2">
                <span
                  aria-hidden
                  className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-500/15 font-mono text-xs font-bold text-sky-300"
                >
                  {s.n}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-neutral-100">{s.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{s.line}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="grid gap-4" data-testid="hiw-badges">
          <h2 className="text-lg font-bold tracking-tight text-foreground">Why your wallet stays safe</h2>
          <div className="tb-two-col-sm grid grid-cols-1 gap-3 sm:grid-cols-2 min-[960px]:grid-cols-4">
            {BADGES.map((b) => (
              <article
                key={b.title}
                className="obsidian-tonal-well rounded-2xl p-4"
                data-testid={`trust-badge-${b.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
              >
                <Icon name={b.icon} className={`h-[18px] w-[18px] ${b.tint}`} />
                <h3 className="mt-2 text-sm font-semibold text-neutral-100">{b.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{b.line}</p>
              </article>
            ))}
          </div>
        </div>

        <div className="grid gap-4" data-testid="hiw-usecases">
          <h2 className="text-lg font-bold tracking-tight text-foreground">Built for real life</h2>
          <div className="grid grid-cols-1 gap-3 min-[960px]:grid-cols-3">
            {USE_CASES.map((u) => (
              <article
                key={u.title}
                className="obsidian-tonal-well flex items-start gap-3 rounded-2xl p-4"
              >
                <Icon name={u.icon} className={`h-5 w-5 shrink-0 ${u.tint}`} />
                <div>
                  <h3 className="text-sm font-semibold text-neutral-100">{u.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{u.line}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>

    {/* Chapter 04: Midnight Band */}
    <div
      data-testid="home-chapter-04"
      className="obsidian-chapter-midnight pt-14 pb-6 min-[960px]:pt-20"
    >
      <div className="tb-chapter-inner mx-auto flex w-full max-w-[1080px] flex-col gap-10 px-5 min-[960px]:px-8">
        <div className="grid gap-4" data-testid="hiw-faq-accordions">
          <div className="space-y-1.5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#38BDF8]">
              04 · Details &amp; Verification
            </p>
            <h2 className="text-xl font-bold tracking-tight text-foreground min-[960px]:text-2xl">
              The details, answered
            </h2>
          </div>
          <div className="grid gap-2">
            {ACCORDIONS.map((f) => (
              <details
                key={f.q}
                data-testid={`hiw-faq-${f.q.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "")}`}
                className="tb-disclosure group px-4 py-1"
              >
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-neutral-100 after:hidden">
                  <span>{f.q}</span>
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-bold text-[#38BDF8] transition-transform duration-150 group-open:rotate-90"
                    style={{ color: "#38BDF8" }}
                  >
                    &#9656;
                  </span>
                </summary>
                <p className="mt-1 pb-2 text-xs leading-relaxed text-slate-400">{f.a}</p>
              </details>
            ))}
          </div>
        </div>

        <div
          role="contentinfo"
          data-testid="hiw-actions"
          className="flex flex-col gap-8 border-t border-slate-800/80 pt-8"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-slate-200">
              Ready to protect your next split on World Chain?
            </p>
            <a
              href="/create"
              data-cta
              data-testid="hiw-cta-create"
              className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-rose-500 px-6 text-sm font-bold text-background hover:bg-rose-600"
            >
              Create your first bill
            </a>
          </div>

          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Product
              </h3>
              <Link
                href="/learn"
                data-testid="hiw-cta-support"
                className="inline-flex min-h-[44px] items-center text-xs font-medium text-slate-300 hover:text-sky-300"
              >
                72h Self-Rescue &amp; Interactive Guide →
              </Link>
              <a
                href="https://tandabill.world"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] items-center text-xs font-medium text-slate-300 hover:text-sky-300"
              >
                tandabill.world ↗
              </a>
            </div>

            <div data-testid="hiw-containment-links" className="flex flex-col gap-1.5">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Verification &amp; Legal
              </h3>
              <a
                href={CONFIG.faqUrl}
                target="_blank"
                rel="noreferrer"
                data-testid="hiw-cta-faq"
                className="inline-flex min-h-[44px] items-center text-xs font-medium text-slate-300 hover:text-sky-300"
              >
                Security &amp; Technical FAQ ↗
              </a>
              <a
                href="https://fluxnimbusai.com/tandabill/"
                target="_blank"
                rel="noreferrer"
                data-testid="hiw-cta-hub"
                className="inline-flex min-h-[44px] items-center text-xs font-medium text-slate-300 hover:text-sky-300"
              >
                TandaBill Hub &amp; Trust Guides ↗
              </a>
              <div className="flex flex-wrap gap-6">
                <Link
                  href="/privacy"
                  className="inline-flex min-h-[44px] items-center text-xs font-medium text-slate-300 hover:text-sky-300"
                >
                  Privacy
                </Link>
                <Link
                  href="/terms"
                  className="inline-flex min-h-[44px] items-center text-xs font-medium text-slate-300 hover:text-sky-300"
                >
                  Terms
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
);

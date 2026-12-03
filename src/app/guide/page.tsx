import Link from "next/link";
import { CHAIN } from "@/config/chainProfile";
import { CONFIG } from "@/lib/config";
import { CreditLine } from "@/components/CreditLine";

// t_1s0ulaw1/2 + owner live-glass mirror 2026-12-01: /guide was a World App
// dead-end written in Solidity. Fixed: escape chrome at top AND bottom (the
// WebView has no back button), plain words for every mechanism, a 1-2-3
// walkthrough, and the "checkable" promise now carries a REAL clickable
// Worldscan link to the settled bill. guideFalsifiable.golden pins: no raw
// jargon, escape links, one explorer anchor, no client JS.
// GATE-1 canonical execute tx (settled 2 seats, escrow drained to zero):
const GATE1_TX = "0x970900b6e08ab09430f11188b80a2250daf7175ffd32a3ca7434f547c19375df";

const STEPS = [
  ["1 · Create", "You name the people and the amount. The bill is just a plan until money moves - nobody is charged by creating it."],
  ["2 · Fund", "The money leaves YOUR wallet into the TandaBill contract itself - not to the other person, not to us. Anyone can watch it there."],
  ["3 · Confirm & release", "Everyone on the bill taps confirm. Only then the contract pays out, exactly as the bill says. If it never completes, the funder can take the money back."],
];

const QA: { q: string; a: string }[] = [
  {
    q: "Where is my money while the bill is open?",
    a: `Held by the TandaBill contract on ${CHAIN.displayName} - not in anyone's personal wallet and not in ours. It can only move the way the bill says, and you can watch every step on the public explorer below.`,
  },
  {
    q: "What if someone never taps confirm?",
    a: "Nobody gets paid - the payout simply cannot happen - and the money that was funded can be returned to the person who put it in. A stalled bill is not a lost bill.",
  },
  {
    q: "How do you know everyone is a real person?",
    a: "Each seat is checked with World ID - one human, one seat - before their confirm counts.",
  },
  {
    q: "Is this real money right now?",
    a: CHAIN.guideMoneyAnswer,
  },
];

export default function GuidePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col gap-6 px-6 pb-24 pt-4">
      <nav aria-label="Back to app" className="flex items-center justify-between text-sm">
        <Link href="/home" className="text-sky-500 underline-offset-4 hover:underline">← Back to TandaBill</Link>
        <Link href="/bills/" className="text-slate-400">My bills</Link>
      </nav>
      <h1 className="text-2xl font-bold">How TandaBill works</h1>
      <p className="text-sm opacity-70">Three steps, one promise: money moves only when everyone agrees.</p>

      <ol className="flex flex-col gap-4">
        {STEPS.map(([h, b]) => (
          <li key={h} data-guide-step className="rounded-xl border border-[var(--color-surface-2)] bg-[var(--color-surface-2)]/40 p-4">
            <h2 className="text-base font-semibold">{h}</h2>
            <p className="mt-1 text-sm leading-relaxed">{b}</p>
          </li>
        ))}
      </ol>

      <section className="flex flex-col gap-4" aria-label="Questions">
        {QA.map((item) => (
          <div key={item.q} data-faq className="rounded-xl border border-[var(--color-surface-2)] p-4">
            <h2 className="text-base font-semibold">{item.q}</h2>
            <p className="mt-1 text-sm leading-relaxed">{item.a}</p>
          </div>
        ))}
      </section>

      {CHAIN.isMainnet ? (
        // #241: the rehearsal proof tx renders ONLY on the rehearsal profile —
        // a chain-480 build never links a tx that lives on another network.
        // Mainnet falsifiability rides the in-app Live Explorer (same ledger).
        <p className="text-sm">
          Every funded bill and payout settles publicly on World Chain — the
          Live Explorer decodes the same ledger this app writes.
        </p>
      ) : (
        <p className="text-sm">
          See it happen for real:{" "}
          <a href={CONFIG.chains.explorerTxBase + GATE1_TX} className="text-sky-500 underline underline-offset-4">
            watch a finished payout on the public explorer →
          </a>
        </p>
      )}

      {/* M6B: brand credit as page content (WA store compliance: no footer strip here). */}
      <CreditLine />
      <nav aria-label="Back to app" className="mt-auto flex items-center justify-between text-sm">
        <Link href="/home" className="text-sky-500">← Back to TandaBill</Link>
        <Link href="/create" className="rounded-full border border-[var(--color-surface-2)] px-4 py-2 text-slate-300">Make your first bill</Link>
      </nav>
    </main>
  );
}

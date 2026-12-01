import { CONFIG } from "@/lib/config";

// t_4a5e0002 /guide - Wave-2 static content lane (Flux-ratified: falsifiable copy).
// Every answer names what actually happens on-chain, per mechanism verified in
// GATE-1 (bill 0xdc44845b..., Sepolia 4801). No marketing vocabulary; the
// golden (guideFalsifiable.golden.test.ts) trips on banned words and on any
// answer lacking a mechanism noun. Zero client JS by design.
const QA: { q: string; a: string }[] = [
  {
    q: "Where does my money actually go when I create a bill?",
    a: "It stays in your wallet until you fund. On fund, USDC moves into the TandaBill escrow contract on World Chain Sepolia (chain " + CONFIG.chains.testnetId + ") and is held there. The contract, not the app, holds it: the escrow balance is readable by anyone on the explorer.",
  },
  {
    q: "How does a payment actually release?",
    a: "Every seat on the bill confirms with their own World ID. Only when the confirmed mask equals the expected mask can the settlement execute - and it pays exactly the payout amounts recorded at initiation, to exactly the recorded addresses. Nobody, including the app operator, can release funds to a different destination.",
  },
  {
    q: "What if someone never confirms?",
    a: "The settlement simply cannot execute - the mask never completes. The contract carries a refund leg: funds return to the funder rather than sitting hostage forever. Nothing is auto-debited from any other participant.",
  },
  {
    q: "How do you know each seat is one real person?",
    a: "Seats are bound to World ID verified proofs - one human, one seat. The app verifies the proof on-chain through the World ID router before a seat counts toward the mask.",
  },
  {
    q: "Is this real money on the mainnet today?",
    a: "No. TandaBill runs on World Chain Sepolia (network 4801) with testnet USDC while the full user path is proven on real hardware. Mainnet (chain 480) comes only after that promotion, and this page will say so on the day it changes.",
  },
];

export default function GuidePage() {
  return (
    <main className="mx-auto flex max-w-[560px] flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold">TandaBill 101</h1>
      <p className="text-sm opacity-70">Five answers, each checkable on a block explorer. No adjectives.</p>
      <ol className="flex flex-col gap-6">
        {QA.map((item, i) => (
          <li key={item.q} data-faq={i + 1} className="rounded-xl border border-[var(--color-surface-2)] bg-[var(--color-surface-2)]/40 p-4">
            <h2 className="text-base font-semibold">{item.q}</h2>
            <p className="mt-2 text-sm leading-relaxed">{item.a}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}

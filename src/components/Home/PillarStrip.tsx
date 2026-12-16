import Link from "next/link";

// Founding-CTO leap (owner 2026-12-13): signed-out strangers see ALL FOUR pillars
// above the fold on home — Q1 of the stranger walkthrough failed with TandaSave and
// $TANDA invisible to brand-new visitors. Natural human English, no dev jargon,
// honest mechanics only (no invented numbers).
// U3 (owner CIC GURU 2026-12-13): 4-Pillar Bento — 2x2 on every viewport,
// World spacing 16px gap/pad; first pillar sky-rimmed for hierarchy.
const PILLARS = [
  {
    name: "TandaBill escrow",
    line: "Split the bill and keep the money in escrow until every seat is paid — or auto-refunded after 72 hours.",
    cta: "Create a split",
    href: "/create",
  },
  {
    name: "TandaHBS trust",
    line: "Check a counterparty's track record across six chains before you split. Free, no wallet needed.",
    cta: "Run a trust scan",
    href: "/#wallet-trust-showcase",
  },
  {
    name: "TandaSave reserves",
    line: "Set aside USDC or WLD in non-custodial Morpho vaults — variable protocol rewards, always in your control, never a game.",
    cta: "See reserves",
    href: "/save",
  },
  {
    name: "$TANDA Proof-of-Contribution credit",
    line: "Found a bug or a UX pain? Ship the fix note and earn $TANDA Proof-of-Contribution credit — never a checkout fee.",
    cta: "Contribution hub",
    href: "/profile",
  },
];

// Order gm_20261215_flux_2123 (P1-F2): the 4 bento cards carry inline suite
// identity borders (escrow / HBS / save / $TANDA); inline style wins any
// unlayered utility rule — same palette law as LearnHub P1-F1.
const PILLAR_ACCENTS = ["#FF3B9A", "#38BDF8", "#F7931A", "#10B981"];

export function PillarStrip() {
  return (
    <section
      data-testid="home-pillar-strip"
      aria-label="The four TandaBill pillars"
      className="mx-auto mt-8 grid max-w-5xl grid-cols-2 gap-4 px-4"
    >
      {PILLARS.map((p, i) => (
        <div
          key={p.name}
          data-testid={`pillar-${p.name.split(" ")[0]}`}
          style={{ borderColor: PILLAR_ACCENTS[i] }}
          className={`flex min-w-0 overflow-hidden flex-col gap-2 rounded-2xl border bg-surface-2/70 p-4 ${
            i === 0 ? "border-sky-500/40" : "border-line"
          }`}
        >
          <h3 className="text-sm font-bold text-foreground">{p.name}</h3>
          <p className="text-xs leading-relaxed text-slate-300">{p.line}</p>
          <Link
            href={p.href}
            className="mt-auto inline-flex min-h-[36px] w-full max-w-full items-center justify-between gap-1 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/10 px-2.5 py-1 text-xs font-semibold leading-tight text-[#38BDF8]"
          >
            {p.cta} <span className="shrink-0">→</span>
          </Link>
        </div>
      ))}
    </section>
  );
}
import Link from "next/link";

type AdventurePersona = "everyday" | "venture" | "agent";

function PersonaEmblem({ persona }: { persona: AdventurePersona }) {
  if (persona === "venture") {
    return (
      <svg viewBox="0 0 36 36" width={36} height={36} aria-hidden="true" className="shrink-0">
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#171C2B" stroke="#56CCF2" strokeWidth="1.5" />
        <path d="M18 6 L28 11 V19 C28 24.5 23.5 28.8 18 30 C12.5 28.8 8 24.5 8 19 V11 Z" fill="#090B10" stroke="#FF3B9A" strokeWidth="1.5" />
        <circle cx="18" cy="17" r="3.2" fill="#56CCF2" />
        <path d="M15 24 H21" stroke="#2DD4BF" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  if (persona === "agent") {
    return (
      <svg viewBox="0 0 36 36" width={36} height={36} aria-hidden="true" className="shrink-0">
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#171C2B" stroke="#2DD4BF" strokeWidth="1.5" />
        <rect x="9" y="11" width="18" height="14" rx="4" fill="#090B10" stroke="#56CCF2" strokeWidth="1.5" />
        <circle cx="14.5" cy="18" r="2" fill="#56CCF2" />
        <circle cx="21.5" cy="18" r="2" fill="#FF3B9A" />
        <path d="M18 6 V11 M12 27 H24" stroke="#2DD4BF" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" width={36} height={36} aria-hidden="true" className="shrink-0">
      <rect x="2" y="2" width="32" height="32" rx="8" fill="#171C2B" stroke="#56CCF2" strokeWidth="1.5" />
      <circle cx="14" cy="15" r="4" fill="#56CCF2" />
      <circle cx="22.5" cy="16" r="3.5" fill="#FF3B9A" />
      <path d="M8 26 C8.5 22 11.5 20.5 14.5 20.5 C17.5 20.5 20 22 20.5 26" stroke="#2DD4BF" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M19 26 C19.5 23 21.5 21.5 23.8 21.5 C26 21.5 27.5 23 28 26" stroke="#56CCF2" strokeWidth="1.75" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function AdventureHomeTeaser() {
  return (
    <section
      id="adventure-journey"
      data-testid="adventure-journey"
      aria-labelledby="adventure-journey-heading"
      className="shield-rim w-full rounded-2xl bg-neutral-900/70 p-4 text-neutral-100"
    >
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="adventure-journey-heading" className="text-base font-bold text-neutral-50">
            Choose Your Own Adventure
          </h2>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            3 Interactive Screens · $0.00 Fee
          </span>
        </div>
        <p className="text-xs leading-relaxed text-neutral-300">
          Pick your role (Human, Guest / BiStander, or AI Agent), test 72h self-rescue &amp; our Ungameable Value shield, and drop a 1-tap UX pulse — zero wallet required.
        </p>
      </header>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(["everyday", "venture", "agent"] as const).map((key) => {
          const label =
            key === "everyday"
              ? "Human & BiStander"
              : key === "venture"
                ? "Venture & Milestones"
                : "AI Agent HBA";
          return (
            <Link
              key={key}
              href={`/try?persona=${key}`}
              data-testid={`home-cyoa-chip-${key}`}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-line bg-surface-2/80 px-2 py-2 text-center text-[11px] font-semibold text-sky-200 hover:border-sky-400"
            >
              <PersonaEmblem persona={key} />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
      <div className="mt-3 flex flex-col gap-2">
        <Link
          href="/try"
          data-testid="home-launch-try"
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
        >
          Play 3-Level Quest Arcade →
        </Link>
        <Link
          href="/create?preset=micro"
          data-testid="home-launch-micro"
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-neutral-700 bg-neutral-900/70 px-4 text-xs font-semibold text-emerald-300 hover:border-emerald-400"
        >
          Or try 0.01 USDC Practice Split
        </Link>
      </div>
    </section>
  );
}
